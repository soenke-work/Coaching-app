import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startAutoSync } from './data/sync'
import { initTheme } from './ui/theme'

if (navigator.storage?.persist) navigator.storage.persist().catch(() => {})
initTheme()
startAutoSync()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
