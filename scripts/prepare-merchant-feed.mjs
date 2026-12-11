// Private, deliberately narrow export. Re-run immediately before Merchant upload.
// The offer URL and image must already be live before issuing an upload-ready feed.
import { readFile, writeFile } from 'node:fs/promises';
import { productPath, verifiedProductImage } from '../src/lib/productSeo.mjs';
const cfg = JSON.parse(await readFile('firebase-applet-config.json','utf8'));
const destination = process.argv[2];
if (!destination) throw Error('Pass a private output path outside the deploy tree.');
const id = 'prod-kt-140';
const r = await fetch(`https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${cfg.firestoreDatabaseId||'(default)'}/documents/products/${id}?key=${encodeURIComponent(cfg.apiKey)}`,{signal:AbortSignal.timeout(8000)});
if (!r.ok) throw Error(`Catalog read failed (${r.status})`);
const { fields } = await r.json();
const p = { id, ...Object.fromEntries(Object.entries(fields).map(([k,v]) => [k, v.stringValue ?? (v.integerValue===undefined ? undefined : Number(v.integerValue)) ?? v.doubleValue ?? v.booleanValue])) };
const image = await verifiedProductImage(p);
if (!image || p.sku !== 'KT-140' || !p.name || !p.description || p.hidden || p.gatewayVerification || p.browseOnly || p.stockManaged === false || p.supplierInStock === false || p.supplier === 'rajkot' || p.category === 'wholesale' || p.shippingMode === 'quote' || p.gstExtra || (p.minimumOrderQty ?? 1) > 1 || (p.quantityStep ?? 1) > 1 || !Number.isFinite(p.stock) || p.stock <= 0 || !Number.isFinite(p.price) || p.price <= 0) throw Error('KT-140 no longer qualifies for the draft feed.');
const link = 'https://udecs.store' + productPath(p.id);
const draft = process.argv.includes('--draft');
if (!draft) {
  const [page, photo] = await Promise.all([link,image].map(url=>fetch(url,{signal:AbortSignal.timeout(8000)})));
  if (!page.ok || !(await page.text()).includes(`<link rel="canonical" href="${link}">`) || !photo.ok || !photo.headers.get('content-type')?.startsWith('image/')) throw Error('Product page/image not live. Do not upload this feed.');
}
const columns=['id','title','description','link','image_link','availability','price','condition','brand'];
const values=[p.sku,p.name,p.description,link,image,'in_stock',p.price.toFixed(2)+' INR','new',p.brand?.trim() || 'Apex'];
const cell = x => String(x).replace(/[\t\r\n]/g,' ').trim();
await writeFile(destination,[columns,values].map(row=>row.map(cell).join('\t')).join('\n')+'\n');
console.log(`${draft?'DRAFT ONLY':'LIVE URL CHECKED'}: 1 candidate; verify GTIN/MPN/condition before submission. ${new Date().toISOString()}`);
