import { getCurrentWebviewWindow } from '@tauri-apps/api/webviewWindow'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './styles/globals.css'

const root = document.getElementById('root')
if (!root) throw new Error('缺少应用挂载点')
if (navigator.userAgent.includes('Mac')) document.documentElement.setAttribute('data-os', 'macos')
document.documentElement.setAttribute('data-window', getCurrentWebviewWindow().label)

createRoot(root).render(
  <StrictMode>
    <App label={getCurrentWebviewWindow().label} />
  </StrictMode>,
)
