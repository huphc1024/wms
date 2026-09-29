/**
 * Ant Design theme for the Sơn Lộc admin panel.
 *
 * The values are not picked fresh: they are the design tokens the hand
 * written App.css has used since the start (`--accent`, `--cream`,
 * `--border`, the Instrument Sans / JetBrains Mono pair). Feeding them to
 * ConfigProvider means a migrated page and a not-yet-migrated page sit
 * side by side without a visible seam, which is what makes a page by page
 * migration bearable -- the operator should not be able to tell which
 * pages have moved.
 *
 * Keep this file as the single source of brand truth for antd. Per
 * component overrides belong in `components` below, never as inline
 * styles on a page: inline styles are exactly what this migration exists
 * to delete.
 */

export const BRAND = {
  accent: '#8E2715',
  accentHover: '#A83020',
  copper: '#C4722A',
  cream: '#FCF4E3',
  bg: '#FAFAF7',
  surface: '#F5F3EE',
  white: '#FFFFFF',
  text: '#1A1714',
  textSecondary: '#6B5F50',
  textTertiary: '#A89A88',
  border: '#E8E2D8',
  borderDark: '#D4CDC0',
  success: '#2D7A3A',
  warning: '#8A6D1B',
  danger: '#8E2715',
  info: '#1E5F8A',
  sans: "'Instrument Sans', 'Helvetica Neue', sans-serif",
  mono: "'JetBrains Mono', 'Fira Code', monospace",
};

export const antdTheme = {
  token: {
    colorPrimary: BRAND.accent,
    colorLink: BRAND.accent,
    colorSuccess: BRAND.success,
    colorWarning: BRAND.warning,
    colorError: BRAND.danger,
    colorInfo: BRAND.info,

    colorText: BRAND.text,
    colorTextSecondary: BRAND.textSecondary,
    colorTextTertiary: BRAND.textTertiary,
    // Pinned rather than left to antd's derivation, which works from the
    // base palette this theme has already overridden. They are the same
    // values App.css gives a disabled .btn, so a greyed-out <Button> and
    // a greyed-out .btn look alike -- and a disabled control is visibly
    // disabled before anyone clicks it.
    colorTextDisabled: BRAND.textTertiary,
    colorBgContainerDisabled: BRAND.surface,
    colorBorder: BRAND.borderDark,
    colorBorderSecondary: BRAND.border,
    colorBgBase: BRAND.white,
    colorBgLayout: BRAND.bg,
    colorBgContainer: BRAND.white,

    fontFamily: BRAND.sans,
    fontFamilyCode: BRAND.mono,
    fontSize: 14,

    // The existing UI is square-ish and dense; antd's default 6px radius
    // and roomier spacing would make migrated pages read as a different
    // product sitting next to the old ones.
    borderRadius: 6,
    borderRadiusLG: 8,
    borderRadiusSM: 4,
    wireframe: false,
  },
  components: {
    // A warehouse operator scans a table for one row among fifty, so the
    // table stays tight: antd's default padding costs about three rows
    // per screen on a laptop.
    Table: {
      headerBg: BRAND.surface,
      headerColor: BRAND.textSecondary,
      headerSplitColor: BRAND.border,
      borderColor: BRAND.border,
      rowHoverBg: BRAND.surface,
      cellPaddingBlock: 10,
      cellPaddingInline: 12,
      headerBorderRadius: 6,
      // antd tints the footer band grey by default, which makes a normal
      // button sitting in it (the CSV export) read as disabled.
      footerBg: BRAND.white,
      footerColor: BRAND.textSecondary,
    },
    Button: {
      primaryShadow: 'none',
      defaultShadow: 'none',
      dangerShadow: 'none',
      fontWeight: 600,
    },
    Modal: {
      titleFontSize: 17,
      headerBg: BRAND.white,
      contentBg: BRAND.white,
    },
    Input: { paddingBlock: 6 },
    Select: { optionSelectedBg: BRAND.surface },
    Tag: { defaultBg: BRAND.surface, defaultColor: BRAND.textSecondary },
    Form: { labelColor: BRAND.textSecondary, labelFontSize: 12, itemMarginBottom: 16 },
  },
};

export default antdTheme;
