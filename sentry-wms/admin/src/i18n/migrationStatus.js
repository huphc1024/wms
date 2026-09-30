/**
 * The pages whose strings are still written into their markup.
 *
 * Two things read this list, which is the point of it existing:
 *
 *  - ContentTranslator only sweeps a route that appears here. A page
 *    that has been converted therefore stands on its own the moment it
 *    is removed, and any string missed during conversion shows up
 *    immediately instead of being quietly rescued until the sweep is
 *    finally deleted and forty-nine pages break at once.
 *  - The i18n guard test allows literals only in these files.
 *
 * So an entry is removed in the same commit that converts its page, and
 * the list only ever shrinks. When it is empty, ContentTranslator is
 * provably a no-op and can be deleted.
 */

export const UNCONVERTED = [
  { file: 'pages/Adjustments.jsx', routes: ['/adjustments'] },
  { file: 'pages/AuditLog.jsx', routes: ['/audit-log'] },
  { file: 'pages/Backorders.jsx', routes: ['/backorders'] },
  { file: 'pages/Bins.jsx', routes: ['/data/bins'] },
  { file: 'pages/ChangePassword.jsx', routes: ['/change-password'] },
  { file: 'pages/Channels.jsx', routes: ['/channels'] },
  { file: 'pages/ConsumerGroups.jsx', routes: ['/consumer-groups'] },
  { file: 'pages/CustomerUsers.jsx', routes: ['/customer-users'] },
  { file: 'pages/Customers.jsx', routes: ['/customers'] },
  { file: 'pages/CycleCountApproval.jsx', routes: ['/count-approvals'] },
  { file: 'pages/CycleCounts.jsx', routes: ['/cycle-counts'] },
  { file: 'pages/Dashboard.jsx', routes: ['/'] },
  { file: 'pages/Data.jsx', routes: ['/data'] },
  { file: 'pages/Expiry.jsx', routes: ['/expiry'] },
  { file: 'pages/Fraud.jsx', routes: ['/fraud'] },
  { file: 'pages/Imports.jsx', routes: ['/imports'] },
  { file: 'pages/InboundActivity.jsx', routes: ['/inbound'] },
  { file: 'pages/Integrations.jsx', routes: ['/integrations'] },
  { file: 'pages/InterWarehouseTransfers.jsx', routes: ['/inter-warehouse-transfers'] },
  { file: 'pages/Inventory.jsx', routes: ['/inventory'] },
  { file: 'pages/Invoices.jsx', routes: ['/invoices'] },
  { file: 'pages/Items.jsx', routes: ['/items'] },
  { file: 'pages/Login.jsx', routes: ['/login'] },
  { file: 'pages/Notifications.jsx', routes: ['/notifications'] },
  { file: 'pages/POSActivity.jsx', routes: ['/pos-activity'] },
  { file: 'pages/Pallets.jsx', routes: ['/pallets'] },
  { file: 'pages/PickingBatches.jsx', routes: ['/picking-batches'] },
  { file: 'pages/PickingTicketPrint.jsx', routes: [] },
  { file: 'pages/PickingTicketPrintAll.jsx', routes: [] },
  { file: 'pages/PickingTickets.jsx', routes: ['/picking-tickets'] },
  { file: 'pages/PreferredBins.jsx', routes: ['/data/preferred-bins'] },
  { file: 'pages/PurchaseOrders.jsx', routes: ['/purchase-orders'] },
  { file: 'pages/PutAway.jsx', routes: ['/putaway'] },
  { file: 'pages/RMA.jsx', routes: ['/returns/rma'] },
  { file: 'pages/RateCards.jsx', routes: ['/rate-cards'] },
  { file: 'pages/Receiving.jsx', routes: ['/receiving'] },
  { file: 'pages/Refunds.jsx', routes: ['/returns/refunds'] },
  { file: 'pages/Returns.jsx', routes: ['/returns'] },
  { file: 'pages/SalesOrders.jsx', routes: ['/sales-orders'] },
  { file: 'pages/Settings.jsx', routes: ['/settings'] },
  { file: 'pages/Tokens.jsx', routes: ['/api-tokens'] },
  { file: 'pages/TransferOrders.jsx', routes: ['/transfer-orders'] },
  { file: 'pages/Users.jsx', routes: ['/users'] },
  { file: 'pages/VehicleMovements.jsx', routes: ['/vehicle-movements'] },
  { file: 'pages/Vendors.jsx', routes: ['/vendors'] },
  { file: 'pages/WarehouseSimulation.jsx', routes: ['/warehouse-simulation'] },
  { file: 'pages/Warehouses.jsx', routes: ['/data/warehouses'] },
  { file: 'pages/Webhooks.jsx', routes: ['/webhooks'] },
  { file: 'pages/Zones.jsx', routes: ['/data/zones'] },
];

/** Routes still covered by the DOM sweep. */
export const UNCONVERTED_ROUTES = new Set(
  UNCONVERTED.flatMap((p) => p.routes),
);
