import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, TouchableOpacity, ScrollView, TextInput, Modal, Vibration, Pressable, BackHandler, StyleSheet } from 'react-native';
import ModeSelector from '../components/ModeSelector';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ScanInput from '../components/ScanInput';
import ErrorPopup from '../components/ErrorPopup';
import PagedList from '../components/PagedList';
import useBatchedReceive from '../hooks/useBatchedReceive';
import useScreenError from '../hooks/useScreenError';
import { useAuth } from '../auth/AuthContext';
import client from '../api/client';
import ScreenHeader from '../components/ScreenHeader';
import BarcodeScannerModal from '../components/BarcodeScannerModal';
import ExpiryOcrModal from '../components/ExpiryOcrModal';
import { isValidExpiryDate, parseExpiryFromScan } from '../utils/expiryParser';
import { getExpiryStatus } from '../utils/expiryStatus';
import { colors, fonts, radii, screenStyles, buttonStyles, listStyles, doneStyles } from '../theme/styles';

const MODE_KEY = 'sentry_receive_mode';

export default function ReceiveScreen({ navigation, route }) {
  const { warehouseId } = useAuth();

  // Phase: 'scan_pos' → 'receiving' → 'done'
  const [phase, setPhase] = useState('scan_pos');

  // Phase 1: PO queue
  const [poQueue, setPoQueue] = useState([]);
  const { error, scanDisabled, showError, clearError, errorRef } = useScreenError();

  // Phase 2: Receiving
  const [currentPoIndex, setCurrentPoIndex] = useState(0);
  const [po, setPo] = useState(null);
  const [lines, setLines] = useState([]);
  const [activeItem, setActiveItem] = useState(null);
  const [quantity, setQuantity] = useState('');
  const [palletCode, setPalletCode] = useState('');
  const [creatingPallet, setCreatingPallet] = useState(false);
  const [expiryDate, setExpiryDate] = useState('');
  const [expirySource, setExpirySource] = useState('');
  const [showExpiryScanner, setShowExpiryScanner] = useState(false);
  const [showExpiryOcr, setShowExpiryOcr] = useState(false);
  const [mode, setMode] = useState('standard');
  const [showModeMenu, setShowModeMenu] = useState(false);
  const [turboStatus, setTurboStatus] = useState('');
  const [receivingBinId, setReceivingBinId] = useState(null);
  const [receivingBinCode, setReceivingBinCode] = useState('');
  const [showBinPicker, setShowBinPicker] = useState(false);
  const [binPickerValue, setBinPickerValue] = useState('');
  const [allowOverReceiving, setAllowOverReceiving] = useState(true);
  const [stagingBins, setStagingBins] = useState([]);
  // Track qty field focus to suppress scan input auto-refocus
  const [qtyFocused, setQtyFocused] = useState(false);
  // Track items that have already shown over-receive warning (show only once per item)
  const [overReceiveWarned, setOverReceiveWarned] = useState(new Set());
  // Track receipt IDs created in this session for cancel/undo. The ref
  // mirror lets the cancel handler read freshly-confirmed IDs right after
  // draining the batch queue (optimistic confirms update state async).
  const [sessionReceiptIds, setSessionReceiptIds] = useState([]);
  const sessionReceiptIdsRef = useRef([]);
  const addReceiptIds = useCallback((ids) => {
    if (!ids || ids.length === 0) return;
    sessionReceiptIdsRef.current = [...sessionReceiptIdsRef.current, ...ids];
    setSessionReceiptIds(sessionReceiptIdsRef.current);
  }, []);
  // Modal state for replacing Alert.alert
  const [confirmModal, setConfirmModal] = useState({ visible: false, title: '', message: '', onConfirm: null, confirmText: 'OK', cancelText: 'Cancel' });

  useEffect(() => {
    AsyncStorage.getItem(MODE_KEY).then((saved) => {
      if (saved === 'turbo' || saved === 'standard') setMode(saved);
    }).catch(() => {});
    // Load over-receiving setting
    client.get('/api/admin/settings/allow_over_receiving')
      .then((resp) => {
        const val = resp.data?.value;
        setAllowOverReceiving(val !== 'false' && val !== false);
      })
      .catch(() => {});
    // Load staging bins for the bin picker
    client.get(`/api/admin/bins?warehouse_id=${warehouseId}`)
      .then((r) => {
        const bins = r.data?.bins || [];
        setStagingBins(bins.filter((b) => b.bin_type === 'Staging' || b.bin_type === 'PickableStaging'));
      })
      .catch(() => {});
    // Load default receiving bin from settings
    client.get('/api/admin/settings/default_receiving_bin')
      .then((resp) => {
        const binId = parseInt(resp.data?.value, 10);
        if (binId) {
          setReceivingBinId(binId);
          // Look up bin code via admin bins list
          client.get(`/api/admin/bins?warehouse_id=${warehouseId}`)
            .then((r) => {
              const bins = r.data?.bins || [];
              const match = bins.find((b) => b.id === binId);
              setReceivingBinCode(match?.bin_code || `Bin #${binId}`);
            })
            .catch(() => setReceivingBinCode(`Bin #${binId}`));
        }
      })
      .catch(() => {});
  }, []);

  // Auto-load PO if navigated from home screen scan
  useEffect(() => {
    const poNumber = route?.params?.po_number;
    if (poNumber) {
      handleScanPO(poNumber);
    }
  }, []);

  // Prevent hardware back button from exiting screen during active receiving
  useEffect(() => {
    const handler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (phase === 'receiving') {
        return true; // consumed  -  prevent back-out during scan
      }
      return false;
    });
    return () => handler.remove();
  }, [phase]);

  const changeMode = (newMode) => {
    setMode(newMode);
    setShowModeMenu(false);
    AsyncStorage.setItem(MODE_KEY, newMode).catch(() => {});
  };

  // --- Phase 1: Scan POs to build queue ---

  const handleScanPO = async (barcode) => {
    // Duplicate check
    if (poQueue.find((p) => p.po_barcode === barcode || p.po_number === barcode)) {
      showError('Already scanned');
      return;
    }

    try {
      const resp = await client.get(`/api/receiving/po/${encodeURIComponent(barcode)}`);
      const poData = resp.data.purchase_order || resp.data.po || resp.data;
      const poLines = resp.data.lines || [];
      const newEntry = {
        po_id: poData.po_id,
        po_number: poData.po_number,
        po_barcode: poData.po_barcode || barcode,
        vendor_name: poData.vendor_name,
        line_count: poLines.length,
        total_units: poLines.reduce((sum, l) => sum + (l.quantity_ordered || 0), 0),
      };
      setPoQueue((prev) => [...prev, newEntry]);

      // If navigated with a PO param, auto-load it
      if (route?.params?.po_number === barcode) {
        // Load this PO directly
        try {
          setPo(poData);
          setLines(poLines);
          setActiveItem(null);
          setTurboStatus('');
          setCurrentPoIndex(0);
          setPhase('receiving');
          setPoQueue([newEntry]);
        } catch {
          // Fall through to normal queue flow
        }
      }
    } catch (err) {
      if (err.response?.status === 404) {
        showError('PO not found');
      } else {
        showError(err.response?.data?.error || 'Validation failed');
      }
    }
  };

  const removePO = (po_id) => {
    setPoQueue((prev) => prev.filter((p) => p.po_id !== po_id));
  };

  const handleLoadAll = async () => {
    if (poQueue.length === 0) return;
    await loadPO(0);
  };

  // --- Phase 2: Receiving ---

  const loadPO = async (index) => {
    const entry = poQueue[index];
    if (!entry) {
      setPhase('done');
      return;
    }

    try {
      const resp = await client.get(`/api/receiving/po/${encodeURIComponent(entry.po_barcode || entry.po_number)}`);
      const poData = resp.data.purchase_order || resp.data.po || resp.data;
      setPo(poData);
      setLines(resp.data.lines || []);
      setActiveItem(null);
      setTurboStatus('');
      resetReceives();
      setCurrentPoIndex(index);
      setPhase('receiving');
    } catch (err) {
      showError(err.response?.data?.error || 'Failed to load PO');
    }
  };

  const refreshPO = async () => {
    try {
      const resp = await client.get(`/api/receiving/po/${encodeURIComponent(po.po_barcode || po.po_number)}`);
      const updatedLines = resp.data.lines || [];
      setLines(updatedLines);
      setPo(resp.data.purchase_order || resp.data.po || resp.data);
      return updatedLines;
    } catch {
      return lines;
    }
  };

  const poComplete = lines.length > 0 && lines.every((l) => l.quantity_received >= l.quantity_ordered);

  // Standard mode
  const handleScanItemStandard = (barcode) => {
    const match = lines.find(
      (l) => l.upc === barcode || l.sku === barcode || l.item_barcode === barcode
    );
    if (!match) {
      showError('Item not on this PO');
      return;
    }
    const remaining = match.quantity_ordered - match.quantity_received;
    if (remaining <= 0 && !allowOverReceiving) {
      showError(`${match.sku} already fully received (${match.quantity_received}/${match.quantity_ordered})`);
      return;
    }
    if (remaining <= 0 && allowOverReceiving) {
      if (!overReceiveWarned.has(match.item_id)) {
        setOverReceiveWarned((prev) => new Set(prev).add(match.item_id));
        setConfirmModal({
          visible: true,
          title: 'Item Fully Received',
          message: `${match.sku} is already fully received (${match.quantity_received}/${match.quantity_ordered}). Over-receive?`,
          confirmText: 'Continue',
          cancelText: 'Cancel',
          onConfirm: () => { setConfirmModal((p) => ({ ...p, visible: false })); setActiveItem(match); setQuantity('1'); },
        });
        return;
      }
      // Already warned  -  allow silently
      setActiveItem(match);
      setQuantity('1');
      return;
    }
    setActiveItem(match);
    setQuantity(String(remaining));
  };

  const createFloorPallet = async () => {
    if (!warehouseId) {
      showError('Chưa chọn kho');
      return;
    }
    setCreatingPallet(true);
    try {
      const resp = await client.post('/api/pallets', { warehouse_id: Number(warehouseId) });
      const code = resp.data?.pallet_code;
      if (!code) {
        showError('Không tạo được pallet');
        return;
      }
      setPalletCode(code);
    } catch (err) {
      showError(err.response?.data?.error || 'Không tạo được pallet');
    } finally {
      setCreatingPallet(false);
    }
  };

  const doReceiveStandard = async (qty) => {
    try {
      if (!palletCode.trim()) {
        showError('Quét mã pallet trước khi nhận hàng');
        return;
      }
      if (expiryDate && !isValidExpiryDate(expiryDate)) {
        showError('Hạn sử dụng phải đúng định dạng YYYY-MM-DD');
        return;
      }
      if (getExpiryStatus(expiryDate)?.level === 'expired') {
        showError('Không thể nhận hàng đã quá hạn. Chuyển sang quy trình cách ly.');
        return;
      }
      const resp = await client.post('/api/receiving/receive', {
        po_id: po.po_id,
        items: [{
          item_id: activeItem.item_id,
          quantity: qty,
          bin_id: receivingBinId || activeItem.staging_bin_id || 1,
          pallet_code: palletCode.trim(),
          expiry_date: expiryDate || null,
        }],
        warehouse_id: warehouseId,
      });

      // Track receipt IDs for cancel/undo
      if (resp.data?.receipt_ids) {
        addReceiptIds(resp.data.receipt_ids);
      }

      await refreshPO();
      setActiveItem(null);
      setQuantity('');
      setPalletCode('');
      setExpiryDate('');
      setExpirySource('');
    } catch (err) {
      showError(err.response?.data?.error || 'Failed to receive');
    }
  };

  const applyDetectedExpiry = (date, source) => {
    setExpiryDate(date);
    setExpirySource(source);
    setQtyFocused(false);
    const status = getExpiryStatus(date);
    if (status?.level === 'expired') {
      showError(`Hàng đã quá hạn: ${date} (${status.label})`);
    } else if (status?.level === 'near') {
      showError(`Cảnh báo hạn sử dụng: ${date} (${status.label})`);
    }
  };

  const handleExpiryScan = (code) => {
    const detected = parseExpiryFromScan(code);
    if (!detected) {
      throw new Error('Mã không có GS1 AI (17) hoặc EXP=YYYY-MM-DD');
    }
    applyDetectedExpiry(detected, 'scan');
  };

  const handleConfirmStandard = async () => {
    if (!activeItem) return;
    const qty = parseInt(quantity, 10);
    if (!qty || qty <= 0) return;

    const totalAfterReceive = activeItem.quantity_received + qty;

    if (totalAfterReceive > activeItem.quantity_ordered) {
      if (!allowOverReceiving) {
        const remaining = activeItem.quantity_ordered - activeItem.quantity_received;
        showError(`Cannot receive more than ordered (${remaining > 0 ? remaining : 0} remaining)`);
        return;
      }
      // Show warning but allow  -  EVERY time
      const overAmount = totalAfterReceive - activeItem.quantity_ordered;
      setConfirmModal({
        visible: true,
        title: 'Over-Receiving',
        message: `You are receiving ${overAmount} more than expected. Continue?`,
        confirmText: 'Continue',
        cancelText: 'Cancel',
        onConfirm: () => { setConfirmModal((p) => ({ ...p, visible: false })); doReceiveStandard(qty); },
      });
      return;
    }

    await doReceiveStandard(qty);
  };

  // --- Turbo mode: optimistic scan + batched background submit ---
  // Each scan counts instantly and is buffered; batches flush in the
  // background, so the operator scans continuously (multiple/sec) instead
  // of waiting a full round-trip per scan.
  const submitBatch = useCallback(
    (items) => client.post('/api/receiving/receive', {
      po_id: po.po_id,
      items,
      warehouse_id: warehouseId,
    }),
    [po, warehouseId]
  );

  const handleBatchConfirm = useCallback((items, resp) => {
    if (resp?.data?.receipt_ids) {
      addReceiptIds(resp.data.receipt_ids);
    }
    // Fold the confirmed quantities into server-truth lines (no refetch).
    setLines((prev) => prev.map((l) => {
      const conf = items.find((it) => it.item_id === l.item_id);
      return conf ? { ...l, quantity_received: l.quantity_received + conf.quantity } : l;
    }));
  }, []);

  const handleBatchError = useCallback(async (items, err) => {
    const n = items.reduce((s, it) => s + it.quantity, 0);
    showError(err.response?.data?.error || `Failed to save ${n} scan${n !== 1 ? 's' : ''}  -  re-scan them`);
    // The hook rolled back this batch's optimistic counts; refetch server
    // truth to reconcile.
    await refreshPO();
  }, [showError]);

  const {
    enqueue: enqueueReceive,
    getPending,
    pending: pendingByItem,
    pendingTotal,
    busy: syncing,
    drain: drainReceives,
    reset: resetReceives,
  } = useBatchedReceive({ submit: submitBatch, onConfirm: handleBatchConfirm, onError: handleBatchError });

  const processTurboScan = useCallback((barcode) => {
    if (!palletCode.trim()) {
      showError('Quét hoặc tạo pallet trước khi nhận hàng');
      return;
    }
    const match = lines.find(
      (l) => l.upc === barcode || l.sku === barcode || l.item_barcode === barcode
    );
    if (!match) {
      showError('Item not on this PO');
      return;
    }
    const projected = match.quantity_received + getPending(match.item_id) + 1;
    if (projected > match.quantity_ordered && !allowOverReceiving) {
      showError('Cannot receive more than ordered');
      return;
    }
    const binId = receivingBinId || match.staging_bin_id || 1;
    enqueueReceive(match.item_id, {
      item_id: match.item_id,
      bin_id: binId,
      pallet_code: palletCode.trim(),
    });
    setTurboStatus(`${match.item_name}: ${projected} / ${match.quantity_ordered}`);
    if (projected >= match.quantity_ordered) {
      try { Vibration.vibrate(200); } catch {}
    }
  }, [lines, allowOverReceiving, receivingBinId, enqueueReceive, getPending, showError, palletCode]);

  const handleScanItem = mode === 'turbo' ? processTurboScan : handleScanItemStandard;

  const handleNextPO = async () => {
    await drainReceives();
    loadPO(currentPoIndex + 1);
  };

  const handleSubmit = async () => {
    await drainReceives();
    setPhase('done');
  };

  const handleCancel = () => {
    setConfirmModal({
      visible: true,
      title: 'Cancel Receiving',
      message: 'Are you sure? Items already received will not be saved.',
      confirmText: 'Cancel',
      cancelText: 'Stay',
      onConfirm: async () => {
        setConfirmModal((p) => ({ ...p, visible: false }));
        // Flush buffered/in-flight scans first so every receipt has an id,
        // then reverse them all.
        await drainReceives();
        const ids = sessionReceiptIdsRef.current;
        if (ids.length > 0) {
          try {
            await client.post('/api/receiving/cancel', {
              receipt_ids: ids,
              po_id: po?.po_id,
              warehouse_id: warehouseId,
            });
          } catch {
            // Best effort  -  still exit
          }
        }
        navigation.goBack();
      },
    });
  };

  const resetAll = () => {
    setPhase('scan_pos');
    setPoQueue([]);
    setPo(null);
    setLines([]);
    setActiveItem(null);
    setCurrentPoIndex(0);
    setTurboStatus('');
    resetReceives();
    sessionReceiptIdsRef.current = [];
    setSessionReceiptIds([]);
  };

  const handleExit = async () => {
    if (phase === 'receiving') await drainReceives();
    navigation.goBack();
  };

  // --- Render ---

  return (
    <View style={screenStyles.screen}>
      <ScreenHeader
        title="RECEIVE"
        onBack={handleExit}
        right={
          phase === 'scan_pos' && poQueue.length > 0 ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{poQueue.length}</Text>
            </View>
          ) : phase === 'receiving' ? (
            <TouchableOpacity style={screenStyles.menuBtn} onPress={() => setShowModeMenu(true)}>
              <Text style={screenStyles.menuIcon}>{'\u22ee'}</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />

      {/* Phase 1: Scan POs */}
      {phase === 'scan_pos' && (
        <>
          <View style={screenStyles.content}>
            <View style={{ padding: 16, paddingBottom: 0 }}>
              <ScanInput placeholder="SCAN PO" onScan={handleScanPO} disabled={scanDisabled} />
            </View>

            <View style={{ flex: 1, paddingHorizontal: 16 }}>
              <PagedList
                items={poQueue}
                pageSize={20}
                renderItem={(entry) => (
                  <View style={[listStyles.row, { padding: 14 }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.poNumber}>{entry.po_number}</Text>
                      <Text style={styles.poDetail}>
                        {entry.vendor_name} {'\u00b7'} {entry.line_count} item{entry.line_count !== 1 ? 's' : ''} {'\u00b7'} {entry.total_units} unit{entry.total_units !== 1 ? 's' : ''}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={listStyles.removeBtn}
                      onPress={() => removePO(entry.po_id)}
                    >
                      <Text style={listStyles.removeText}>X</Text>
                    </TouchableOpacity>
                  </View>
                )}
              />
            </View>

            <View style={screenStyles.bottomBar}>
              <TouchableOpacity
                style={[buttonStyles.buttonPrimary, { flex: 1 }, poQueue.length === 0 && buttonStyles.buttonDisabled]}
                onPress={handleLoadAll}
                disabled={poQueue.length === 0}
              >
                <Text style={buttonStyles.buttonPrimaryText}>LOAD ALL POs</Text>
              </TouchableOpacity>
            </View>
          </View>
        </>
      )}

      {/* Phase 2: Receiving */}
      {phase === 'receiving' && (
        <>
          <ScrollView style={screenStyles.content} contentContainerStyle={screenStyles.contentInner} keyboardShouldPersistTaps="handled">
            <View style={styles.poHeader}>
              <View style={styles.poHeaderRow}>
                <Text style={styles.poHeaderNumber}>{po.po_number}</Text>
                <Text style={styles.poProgress}>{currentPoIndex + 1} / {poQueue.length}</Text>
              </View>
              <View style={styles.poMeta}>
                <Text style={styles.poVendor}>{po.vendor_name}</Text>
                <View style={[styles.modeBadge, mode === 'turbo' && styles.modeBadgeTurbo]}>
                  <Text style={styles.modeBadgeText}>{mode === 'turbo' ? 'TURBO' : 'STANDARD'}</Text>
                </View>
              </View>
              {receivingBinCode ? (
                <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted, marginTop: 4 }}>
                  {'\u2192'} {receivingBinCode}
                </Text>
              ) : null}
            </View>

            {poComplete ? (
              <View style={styles.poCompleteCard}>
                <Text style={styles.poCompleteText}>PO Complete</Text>
                <Text style={styles.poCompleteDetail}>{po.po_number} - all items received</Text>
                {currentPoIndex < poQueue.length - 1 && (
                  <TouchableOpacity style={[buttonStyles.buttonPrimary, { width: '100%' }]} onPress={handleNextPO}>
                    <Text style={buttonStyles.buttonPrimaryText}>NEXT PO</Text>
                  </TouchableOpacity>
                )}
              </View>
            ) : (
              <>
                {mode === 'turbo' && (
                  <View style={styles.palletSessionCard}>
                    <Text style={[listStyles.label, { marginBottom: 6 }]}>PALLET PHIÊN</Text>
                    <ScanInput
                      placeholder="SCAN PALLET"
                      onScan={(code) => setPalletCode(code)}
                      autoFocus={!palletCode}
                      suppressRefocus={qtyFocused}
                    />
                    <View style={styles.palletActions}>
                      {palletCode ? (
                        <Text style={styles.palletSelected}>PALLET: {palletCode}</Text>
                      ) : (
                        <Text style={styles.palletHint}>Quét hoặc tạo pallet trước khi scan SKU</Text>
                      )}
                      <TouchableOpacity
                        style={[buttonStyles.buttonSecondary, styles.createPalletBtn]}
                        onPress={createFloorPallet}
                        disabled={creatingPallet}
                      >
                        <Text style={buttonStyles.buttonSecondaryText}>
                          {creatingPallet ? 'ĐANG TẠO...' : 'TẠO PALLET MỚI'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}

                <ScanInput
                  placeholder="SCAN ITEM"
                  onScan={handleScanItem}
                  disabled={scanDisabled || (mode === 'standard' && !!activeItem)}
                  suppressRefocus={qtyFocused}
                />

                {mode === 'turbo' && (turboStatus !== '' || pendingTotal > 0) && (
                  <View style={styles.turboCard}>
                    {turboStatus !== '' && <Text style={styles.turboText}>{turboStatus}</Text>}
                    {pendingTotal > 0 && (
                      <Text style={styles.turboPending}>{'↻'} syncing {pendingTotal}...</Text>
                    )}
                  </View>
                )}

                {mode === 'standard' && activeItem && (
                  <View style={styles.receiveCard}>
                    <Text style={listStyles.sku}>{activeItem.sku}</Text>
                    <Text style={[listStyles.itemName, { fontSize: 13 }]}>{activeItem.item_name}</Text>
                    <Text style={styles.expectedText}>
                      Expected: {activeItem.quantity_ordered} | Received: {activeItem.quantity_received}
                    </Text>
                    <Text style={[listStyles.label, { marginTop: 12, marginBottom: 6 }]}>PALLET QR</Text>
                    <ScanInput
                      placeholder="SCAN PALLET"
                      onScan={(code) => setPalletCode(code)}
                      autoFocus
                      suppressRefocus={qtyFocused}
                    />
                    <View style={styles.palletActions}>
                      {palletCode ? <Text style={styles.palletSelected}>PALLET: {palletCode}</Text> : null}
                      <TouchableOpacity
                        style={[buttonStyles.buttonSecondary, styles.createPalletBtn]}
                        onPress={createFloorPallet}
                        disabled={creatingPallet}
                      >
                        <Text style={buttonStyles.buttonSecondaryText}>
                          {creatingPallet ? 'ĐANG TẠO...' : 'TẠO PALLET MỚI'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                    <Text style={[listStyles.label, { marginTop: 8, marginBottom: 6 }]}>EXPIRY DATE</Text>
                    <View style={styles.expiryActions}>
                      <TouchableOpacity style={styles.expiryActionButton} onPress={() => setShowExpiryScanner(true)}>
                        <Text style={styles.expiryActionText}>SCAN GS1 / QR</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.expiryActionButton} onPress={() => setShowExpiryOcr(true)}>
                        <Text style={styles.expiryActionText}>CHỤP OCR</Text>
                      </TouchableOpacity>
                    </View>
                    <TextInput
                      style={styles.expiryInput}
                      value={expiryDate}
                      onChangeText={(value) => {
                        setExpiryDate(value);
                        setExpirySource(value ? 'manual' : '');
                      }}
                      placeholder="YYYY-MM-DD (có thể nhập tay)"
                      placeholderTextColor={colors.textPlaceholder}
                      onFocus={() => setQtyFocused(true)}
                      onBlur={() => setQtyFocused(false)}
                    />
                    {expirySource ? (
                      <Text style={styles.expiryDetected}>
                        {expirySource === 'scan' ? '✓ Đã đọc từ mã GS1 / QR' : expirySource === 'ocr' ? '✓ Đã đọc từ ảnh — vui lòng kiểm tra' : 'Nhập thủ công'}
                      </Text>
                    ) : null}
                    {expiryDate && getExpiryStatus(expiryDate)?.level !== 'ok' ? (
                      <View style={[
                        styles.expiryBanner,
                        getExpiryStatus(expiryDate)?.level === 'expired' && styles.expiryBannerDanger,
                      ]}>
                        <Text style={[
                          styles.expiryBannerText,
                          getExpiryStatus(expiryDate)?.level === 'expired' && styles.expiryBannerDangerText,
                        ]}>
                          {getExpiryStatus(expiryDate)?.level === 'expired' ? 'KHÔNG NHẬN HÀNG' : 'CẢNH BÁO HSD'}
                          {' · '}{getExpiryStatus(expiryDate)?.label}
                        </Text>
                      </View>
                    ) : null}
                    <View style={styles.qtyRow}>
                      <Text style={listStyles.label}>QUANTITY</Text>
                      <TextInput
                        style={listStyles.qtyInput}
                        value={quantity}
                        onChangeText={setQuantity}
                        keyboardType="number-pad"
                        placeholderTextColor={colors.textPlaceholder}
                        onFocus={() => setQtyFocused(true)}
                        onBlur={() => setQtyFocused(false)}
                      />
                    </View>
                    <TouchableOpacity style={[buttonStyles.buttonPrimary, { width: '100%' }]} onPress={handleConfirmStandard}>
                      <Text style={buttonStyles.buttonPrimaryText}>RECEIVE</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {[...lines].map((line) => ({
                  line,
                  received: line.quantity_received + (pendingByItem[line.item_id] || 0),
                })).sort((a, b) => {
                  const aDone = a.received >= a.line.quantity_ordered ? 1 : 0;
                  const bDone = b.received >= b.line.quantity_ordered ? 1 : 0;
                  return aDone - bDone;
                }).map(({ line, received }) => {
                  const done = received >= line.quantity_ordered;
                  const hasPending = (pendingByItem[line.item_id] || 0) > 0;
                  return (
                    <View key={line.po_line_id || line.item_id} style={[listStyles.row, done && styles.lineRowDone]}>
                      <View style={{ flex: 1 }}>
                        <Text style={[listStyles.sku, done ? styles.textDone : styles.textPending]}>{line.sku}</Text>
                        <Text style={[listStyles.itemName, { fontSize: 13 }]}>{line.item_name}</Text>
                      </View>
                      <Text style={[styles.lineQty, done ? styles.textDone : styles.textPending, hasPending && styles.lineQtyPending]}>
                        {received}/{line.quantity_ordered}
                      </Text>
                    </View>
                  );
                })}
              </>
            )}
          </ScrollView>

          <View style={screenStyles.bottomBar}>
            <TouchableOpacity style={[buttonStyles.buttonPrimary, { flex: 1 }]} onPress={handleSubmit}>
              <Text style={buttonStyles.buttonPrimaryText}>SUBMIT</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[buttonStyles.buttonSecondary, { flex: 1 }]} onPress={handleCancel}>
              <Text style={buttonStyles.buttonSecondaryText}>CANCEL</Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      {/* Phase 3: Done */}
      {phase === 'done' && (
        <View style={doneStyles.section}>
          <Text style={doneStyles.check}>{'\u2713'}</Text>
          <Text style={doneStyles.title}>Receiving Complete</Text>
          <Text style={doneStyles.detail}>
            {poQueue.length} PO{poQueue.length !== 1 ? 's' : ''} processed
          </Text>
          <TouchableOpacity style={[buttonStyles.buttonPrimary, { width: '100%' }]} onPress={resetAll}>
            <Text style={buttonStyles.buttonPrimaryText}>RECEIVE MORE</Text>
          </TouchableOpacity>
          <TouchableOpacity style={[buttonStyles.buttonSecondary, { marginTop: 8, width: '100%' }]} onPress={() => navigation.goBack()}>
            <Text style={buttonStyles.buttonSecondaryText}>DONE</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Mode selector modal */}
      <ModeSelector
        visible={showModeMenu}
        onClose={() => setShowModeMenu(false)}
        title="RECEIVE MODE"
        mode={mode}
        onChangeMode={changeMode}
        standardDesc="Scan item, enter qty, confirm"
        turboDesc="Each scan = 1 unit received"
      >
        <View style={{ height: 1, backgroundColor: colors.cardBorder, marginVertical: 8 }} />
        <Text style={styles.modeTitle}>RECEIVING BIN</Text>
        <TouchableOpacity
          style={styles.modeOption}
          onPress={() => { setShowModeMenu(false); setBinPickerValue(''); setShowBinPicker(true); }}
        >
          <Text style={styles.modeOptionLabel}>{receivingBinCode || 'Not Set'}</Text>
          <Text style={styles.modeOptionDesc}>Tap to change destination bin</Text>
        </TouchableOpacity>
      </ModeSelector>

      {/* Bin picker modal */}
      <Modal visible={showBinPicker} transparent animationType="fade">
        <View style={styles.modeOverlay}>
          <View style={[styles.modeCard, { maxHeight: '70%' }]}>
            <Text style={styles.modeTitle}>CHANGE RECEIVING BIN</Text>
            <Text style={{ fontSize: 12, color: colors.textMuted, marginBottom: 12 }}>
              Scan or select a staging bin
            </Text>
            <ScanInput
              placeholder="SCAN BIN"
              onScan={async (barcode) => {
                try {
                  const resp = await client.get(`/api/lookup/bin/${encodeURIComponent(barcode)}`);
                  const bin = resp.data?.bin;
                  if (bin && (bin.bin_type === 'Staging' || bin.bin_type === 'PickableStaging')) {
                    setReceivingBinId(bin.bin_id);
                    setReceivingBinCode(bin.bin_code);
                    setShowBinPicker(false);
                  } else if (bin) {
                    showError(`${bin.bin_code} is ${bin.bin_type}  -  must be Staging or PickableStaging`);
                  } else {
                    showError('Bin not found');
                  }
                } catch {
                  showError('Bin not found');
                }
              }}
              disabled={false}
            />
            {stagingBins.length > 0 && (
              <ScrollView style={{ maxHeight: 180, marginTop: 8 }}>
                {stagingBins.map((bin) => (
                  <TouchableOpacity
                    key={bin.bin_id}
                    style={[listStyles.row, { padding: 10, marginBottom: 4 }, bin.bin_id === receivingBinId && { borderColor: colors.accent }]}
                    onPress={() => {
                      setReceivingBinId(bin.bin_id);
                      setReceivingBinCode(bin.bin_code);
                      setShowBinPicker(false);
                    }}
                  >
                    <Text style={{ fontFamily: fonts.mono, fontSize: 13, fontWeight: '700', color: colors.textPrimary }}>{bin.bin_code}</Text>
                    <Text style={{ fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted, marginLeft: 8 }}>{bin.bin_type}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            <TouchableOpacity
              style={[buttonStyles.buttonSecondary, { marginTop: 8 }]}
              onPress={() => setShowBinPicker(false)}
            >
              <Text style={buttonStyles.buttonSecondaryText}>CANCEL</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <BarcodeScannerModal
        visible={showExpiryScanner}
        onClose={() => setShowExpiryScanner(false)}
        onScan={handleExpiryScan}
      />
      <ExpiryOcrModal
        visible={showExpiryOcr}
        onClose={() => setShowExpiryOcr(false)}
        onExpiryDetected={(date) => applyDetectedExpiry(date, 'ocr')}
      />

      {/* Confirm modal (replaces Alert.alert) */}
      <Modal visible={confirmModal.visible} transparent animationType="fade">
        <Pressable style={styles.confirmOverlay} onPress={() => setConfirmModal((p) => ({ ...p, visible: false }))}>
          <Pressable style={styles.confirmCard} onPress={() => {}}>
            <Text style={styles.confirmTitle}>{confirmModal.title}</Text>
            <Text style={styles.confirmMessage}>{confirmModal.message}</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <TouchableOpacity
                style={[styles.confirmButton, { flex: 1 }]}
                onPress={confirmModal.onConfirm}
              >
                <Text style={styles.confirmButtonText}>{confirmModal.confirmText}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.confirmButton, { flex: 1, backgroundColor: colors.cardBorder }]}
                onPress={() => setConfirmModal((p) => ({ ...p, visible: false }))}
              >
                <Text style={[styles.confirmButtonText, { color: colors.textPrimary }]}>{confirmModal.cancelText}</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      <ErrorPopup
        visible={!!error}
        message={error}
        onDismiss={clearError}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    backgroundColor: colors.accent, borderRadius: 10,
    paddingHorizontal: 8, paddingVertical: 2, minWidth: 24, alignItems: 'center',
  },
  badgeText: { color: colors.background, fontFamily: fonts.mono, fontSize: 12, fontWeight: '700' },

  // Phase 1: PO queue
  poNumber: { fontFamily: fonts.mono, fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  poDetail: { fontSize: 12, color: colors.textMuted, marginTop: 2 },

  // Phase 2: Receiving
  poHeader: { marginBottom: 10 },
  poHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  poHeaderNumber: { fontFamily: fonts.mono, fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  poProgress: { fontFamily: fonts.mono, fontSize: 12, color: colors.textMuted },
  poMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  poVendor: { fontSize: 13, color: colors.textMuted },
  modeBadge: {
    backgroundColor: colors.cardBorder, borderRadius: radii.badge,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  modeBadgeTurbo: { backgroundColor: colors.accent },
  modeBadgeText: { fontFamily: fonts.mono, fontSize: 10, fontWeight: '700', color: colors.cream, letterSpacing: 0.5 },
  turboCard: {
    backgroundColor: colors.successBg, borderWidth: 1, borderColor: colors.success, borderRadius: radii.card,
    padding: 12, marginBottom: 16, alignItems: 'center',
  },
  turboText: { fontFamily: fonts.mono, fontSize: 14, fontWeight: '600', color: colors.success },
  turboPending: { fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted, marginTop: 4 },
  receiveCard: {
    borderWidth: 1.5, borderColor: colors.accent, borderRadius: radii.card,
    padding: 12, marginBottom: 10,
  },
  expectedText: { fontFamily: fonts.mono, fontSize: 12, color: colors.textMuted, marginTop: 6 },
  palletSessionCard: {
    borderWidth: 1, borderColor: colors.cardBorder, borderRadius: radii.card,
    padding: 12, marginBottom: 12,
  },
  palletActions: { marginTop: 8, gap: 8 },
  createPalletBtn: { alignSelf: 'flex-start' },
  palletHint: { fontFamily: fonts.mono, fontSize: 11, color: colors.textMuted },
  palletSelected: { fontFamily: fonts.mono, fontSize: 12, fontWeight: '700', color: colors.success, marginTop: -8, marginBottom: 8 },
  expiryActions: {
    flexDirection: 'row', gap: 8, marginBottom: 8,
  },
  expiryActionButton: {
    flex: 1, alignItems: 'center', backgroundColor: colors.cardBorder,
    borderRadius: radii.small, paddingHorizontal: 8, paddingVertical: 10,
  },
  expiryActionText: {
    color: colors.textPrimary, fontFamily: fonts.mono, fontSize: 10, fontWeight: '700',
  },
  expiryInput: {
    borderWidth: 1, borderColor: colors.cardBorder, borderRadius: radii.small,
    paddingHorizontal: 10, paddingVertical: 9, color: colors.textPrimary,
    fontFamily: fonts.mono,
  },
  expiryDetected: { fontFamily: fonts.mono, fontSize: 10, color: colors.success, marginTop: 5, marginBottom: 8 },
  expiryBanner: {
    alignSelf: 'flex-start', marginTop: 7, marginBottom: 8,
    paddingHorizontal: 8, paddingVertical: 5, borderRadius: radii.badge,
    borderWidth: 1, borderColor: colors.warning, backgroundColor: colors.warningBg,
  },
  expiryBannerDanger: { borderColor: colors.danger, backgroundColor: colors.accentBg },
  expiryBannerText: {
    fontFamily: fonts.mono, fontSize: 10, fontWeight: '700', color: colors.accent,
  },
  expiryBannerDangerText: { color: colors.danger },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 12 },
  lineQty: { fontFamily: fonts.mono, fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  lineQtyPending: { color: colors.copper },
  lineRowDone: { borderColor: colors.success },
  textDone: { color: colors.success },
  textPending: { color: colors.danger },

  // PO complete within receiving phase
  poCompleteCard: { alignItems: 'center', paddingVertical: 24 },
  poCompleteText: { fontFamily: fonts.mono, fontSize: 20, fontWeight: '700', color: colors.success, marginBottom: 4 },
  poCompleteDetail: { fontFamily: fonts.mono, fontSize: 13, color: colors.textMuted, marginBottom: 24 },

  // Mode selector
  modeOverlay: {
    flex: 1, backgroundColor: colors.overlay,
    justifyContent: 'flex-start', alignItems: 'flex-end',
    paddingTop: 100, paddingRight: 16,
  },
  modeCard: {
    backgroundColor: colors.background, borderRadius: radii.card, padding: 16, minWidth: 220,
    borderWidth: 1, borderColor: colors.cardBorder,
  },
  modeTitle: { fontFamily: fonts.mono, fontSize: 12, fontWeight: '700', color: colors.textMuted, letterSpacing: 0.5, marginBottom: 12 },
  modeOption: {
    padding: 12, borderRadius: radii.badge, borderWidth: 1, borderColor: colors.cardBorder, marginBottom: 8,
  },
  modeOptionLabel: { fontFamily: fonts.mono, fontSize: 14, fontWeight: '700', color: colors.textPrimary },
  modeOptionDesc: { fontSize: 12, color: colors.textMuted, marginTop: 2 },
  // Confirm modal
  confirmOverlay: {
    flex: 1, backgroundColor: colors.overlay,
    justifyContent: 'center', alignItems: 'center', padding: 24,
  },
  confirmCard: {
    backgroundColor: colors.background, borderRadius: radii.card, padding: 20,
    width: '90%', maxWidth: 340, borderWidth: 1, borderColor: colors.cardBorder,
  },
  confirmTitle: { fontFamily: fonts.mono, fontSize: 16, fontWeight: '700', color: colors.textPrimary, marginBottom: 8 },
  confirmMessage: { fontFamily: fonts.mono, fontSize: 13, color: colors.textMuted, lineHeight: 20 },
  confirmButton: {
    backgroundColor: colors.accent, borderRadius: radii.button,
    paddingVertical: 12, alignItems: 'center',
  },
  confirmButtonText: { fontFamily: fonts.mono, fontSize: 13, fontWeight: '700', color: colors.cream, letterSpacing: 0.5 },
});
