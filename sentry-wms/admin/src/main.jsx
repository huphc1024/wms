import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from './auth.jsx'
import { WarehouseProvider } from './warehouse.jsx'
import { LocaleProvider } from './i18n/locale.jsx'
import { ConfigProvider } from 'antd'
import viVN from 'antd/locale/vi_VN'
import { antdTheme } from './theme/antdTheme.js'
import App from './App.jsx'
import './App.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <LocaleProvider>
        {/* antd ships its own Vietnamese strings for the bits a page never
            writes by hand -- pagination, empty states, date pickers. That
            is the proper fix for the half of the UI that ContentTranslator
            could only reach by walking the DOM. */}
        <ConfigProvider theme={antdTheme} locale={viVN}>
          <AuthProvider>
            <WarehouseProvider>
              <App />
            </WarehouseProvider>
          </AuthProvider>
        </ConfigProvider>
      </LocaleProvider>
    </BrowserRouter>
  </StrictMode>
)
