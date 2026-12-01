import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import NativeBackHandler from './components/NativeBackHandler.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <NativeBackHandler />
      <App />
    </BrowserRouter>
  </StrictMode>,
)
