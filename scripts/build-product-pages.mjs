// Generate only public product routes. The browser loads price and stock live.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { CHUNK_COUNT, INDEX_COLLECTION, INDEX_VERSION } from '../public/catalog-index-core.mjs';
import { productPath, validProductId, html } from '../src/lib/productSeo.mjs';

const cfg = JSON.parse(await readFile('firebase-applet-config.json', 'utf8'));
const base = `https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId || '(default)'}/documents`;
const chunks = await Promise.all(Array.from({ length: CHUNK_COUNT }, async (_, i) => {
  const id = String(i).padStart(2, '0');
  const response = await fetch(`${base}/${INDEX_COLLECTION}/${id}?key=${encodeURIComponent(cfg.apiKey)}`, { signal: AbortSignal.timeout(18000) });
  if (!response.ok) throw Error(`Public catalog index unavailable (${response.status}, chunk ${id})`);
  const { fields } = await response.json();
  if (Number(fields?.version?.integerValue) !== INDEX_VERSION || !Array.isArray(fields?.entries?.arrayValue?.values)) throw Error(`Bad public catalog index chunk ${id}`);
  return fields.entries.arrayValue.values.map(x => Object.fromEntries(Object.entries(x.mapValue.fields).map(([k,v]) => [k,v.stringValue])));
}));
const current = chunks.flat();
if (!current.length || new Set(current.map(x => x.id)).size !== current.length || current.some(x => !validProductId(x.id) || !x.name || !x.sku)) throw Error('Invalid product route set');
const template = await readFile('dist/index.html', 'utf8');
const sitemap = await readFile('public/sitemap.xml', 'utf8');
const origin = 'https://udecs.store';
const rows = [];
for (const item of current.sort((a,b) => a.id.localeCompare(b.id,'en'))) {
  const path = productPath(item.id), url = origin + path;
  const name = item.supplier === 'rajkot' ? item.name.replace(/ali\s*rajkot|rajkot/gi, 'UDECS') : item.name;
  const title = `${name} | UDECS STORE`;
  const description = `View ${name} at UDECS STORE. Check current product details and availability.`;
  const tags = new Map([
    ['title', [/\s*<title>[^<]*<\/title>/, `\n    <title>${html(title)}</title>`]],
    ['canonical', [/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}">`]],
    ['description', [/<meta name="description"[^>]*>/, `<meta name="description" content="${html(description)}">`]],
    ['og:title', [/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${html(title)}">`]],
    ['og:description', [/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${html(description)}">`]],
    ['og:url', [/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}">`]],
    ['root', [/<div id="root"><\/div>/, `<div id="root"><main class="product-route-initial"><p><a href="/">UDECS STORE</a> / Catalog</p><h1>${html(name)}</h1><p>SKU ${html(item.sku)}</p><p>Current product details load from the store.</p><p><a href="/#products">Browse the catalog</a></p></main></div>`]],
  ]);
  let page = template;
  for (const [key, [regex, replacement]] of tags) {
    if (!regex.test(page)) throw Error(`Page template missing ${key}`);
    page = page.replace(regex, () => replacement);
  }
  const dir = `dist${path}`;
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}index.html`, page);
  rows.push(`  <url><loc>${url}</loc></url>`);
}
await writeFile('dist/product-routes.json', JSON.stringify(current.map(x=>x.id)));
await writeFile('dist/sitemap.xml', sitemap.replace('</urlset>', `${rows.join('\n')}\n</urlset>`));
console.log(`Generated ${rows.length} static product pages and sitemap entries.`);
