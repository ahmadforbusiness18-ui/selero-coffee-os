import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'

if ('serviceWorker' in navigator && import.meta.env.PROD) window.addEventListener('load', () => {
  const workerUrl = new URL(`${import.meta.env.BASE_URL}sw.js`, window.location.href)
  void navigator.serviceWorker.register(workerUrl)
})

ReactDOM.createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
