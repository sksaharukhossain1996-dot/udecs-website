export const validProductId = id => typeof id==='string' && /^[A-Za-z0-9_+-]{1,120}$/.test(id);
export const productPath = id => validProductId(id) ? `/products/${id}/` : '';
export const routeProductId = path => /^\/products\/([A-Za-z0-9_+-]{1,120})(?:\/|\/index\.html)?$/.exec(path)?.[1] || '';
export const html = text => String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function legacyProduct(index, hash) {
  const raw = new URLSearchParams(hash.split('?')[1] || '').get('product') ?? (hash.match(/^#product=([^&?]+)/)||[])[1];
  if (!raw) return null;
  let key;
  try { key = (hash.startsWith('#product=') ? decodeURIComponent(raw) : raw).trim().toLowerCase(); } catch { return null; }
  if (!key) return null;
  const exact = index.find(e=>e.id.toLowerCase()===key) || index.find(e=>String(e.sku).toLowerCase()===key);
  if (exact) return exact;
  const approximate = index.filter(e=>e.id.toLowerCase()===`rajkot-${key}` || e.id.toLowerCase().startsWith(`${key}_`));
  return approximate.length===1 ? approximate[0] : null;
}
export function publicImage(product, origin='https://udecs.store') {
  for (const src of [product.imageUrl, ...(Array.isArray(product.photos) ? product.photos : [])]) {
    if (typeof src !== 'string' || !src || (!src.startsWith('/') && !src.startsWith('https://'))) continue;
    try { const url=new URL(src,origin); if (url.protocol==='https:' && !url.username && !url.password) return url.href; } catch {}
  }
}

// KT-140's existing store photo is inline, not an HTTP image URL. The published
// copy is byte-identical; don't reference it if the current catalog photo changes.
export async function verifiedProductImage(product) {
  const url = publicImage(product);
  if (url) return url;
  if (product.id !== 'prod-kt-140' || !product.imageUrl?.startsWith('data:image/jpeg;base64,') || !globalThis.crypto?.subtle) return;
  const bytes = Uint8Array.from(atob(product.imageUrl.slice('data:image/jpeg;base64,'.length)), c => c.charCodeAt(0));
  const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)), c=>c.toString(16).padStart(2,'0')).join('');
  if (digest.slice(0,12) === '9c171903144a') return 'https://udecs.store/product-images/kt-140-9c171903144a.jpg';
}
