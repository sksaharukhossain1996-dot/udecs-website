// Boss complaint: older dashboard tabs have Refresh/Reload buttons that give no sign they ran.
// This adds one small, honest confirmation: a toast showing when the reload was started.
// It reports the click, not a success claim; each tab still shows its own error if the reload fails.
const LABELS = /^(refresh|reload|refresh ledger|refresh connection|refresh saved drafts|load \/ refresh)$/i;
let installed = false;

export function installRefreshPulse() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target as HTMLElement | null;
      const button = target && target.closest ? (target.closest('button') as HTMLButtonElement | null) : null;
      if (!button) return;
      const label = (button.textContent || '').trim();
      if (!LABELS.test(label)) return;
      if (!document.querySelector('.admin-module')) return;
      showToast('Reloading started ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true }));
    },
    true
  );
}

function showToast(text: string) {
  const id = 'udecs-refresh-pulse';
  const old = document.getElementById(id);
  if (old) old.remove();
  const box = document.createElement('div');
  box.id = id;
  box.setAttribute('role', 'status');
  box.textContent = text;
  box.style.cssText =
    'position:fixed;right:18px;bottom:34px;z-index:2147483000;background:#0F1913;color:#fff;' +
    'font:600 13px system-ui,-apple-system,sans-serif;padding:10px 14px;border-radius:8px;' +
    'box-shadow:0 6px 18px rgba(0,0,0,.28);pointer-events:none;opacity:1;transition:opacity .4s';
  document.body.appendChild(box);
  setTimeout(() => {
    box.style.opacity = '0';
  }, 2200);
  setTimeout(() => {
    box.remove();
  }, 2700);
}
