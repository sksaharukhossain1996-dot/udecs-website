import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {ProductListPanel} from '../src/components/admin/ProductListPanel';
import {ProductEditForm} from '../src/components/admin/ProductEditDialog';
import {editInputFor} from '../src/lib/productEdit';
import type {Product} from '../src/types';

function photo(label:string,bg:string){const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="200" height="200" fill="${bg}"/><circle cx="100" cy="80" r="45" fill="#ffffff" opacity="0.85"/><rect x="55" y="140" width="90" height="14" rx="7" fill="#ffffff" opacity="0.85"/><text x="100" y="190" font-family="Arial" font-size="14" fill="#ffffff" text-anchor="middle">${label}</text></svg>`;return 'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);}
function p(o:Partial<Product>&{name:string;sku:string;price:number;stock:number}):Product{return {id:'OWNER_'+o.sku.toLowerCase().padEnd(32,'0'),nameBn:o.name,nameHi:o.name,description:'Demo description',descriptionBn:'',category:'kitchen',hsn:'73239390',gstRate:18,wholesalePrice:o.price,minWholesaleQty:1,minStockAlert:5,rating:0,reviewsCount:0,imageIcon:'i-box',imageUrl:photo(o.sku,'#183758'),photos:[],listingStatus:'active',...o} as unknown as Product;}
const items:Product[]=[
 p({name:'Jarview Face Ice Roller',sku:'JRV-ICE-01',price:63,stock:42,category:'kitchen',originalPrice:99,listingStatus:'active'}),
 p({name:'Stainless Steel Masala Box 7 Compartment',sku:'KIT-MSB-07',price:349,stock:8,category:'kitchen',originalPrice:499,listingStatus:'active'}),
 p({name:'UDECS Cotton Kitchen Apron',sku:'KIT-APR-02',price:189,stock:0,category:'kitchen',listingStatus:'active'}),
 p({name:'Yoga Mat 6mm Anti-Slip',sku:'SPT-YGM-06',price:449,stock:120,category:'sports',originalPrice:699,listingStatus:'active'}),
 p({name:'Resistance Band Set (5 pcs)',sku:'SPT-RBS-05',price:299,stock:3,category:'sports',listingStatus:'draft'}),
 p({name:'Steel Water Bottle 1L (Bulk)',sku:'WHL-BTL-1L',price:145,stock:600,category:'wholesale',listingType:'b2b',listingStatus:'active'}),
 p({name:'Cotton Hand Gloves (12 pair pack)',sku:'WHL-GLV-12',price:210,stock:250,category:'wholesale',listingType:'b2b',listingStatus:'draft'}),
 p({name:'Industrial Safety Helmet ISI',sku:'IND-HLM-ISI',price:275,stock:64,category:'industrial',listingStatus:'active'}),
 p({name:'Heavy Duty Tool Kit 40 pcs',sku:'IND-TKT-40',price:1299,stock:12,category:'industrial',originalPrice:1599,listingStatus:'active'}),
 p({name:'Old Stock - Plastic Hanger Set',sku:'KIT-HNG-OLD',price:99,stock:5,category:'kitchen',hidden:true,listingStatus:'active'})];
const counts={all:items.length,active:items.filter(x=>!x.hidden&&x.listingStatus!=='draft').length,draft:items.filter(x=>x.listingStatus==='draft'&&!x.hidden).length,archived:items.filter(x=>x.hidden).length};
const filters={query:'',category:'all',status:'all',stock:'all',supplier:'own',sortBy:'name',pageSize:25};
const noop=()=>{};
const editProduct=items[1];
const editForm=editInputFor(editProduct);
export function render(){
 const list=renderToStaticMarkup(<ProductListPanel rows={items} total={items.length} counts={counts} supplierCounts={{own:items.length,rajkot:920}} filters={filters} onChange={noop} page={1} pageCount={1} start={1} end={items.length} onPage={noop} onEdit={noop} onToggle={noop} onDelete={noop} disabled={false} loaded onCsv={noop} onPdf={noop} onXlsx={noop}/>);
 const draftOnly=renderToStaticMarkup(<ProductListPanel rows={items.filter(x=>x.listingStatus==='draft'&&!x.hidden)} total={counts.draft} counts={counts} supplierCounts={{own:items.length,rajkot:920}} filters={{...filters,status:'draft',query:'',sortBy:'stock-asc'}} onChange={noop} page={1} pageCount={1} start={1} end={counts.draft} onPage={noop} onEdit={noop} onToggle={noop} onDelete={noop} disabled={false} loaded onCsv={noop} onPdf={noop} onXlsx={noop}/>);
 const edit=renderToStaticMarkup(<ProductEditForm product={editProduct} form={{...editForm,photos:[photo('FRONT','#183758'),photo('BACK','#2f6f4f'),photo('SIDE','#8a5a1f')]}} set={noop} photos={[photo('FRONT','#183758'),photo('BACK','#2f6f4f'),photo('SIDE','#8a5a1f')]} onAddPhotos={noop} onMove={noop} onRemove={noop} busy={false} attempted={false} error='' photoNote='' dirty inline/>);
 const importPreview=`
 <div class="bg-white rounded-xl border p-4 sm:p-5 space-y-4">
  <h3 class="text-xl font-bold">CSV import / export</h3>
  <p class="text-sm text-slate-600">Ek CSV se kai naye products ek saath. Existing SKU kabhi overwrite nahi hoga - woh row error dikhayega. Photo link ke bina row Draft me jaata hai (store par nahi dikhega) - photo add karke Active karein.</p>
  <div class="flex flex-wrap gap-2"><button class="border rounded-lg px-3 py-2" disabled>Download CSV template</button><button class="border rounded-lg px-3 py-2" disabled>Export all products CSV (199)</button></div>
  <label class="block text-sm font-semibold">Choose filled CSV<input class="w-full rounded-lg border border-slate-300 bg-white p-3 text-base" type="file" disabled></label>
  <p class="p-3 bg-slate-50 rounded-lg text-sm">File padha: 3 row valid, 2 row me error.</p>
  <div class="overflow-x-auto border rounded-lg"><table class="w-full text-sm"><thead class="bg-slate-50 text-left"><tr><th class="p-2">Line</th><th class="p-2">SKU</th><th class="p-2">Result</th></tr></thead><tbody>
   <tr class="border-t"><td class="p-2">2</td><td class="p-2">KIT-NEW-01</td><td class="p-2 text-emerald-700">Will go live as Active.</td></tr>
   <tr class="border-t"><td class="p-2">3</td><td class="p-2">KIT-NEW-02</td><td class="p-2 text-emerald-700">No photo link, so it imports as Draft.</td></tr>
   <tr class="border-t"><td class="p-2">4</td><td class="p-2">JRV-ICE-01</td><td class="p-2 text-red-700">SKU already exists in the live catalog. Existing products are never overwritten.</td></tr>
   <tr class="border-t"><td class="p-2">5</td><td class="p-2">KIT-NEW-05</td><td class="p-2 text-red-700">GST rate must be5, 12, 18 or28.</td></tr>
  </tbody></table></div>
  <button class="bg-emerald-700 text-white px-4 py-3 rounded-lg" disabled>Import 3 products</button>
 </div>`;
 const banner=`<div class="max-w-6xl mx-auto mb-4 p-3 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 text-sm"><b>PREVIEW</b> - naya product listing system ka design preview. Kuch bhi deploy nahi hua; live store aur live data waisa hi hai.</div>`;
 return `<div class="bg-slate-100 p-4 font-sans">${banner}
  <div class="max-w-6xl mx-auto space-y-6">
   <div class="flex flex-wrap gap-2">${[['Product list',1],['Add product',0],['CSV import/export',0]].map(([label,on])=>`<span class="${on?'bg-[#183758] text-white':'bg-white border'} px-4 py-2 rounded-lg font-semibold">${label}</span>`).join('')}</div>
   <div><h2 class="text-2xl font-bold text-slate-800 mb-2">1. Product list - search, filter, sort, pagination, Active/Draft</h2>${list}</div>
   <div><h2 class="text-2xl font-bold text-slate-800 mb-2">2. Filter chalu - sirf Draft products</h2>${draftOnly}</div>
   <div><h2 class="text-2xl font-bold text-slate-800 mb-2">3. Inline edit - price, MRP, stock, category, HSN, GST, description, photos, Active/Draft</h2>${edit}</div>
   <div><h2 class="text-2xl font-bold text-slate-800 mb-2">4. CSV bulk import - validate pehle, phir import</h2>${importPreview}</div>
  </div></div>`;
}
