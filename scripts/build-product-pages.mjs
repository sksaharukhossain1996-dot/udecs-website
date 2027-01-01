// Generate only public product routes. The browser loads price and stock live.
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { CHUNK_COUNT, INDEX_COLLECTION, INDEX_VERSION } from '../public/catalog-index-core.mjs';
import { productPath, validProductId, html, verifiedProductImage } from '../src/lib/productSeo.mjs';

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
// Live price/stock for structured data and a server-rendered price line.
// The same response is the storefront's own listed catalog, and every listed product
// needs a page: the search index only carries part of the catalog, so its routes are
// extended with every product the store lists. Fail-soft: if the public catalog is
// unreachable the pages build exactly as before.
const priceById = new Map();
const listedRoutes = new Map();
try {
  const catalogRes = await fetch('https://udecs-orders-api.sksaharukhossain1996.workers.dev/api/public/catalog', { headers: { Origin: 'https://udecs.store' }, signal: AbortSignal.timeout(60000) });
  if (catalogRes.ok) {
    const { products = [] } = await catalogRes.json();
    for (const p of products) {
      const price = Number(p.price), stock = Number(p.stock ?? 0);
      if (!p.id || !Number.isFinite(price) || price <= 0) continue;
      priceById.set(p.id, { price, inStock: stock > 0 && p.supplierInStock !== false });
      if (!validProductId(p.id) || !p.name || !p.sku) continue;
      listedRoutes.set(p.id, { id: p.id, name: String(p.name), nameBn: String(p.nameBn || p.name), sku: String(p.sku), category: String(p.category || ''), hsn: String(p.hsn || ''), supplier: String(p.supplier || '') });
    }
    console.log(`Public catalog loaded: ${priceById.size} prices, ${listedRoutes.size} listed routes`);
  } else console.warn('Public catalog unavailable', catalogRes.status);
} catch (err) { console.warn('Public catalog fetch failed:', err.message); }
const routeIds = new Set(current.map(x => x.id));
let addedRoutes = 0;
for (const [id, entry] of listedRoutes) if (!routeIds.has(id)) { routeIds.add(id); current.push(entry); addedRoutes++; }
console.log(`Route set: ${current.length} products (${current.length - addedRoutes} from the search index, ${addedRoutes} added from the listed catalog)`);

// Authoritative prices/stock from the product docs themselves (batchGet, 100 per call).
// The public catalog covers only part of the route set, so this fills the rest.
try {
  const dbPath = `projects/${cfg.projectId}/databases/${cfg.dbId || cfg.firestoreDatabaseId || '(default)'}`;
  const ids = current.map(x => x.id).filter(id => !priceById.has(id));
  for (let i = 0; i < ids.length; i += 100) {
    const slice = ids.slice(i, i + 100);
    const res = await fetch(`${base}:batchGet?key=${encodeURIComponent(cfg.apiKey)}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ documents: slice.map(id => `${dbPath}/documents/products/${id}`) }),
      signal: AbortSignal.timeout(20000)
    });
    if (!res.ok) { console.warn('batchGet failed', res.status); break; }
    const rows = await res.json();
    let added = 0;
    for (const row of rows) {
      const f = row?.found?.fields;
      if (!f) continue;
      const id = (row.found?.name || '').split('/').pop();
      if (priceById.has(id)) continue;
      const num = v => v?.integerValue ?? v?.doubleValue ?? (v?.stringValue != null ? Number(v.stringValue) : undefined);
      const price = num(f.price), stock = num(f.stock);
      if (!Number.isFinite(price) || price <= 0) continue;
      const hidden = f.hidden?.booleanValue === true, gv = f.gatewayVerification?.booleanValue === true, gstExtra = f.gstExtra?.booleanValue === true;
      if (hidden || gv || gstExtra) continue;
      priceById.set(id, { price, inStock: Number.isFinite(stock) ? stock > 0 : true });
      added++;
    }
  }
  console.log(`Prices after Firestore batchGet: ${priceById.size}`);
} catch (err) { console.warn('Firestore price batch failed:', err.message); }

const template = await readFile('dist/index.html', 'utf8');
const sitemap = await readFile('public/sitemap.xml', 'utf8');
const origin = 'https://udecs.store';
// Narrow public-content pilot. Never bake commerce fields, supplier details or
// reviews into the HTML: the storefront still gets price/stock/Offer live.
const pilotSpec = new Map([
  ['prod-kt-140', ['Thermal Stainless Steel Hotpot Set, 3 Pieces', 'kitchen', 'Mirror-polished stainless steel casserole set with double-wall PUF insulation for serving hot or cold food.', ['Set of 3 casseroles', 'Stainless steel with mirror-polished finish', 'Double-wall PUF insulation']]],
  ['0131_rechargeable_juiceblender', ['Jarview USB Rechargeable 6-Blade Juicer Blender', 'kitchen', 'A portable USB-rechargeable blender cup for blending fruit and vegetables.', ['Six-blade blender', 'USB rechargeable', 'Portable cup']]],
  ['0740_simple_puri_press', ['Jarview Stainless Steel Puri Press', 'kitchen', 'A manual stainless steel press for flattening dough for puri or papad.', ['Stainless steel', 'Manual press', 'For puri or papad dough']]],
  ['10227_plastic_manual_fruit_n_veg_juicer', ['Jarview Manual Fruit and Vegetable Juicer', 'kitchen', 'A hand-operated plastic juicer for fruit and vegetables. One juicer; bowl not included.', ['Manual operation', 'Plastic body', '1 piece; bowl not included']]],
  ['10298_ss_potato_smasher_with_handle', ['Jarview Stainless Steel Potato Masher, 17 cm', 'kitchen', 'A 17 cm stainless steel potato masher with a shaped handle. One masher per pack.', ['Stainless steel', '17 cm length', '1 piece']]],
  ['11492_apex_plastic_smart_basket_sb', ['3-in-1 Fruit and Vegetable Smart Basket', 'kitchen', 'A multipurpose basket and bowl for fruit and vegetables. One piece; colour may vary.', ['3-in-1 basket and bowl', '1 piece', 'Assorted colour']]],
  ['12221_4_stage_knife_sharpener_1pc', ['Jarview 4-Stage Manual Knife Sharpener', 'kitchen', 'A four-stage manual kitchen knife sharpener with a non-slip base. One sharpener per pack.', ['Four sharpening stages', 'Manual operation', 'Non-slip base']]],
  ['0312_mini_steam_iron_1pc', ['Jarview 2-in-1 Mini Steam Iron', 'home', 'A compact handheld garment steamer and iron for home or travel. One unit per pack.', ['Steamer and iron in one', 'Handheld design', '1 piece']]],
  ['0360_cutlery_box', ['Jarview Makeup Organizer with Drawer', 'home', 'A desktop makeup organizer with a drawer and compartments for cosmetics, jewellery and small items.', ['Drawer and separate compartments', 'Desktop storage', '1 piece']]],
  ['0627_cleaning_dustpan_n_brush', ['Long-Handle Dustpan and Brush Set, 2 Pieces', 'home', 'A long-handle dustpan and brush for everyday sweeping at home or the office.', ['Dustpan and brush set', 'Long handles', '2 pieces']]],
]);
const pilot = new Map();
const routeSet = new Set(current.map(({id}) => id));
await Promise.all([...pilotSpec].map(async ([id, data]) => {
  if (!routeSet.has(id)) return;
  try {
    const options = new URLSearchParams({key: cfg.apiKey});
    for (const field of ['sku', 'name', 'imageUrl', 'photos', 'hidden', 'gatewayVerification', 'browseOnly', 'supplier', 'category', 'shippingMode', 'gstExtra']) options.append('mask.fieldPaths', field);
    const response = await fetch(`${base}/products/${encodeURIComponent(id)}?${options}`, {signal: AbortSignal.timeout(12000)});
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    const {fields:f = {}} = await response.json();
    if (!f.name?.stringValue || !f.sku?.stringValue || f.hidden?.booleanValue || f.gatewayVerification?.booleanValue || f.browseOnly?.booleanValue || f.supplier?.stringValue === 'rajkot' || f.category?.stringValue === 'wholesale' || f.shippingMode?.stringValue === 'quote' || f.gstExtra?.booleanValue) return;
    const image = await verifiedProductImage({id, imageUrl:f.imageUrl?.stringValue, photos:f.photos?.arrayValue?.values?.map(v=>v.stringValue)});
    if (!image) return;
    const [name, group, description, specs] = data;
    pilot.set(id, {name, group, description, specs, image});
  } catch (err) { console.warn(`SEO pilot skipped ${id}: ${err.message}`); }
}));
const collection = '/collections/kitchen-home/';
const pilotItems = [...pilotSpec.keys()].filter(id => pilot.has(id));
const list = ids => `<ul>${ids.map(id => `<li><a href="${productPath(id)}">${html(pilot.get(id).name)}</a></li>`).join('')}</ul>`;
const style = 'max-width:72rem;margin:1.5rem auto;padding:1rem 1.25rem;color:#233f66;font:1rem/1.5 system-ui,sans-serif';
const related = id => {
  const ids = pilotItems.filter(other => other !== id && pilot.get(other).group === pilot.get(id).group).slice(0, 3);
  return `<nav aria-label="Related products" style="${style}"><h2>Related products</h2>${list(ids)}<p><a href="${collection}">Browse Kitchen &amp; Home</a></p></nav>`;
};
const fallback = (item, fullName, featured, priceLine = 'Current price and availability load from the store.') => featured ?
  `<main class="product-route-initial" style="${style}"><p><a href="/">UDECS STORE</a> / <a href="${collection}">Kitchen &amp; Home</a></p><h1>${html(featured.name)}</h1><img src="${html(featured.image)}" alt="${html(featured.name)}" style="width:100%;max-width:360px;height:auto"><p>${html(featured.description)}</p><h2>Product details</h2><ul>${featured.specs.map(spec => `<li>${html(spec)}</li>`).join('')}</ul><p>SKU ${html(item.sku)}</p><p>${priceLine}</p></main>` :
  `<main class="product-route-initial"><p><a href="/">UDECS STORE</a> / Catalog</p><h1>${html(fullName)}</h1><p>SKU ${html(item.sku)}</p><p>${priceLine}</p><p><a href="/#products">Browse the catalog</a></p></main>`;
const beforeBody = (page, content) => {
  if (!page.includes('</body>')) throw Error('Page template missing closing body');
  return page.replace('</body>', () => `${content}\n</body>`);
};
const rows = [];
const buildDay = new Date().toISOString().slice(0, 10);
for (const item of current.sort((a,b) => a.id.localeCompare(b.id,'en'))) {
  const path = productPath(item.id), url = origin + path;
  const name = item.supplier === 'rajkot' ? item.name.replace(/ali\s*rajkot|rajkot/gi, 'UDECS') : item.name;
  const featured = pilot.get(item.id);
  const title = `${featured?.name || name} | UDECS STORE`;
  const description = featured?.description || `View ${name} at UDECS STORE. Check current product details and availability.`;
  const live = priceById.get(item.id);
  const priceLine = live ? `Price ₹${live.price} (GST included). ${live.inStock ? 'In stock, ships from our warehouse.' : 'Currently out of stock.'}` : 'Current price and availability load from the store.';
  const ld = live ? {
    '@context': 'https://schema.org', '@type': 'Product',
    name: featured?.name || name, sku: item.sku || item.id, url,
    ...(featured?.image ? { image: [featured.image] } : {}),
    brand: { '@type': 'Brand', name: 'UDECS STORE' },
    offers: {
      '@type': 'Offer', url, price: String(live.price), priceCurrency: 'INR',
      itemCondition: 'https://schema.org/NewCondition',
      availability: live.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      seller: { '@type': 'Organization', name: 'UDECS STORE' }
    }
  } : null;
  const tags = new Map([
    ['title', [/\s*<title>[^<]*<\/title>/, `\n    <title>${html(title)}</title>`]],
    ['canonical', [/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${url}">`]],
    ['description', [/<meta name="description"[^>]*>/, `<meta name="description" content="${html(description)}">`]],
    ['og:title', [/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${html(title)}">`]],
    ['og:description', [/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${html(description)}">`]],
    ['og:url', [/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${url}">`]],
    ['root', [/<div id="root"><\/div>/, `<div id="root">${fallback(item,name,featured,priceLine)}</div>`]],
    ['jsonld', [/<\/head>/, ld ? `\n    <script type="application/ld+json">${JSON.stringify(ld).replace(/</g,'\\u003c')}</script>\n  </head>` : '</head>']],
  ]);
  let page = template;
  for (const [key, [regex, replacement]] of tags) {
    if (!regex.test(page)) throw Error(`Page template missing ${key}`);
    page = page.replace(regex, () => replacement);
  }
  if (featured) page = beforeBody(page, related(item.id));
  const dir = `dist${path}`;
  await mkdir(dir, { recursive: true });
  await writeFile(`${dir}index.html`, page);
  // Only advertise pages that can show a real price. A page without a price is a thin
  // page and pulls the whole site down; the page itself stays live for direct visits.
  if (live) rows.push(`  <url><loc>${url}</loc><lastmod>${buildDay}</lastmod></url>`);
}
if (pilotItems.length) {
  const group = name => `<ul class="collection-grid">${pilotItems.filter(id => pilot.get(id).group === name).map(id => {
    const item = pilot.get(id);
    return `<li><a href="${productPath(id)}"><img src="${html(item.image)}" alt="" width="320" height="210" decoding="async"><span>${html(item.name)}</span></a></li>`;
  }).join('')}</ul>`;
  const title = 'Kitchen &amp; Home Collection | UDECS STORE';
  const description = 'Browse selected UDECS STORE kitchen tools, cookware, organizers and household essentials.';
  await mkdir(`dist${collection}`, {recursive:true});
  await writeFile(`dist${collection}index.html`, `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><meta name="description" content="${description}"><link rel="canonical" href="${origin}${collection}"><style>body{margin:0;background:#f5f7fb}.collection-header{background:#233f66;color:#fff;padding:1.15rem 1.25rem;font:700 1rem system-ui,sans-serif}.collection-header a{color:#fff}.collection-intro{padding:1rem 0}.collection-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1rem;list-style:none;padding:0}.collection-grid a{display:block;height:100%;box-sizing:border-box;color:#233f66;background:#fff;border:1px solid #d7e1ef;border-radius:12px;overflow:hidden;text-decoration:none;font-weight:650}.collection-grid a:hover span{text-decoration:underline}.collection-grid a:focus-visible{outline:3px solid #b45106;outline-offset:3px}.collection-grid img{width:100%;height:auto;display:block;aspect-ratio:4/3;object-fit:contain;background:#edf2fa}.collection-grid span{display:block;padding:.75rem;font-size:.93rem;line-height:1.35}main nav a{color:#204582}h1{font-size:clamp(2.1rem,5vw,3.3rem);line-height:1.08;margin:.55rem 0}h2{margin-top:2rem}@media(min-width:820px){.collection-grid{grid-template-columns:repeat(4,minmax(0,1fr))}}</style></head><body><header class="collection-header"><a href="/">UDECS STORE</a></header><main style="${style}"><nav aria-label="Breadcrumb"><a href="/shop-now.html">Shop all products</a> / Kitchen &amp; Home</nav><div class="collection-intro"><h1>Kitchen &amp; Home</h1><p>${description}</p></div><h2>Kitchen tools and cookware</h2>${group('kitchen')}<h2>Household essentials</h2>${group('home')}</main></body></html>`);
  for (const file of ['dist/index.html','dist/shop-now.html']) {
    const page = await readFile(file,'utf8');
    await writeFile(file, beforeBody(page, `<nav aria-label="Shop by category" style="${style}"><a href="${collection}">Shop Kitchen &amp; Home</a></nav>`));
  }
  rows.push(`  <url><loc>${origin}${collection}</loc></url>`);
}
await writeFile('dist/product-routes.json', JSON.stringify(current.map(x=>x.id)));
await writeFile('dist/sitemap.xml', sitemap.replace('</urlset>', `${rows.join('\n')}\n</urlset>`));
console.log(`Generated ${current.length} static product pages; ${rows.length} of them priced and listed in the sitemap; ${pilotItems.length} SEO pilot pages.`);
