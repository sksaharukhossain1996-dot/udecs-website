// Public read-only catalog from the order service (Cloudflare worker).
//
// WHY: the storefront currently downloads the whole `products` collection. That collection is
// ~58 MB because many product docs carry base64 photos inside them, and it costs one Firestore
// read per product per new visitor. The worker serves the same catalog as lean cards (628 KB,
// ~90 KB gzipped) from a 60 s edge cache, and serves each product's photos as real image
// responses.
//
// STATUS: staged, not used by the live storefront. It turns on only when the build flag
// VITE_PUBLIC_CATALOG=1 is set (or the browser sets localStorage udecs-public-catalog=1 for a
// preview), and every caller must keep the Firestore path as the fallback. The owner asked for
// no live change until he approves the switch.
import type { Product } from '../types';
import { THUMB_IDS } from './thumbManifest';

export const PUBLIC_CATALOG_API = 'https://udecs-orders-api.sksaharukhossain1996.workers.dev';

export function publicCatalogEnabled(): boolean {
  // Boss ne 13 Dec ko approve kiya: catalog worker ke edge-cached endpoint se padho.
  // Build flag se override ho sakta hai; browser me localStorage 'udecs-public-catalog' = '0'
  // se turant purane Firestore path par wapas (rollback bina deploy).
  const flag = (import.meta as any).env?.VITE_PUBLIC_CATALOG;
  if (flag === '1') return true;
  if (flag === '0') return false;
  // 13 Dec: catalog cards ab repo ke 400px WebP thumbs (public/thumbs/<id>.webp) use karte hain,
  // isliye worker catalog default ON hai. Kill-switch: localStorage 'udecs-public-catalog' = '0'.
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('udecs-public-catalog') === '0') return false;
  } catch {}
  return true;
}

type Card = {
  id: string; name: string; nameBn?: string; sku: string; category: string; hsn: string;
  supplier: string; price: number; wholesalePrice: number; minWholesaleQty: number; stock: number;
  stockManaged: boolean; minStockAlert: number; listingType: string; featured: boolean;
  quantityStep: number; minimumOrderQty: number; weightKg: number; supplierInStock: boolean;
  rating: number; reviewsCount: number; updatedAt: string; gstRate: number; gstExtra: boolean;
  image: string;
  thumbUrl?: string;
};

// Card -> Product shape the storefront components already understand. Description and the extra
// photos are intentionally absent; openProduct must call fetchPublicProduct for those.
export function cardToProduct(c: Card): Product {
  // Cards 400px WebP thumbnail use karte hain (repo me public/thumbs/<id>.webp, ~12 KB),
  // worker ka original 1.7 MB photo sirf detail page par (fetchPublicProduct) aata hai.
  const kvThumb = c.thumbUrl ? PUBLIC_CATALOG_API + c.thumbUrl : '';
  const thumb = kvThumb || (c.image && THUMB_IDS.has(c.id) ? '/thumbs/' + c.id + '.webp' : '');
  return {
    ...(c as unknown as Product),
    ...(kvThumb ? { thumbUrl: kvThumb } : {}),
    imageUrl: thumb || (c.image ? PUBLIC_CATALOG_API + c.image : ''),
  } as Product;
}

// Ek page load par kai callers (grid, search index, count) ek hi catalog maangte hain.
// Pehle 4 alag requests ja rahi thin (har ek ~600 KB); ab in-flight promise share hota hai.
let catalogInflight: Promise<Product[]> | null = null;
export async function fetchPublicCatalog(): Promise<Product[]> {
  if (catalogInflight) return catalogInflight;
  catalogInflight = (async () => {
    const res = await fetch(PUBLIC_CATALOG_API + '/api/public/catalog', { credentials: 'omit' });
    if (!res.ok) throw new Error('Catalog is unavailable right now (' + res.status + ').');
    const data: any = await res.json();
    if (!Array.isArray(data?.products)) throw new Error('Catalog response was not understood.');
    return data.products.map(cardToProduct);
  })();
  try {
    return await catalogInflight;
  } finally {
    catalogInflight = null;
  }
}

export async function fetchPublicProduct(id: string): Promise<Product> {
  const res = await fetch(PUBLIC_CATALOG_API + '/api/public/product?id=' + encodeURIComponent(id), { credentials: 'omit' });
  if (!res.ok) throw new Error('This product is unavailable right now (' + res.status + ').');
  const data: any = await res.json();
  const p = data?.product;
  if (!p || !p.id) throw new Error('Product response was not understood.');
  const photos: string[] = Array.isArray(p.photos) ? p.photos.map((x: string) => (/^https?:\/\//i.test(x) ? x : PUBLIC_CATALOG_API + x)) : [];
  return { ...p, imageUrl: photos[0] || (p.image ? PUBLIC_CATALOG_API + p.image : '') } as Product;
}
