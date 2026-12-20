import { auth } from './config';
import { PUBLIC_CATALOG_API } from './publicCatalog';

export type SeoPageId = 'home' | 'shop' | 'b2b' | 'product';

export interface SeoPage {
  title: string;
  description: string;
}

export type SeoMap = Partial<Record<SeoPageId, SeoPage>>;

export const SEO_PAGES: { id: SeoPageId; label: string; path: string; hint: string }[] = [
  { id: 'home', label: 'Home page', path: '/', hint: 'udecs.store ka pehla page' },
  { id: 'shop', label: 'Shop Now page', path: '/shop-now.html', hint: 'saare products wala page' },
  { id: 'b2b', label: 'B2B wholesale page', path: '/b2b.html', hint: 'wholesale page' },
  { id: 'product', label: 'Product pages (template)', path: '/products/', hint: '{name} aur {price} likh sakte hain - har product page par apne aap bharenge' },
];

let cached: SeoMap | null = null;

export async function fetchSeo(force = false): Promise<SeoMap> {
  if (cached && !force) return cached;
  try {
    const res = await fetch(PUBLIC_CATALOG_API + '/api/public/seo', { credentials: 'omit', cache: 'no-store' });
    if (!res.ok) return (cached = {});
    const data: any = await res.json().catch(() => null);
    const seo = data?.seo;
    cached = seo && typeof seo === 'object' ? (seo as SeoMap) : {};
    return cached;
  } catch {
    return (cached = cached || {});
  }
}

function fill(template: string, vars: Record<string, string>) {
  return String(template || '').replace(/\{(name|price)\}/g, (_, key: string) => vars[key] || '');
}

function setMeta(name: string, content: string) {
  let el = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute('name', name);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

/** Applies the owner's saved SEO text to the current page. No saved text = page keeps its own. */
export async function applySeo(pathname: string, product?: { name?: string; price?: number | string }): Promise<void> {
  const seo = await fetchSeo();
  const path = (pathname.replace(/\/+$/, '') || '/').replace(/\/index\.html$/, '') || '/';
  // An open product page wins over the page path (the storefront also opens
  // products as /#product=<id>, where the path alone would read as the home page).
  const page: SeoPageId | null = product ? 'product'
    : path === '' || path === '/' ? 'home'
      : path.endsWith('/shop-now.html') ? 'shop'
        : path.endsWith('/b2b.html') ? 'b2b'
          : path.includes('/products/') ? 'product'
            : null;
  if (!page) return;
  // A product template needs a real product name; without it the title would read
  // "- Rs  | UDECS STORE", so the page keeps its own title instead.
  if (page === 'product' && !String(product?.name || '').trim()) return;
  const entry = seo[page];
  if (!entry || (!entry.title && !entry.description)) return;
  const vars = { name: String(product?.name || ''), price: product?.price === undefined ? '' : String(product.price) };
  const title = fill(entry.title, vars).trim();
  const description = fill(entry.description, vars).trim();
  if (title) document.title = title;
  if (description) setMeta('description', description);
}

export async function saveSeo(pages: SeoMap): Promise<void> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error('Could not save - your session may have expired. Reload and sign in again.');
  let res: Response;
  try {
    res = await fetch(PUBLIC_CATALOG_API + '/api/owner/seo-save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
      body: JSON.stringify({ pages }),
    });
  } catch {
    throw new Error('Could not reach the server. Check your internet and try again.');
  }
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(String((data && data.error) || ('Save failed (' + res.status + ')')));
  cached = null;
}
