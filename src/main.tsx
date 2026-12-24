import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import './store-premium.css';
import './customer-surfaces-brand.css';
import './storefront-ads.css';
import { routeProductId } from './lib/productSeo.mjs';
// Category views are part of the homepage; generated product URLs use the same entry.
const retailHome = ['/', '/index.html'].includes(location.pathname) && !new URLSearchParams(location.search).has('customer-portal');
const b2b = location.pathname === '/b2b.html';
const shopNow = location.pathname === '/shop-now.html';
if (retailHome || b2b || shopNow || routeProductId(location.pathname)) document.documentElement.classList.add('premium-store');
if (retailHome || b2b || shopNow || routeProductId(location.pathname) || new URLSearchParams(location.search).has('customer-portal')) {
  const fonts = document.createElement('link');
  fonts.rel = 'stylesheet';
  fonts.href = 'https://fonts.googleapis.com/css2?family=Poppins:wght@600;700;800&family=Inter:wght@400;500;600;700&display=swap';
  document.head.appendChild(fonts);
}

// Ek purane tab me agar deploy ke baad koi lazily-loaded file 404 ho jaye to page
// khaali ho jata tha. Aise case me (aur kisi bhi crash par) ek baar khud reload.
const RELOAD_FLAG = 'udecs.recoverAt';
function recoverOnce(reason: string) {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_FLAG) || 0);
    if (Date.now() - last < 60000) return false;
    sessionStorage.setItem(RELOAD_FLAG, String(Date.now()));
  } catch {
    return false;
  }
  const box = document.getElementById('udecs-crash-note');
  if (box) box.textContent = 'Page refresh ho raha hai... (' + reason + ')';
  window.setTimeout(() => window.location.reload(), 600);
  return true;
}

function showCrashNote() {
  if (document.getElementById('udecs-crash-note')) return;
  const d = document.createElement('div');
  d.id = 'udecs-crash-note';
  d.style.cssText =
    'position:fixed;inset:0;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;font:600 15px system-ui,sans-serif;color:#0F1913;background:#f7f9fc;z-index:9999;padding:24px;text-align:center';
  d.textContent = 'This page could not load. Check your internet and tap Reload.';
  const b = document.createElement('button');
  b.textContent = 'Reload';
  b.style.cssText = 'padding:10px 22px;border-radius:8px;border:0;background:#3C6656;color:#fff;font:700 14px system-ui,sans-serif';
  b.onclick = () => window.location.reload();
  d.appendChild(b);
  document.body.appendChild(d);
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    // Purana bundle + naya deploy = chunk 404. Ek reload se theek ho jata hai.
    if (!recoverOnce('component crash')) showCrashNote();
    if (import.meta.env.DEV) console.error('UDECS crash:', error);
  }
  render() {
    if (this.state.failed) {
      return (
        <div style={{ padding: 32, fontFamily: 'system-ui,sans-serif', color: '#0F1913' }}>
          <h1 style={{ fontSize: 20, fontWeight: 800 }}>This page did not load</h1>
          <p style={{ fontSize: 14, marginTop: 8 }}>Tap Reload to try again. Your data is safe.</p>
          <button
            onClick={() => window.location.reload()}
            style={{ marginTop: 16, padding: '10px 22px', borderRadius: 8, border: 0, background: '#0F1913', color: '#fff', fontWeight: 700 }}
          >
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

window.addEventListener('error', (event) => {
  const msg = String((event as ErrorEvent).message || '');
  if (/dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i.test(msg)) recoverOnce('naya code aaya');
});

window.addEventListener('unhandledrejection', (event) => {
  const msg = String((event as PromiseRejectionEvent).reason?.message || (event as PromiseRejectionEvent).reason || '');
  if (/dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i.test(msg)) recoverOnce('naya code aaya');
});

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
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

// Owner-editable page titles/descriptions (dashboard -> Website Editor -> SEO).
// The management dashboard does not need SEO or analytics, so neither loads there.
const dashboardEntry = typeof window !== 'undefined' && ((window as any).__UDECS_STAFF_ENTRY__ === true || (window as any).__UDECS_EXPORT_ENTRY__ === true);
if (!dashboardEntry) {
  import('./firebase/config').then(({ startAnalytics }) => void startAnalytics()).catch(() => {});
  import('./firebase/seoService').then(({ applySeo }) => {
    void applySeo(window.location.pathname);
    window.addEventListener('popstate', () => void applySeo(window.location.pathname));
  }).catch(() => {});
}
