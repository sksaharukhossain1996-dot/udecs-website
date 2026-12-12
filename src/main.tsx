import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

// PWA: register the offline-shell service worker in production builds only
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  // A page that is already open keeps running the old bundle. When a new worker
  // takes over, reload once so the new deploy (and the new login) shows up.
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', {updateViaCache: 'none'})
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  });
}
