import { ConfigProvider } from 'antd';
import viVN from 'antd/locale/vi_VN';
import { AuthProvider } from './auth.jsx';
import { WarehouseProvider } from './warehouse.jsx';
import { useTheme } from './theme/theme.jsx';
import { buildAntdTheme } from './theme/antdTheme.js';
import App from './App.jsx';

/**
 * Feeds antd the palette for whichever mode is currently set.
 *
 * It sits between ThemeProvider and the app because ConfigProvider takes
 * its theme as a prop, not from context -- so something has to read the
 * mode and rebuild the config when it changes. That is the whole job.
 */
export default function ThemedApp() {
  const { mode } = useTheme();
  return (
    /* antd ships its own Vietnamese strings for the bits a page never
       writes by hand -- pagination, empty states, date pickers. That is
       the proper fix for the half of the UI that only a DOM walk could
       have reached. */
    <ConfigProvider theme={buildAntdTheme(mode)} locale={viVN}>
      <AuthProvider>
        <WarehouseProvider>
          <App />
        </WarehouseProvider>
      </AuthProvider>
    </ConfigProvider>
  );
}
