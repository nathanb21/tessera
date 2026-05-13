import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { TaskProvider } from './tasks/TaskProvider'
import { ToastProvider } from './components/Toast'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ToastProvider>
      <TaskProvider>
        <App />
      </TaskProvider>
    </ToastProvider>
  </React.StrictMode>
)
