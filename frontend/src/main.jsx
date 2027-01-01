import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// The colours of the new design come before the first page, and only when it is switched on.
if (import.meta.env.VITE_NEW_DESIGN === 'on') await import('./newdesign/newdesign.css');

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
