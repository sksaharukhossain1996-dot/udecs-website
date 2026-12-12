import React from 'react';
import type {Product} from '../../types';
import {LISTING_CATEGORIES} from '../../lib/productListing';
import {canEditListing} from '../../lib/productEdit';
export const CATEGORY_LABELS:Record<string,string>={kitchen:'Kitchen',sports:'Sports',wholesale:'Wholesale',industrial:'Industrial'};
export const PAGE_SIZES=[25,50,100];
const input='w-full rounded-lg border border-slate-300 bg-white p-3 text-base';
export type ListFilters={query:string;category:string;status:string;stock:string;supplier:string;sortBy:string;pageSize:number};
export function listingState(p:Product){return (p as any).hidden?'archived':(p as any).listingStatus==='draft'?'draft':'active';}
function badge(state:string){return state==='draft'?'bg-amber-100 text-amber-800':state==='archived'?'bg-slate-200 text-slate-700':'bg-emerald-100 text-emerald-800';}
export function ProductListPanel({rows,total,counts,supplierCounts,filters,onChange,page,pageCount,start,end,onPage,onEdit,onToggle,onDelete,disabled,loaded,onCsv,onPdf,onXlsx}:{
 rows:Product[];total:number;counts:{all:number;active:number;draft:number;archived:number};supplierCounts:{own:number;rajkot:number};filters:ListFilters;
 onChange:(patch:Partial<ListFilters>)=>void;page:number;pageCount:number;start:number;end:number;onPage:(page:number)=>void;
 onEdit:(p:Product)=>void;onToggle:(p:Product)=>void;onDelete:(p:Product)=>void;disabled:boolean;loaded:boolean;
 onCsv:()=>void;onPdf:()=>void;onXlsx:()=>void}){
 const set=(patch:Partial<ListFilters>)=>onChange(patch);
 return <div className="bg-white rounded-xl border p-4 sm:p-5 space-y-4">
  <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
   <label className="block text-sm">Search (name, SKU, HSN)<input className={input} aria-label="Search products" value={filters.query} onChange={e=>set({query:e.target.value})} placeholder="Search..."/></label>
   <label className="block text-sm">Category<select className={input} value={filters.category} onChange={e=>set({category:e.target.value})}><option value="all">All categories</option>{LISTING_CATEGORIES.map(c=><option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}</select></label>
   <label className="block text-sm">Status<select className={input} value={filters.status} onChange={e=>set({status:e.target.value})}><option value="all">All ({counts.all})</option><option value="active">Active ({counts.active})</option><option value="draft">Draft ({counts.draft})</option><option value="archived">Archived ({counts.archived})</option></select></label>
   <label className="block text-sm">Stock<select className={input} value={filters.stock} onChange={e=>set({stock:e.target.value})}><option value="all">Any stock</option><option value="in">In stock</option><option value="low">Low stock</option><option value="out">Out of stock</option></select></label>
   <label className="block text-sm">Supplier<select className={input} value={filters.supplier} onChange={e=>set({supplier:e.target.value})}><option value="own">My own listings ({supplierCounts.own})</option><option value="rajkot">Rajkot supplier ({supplierCounts.rajkot})</option><option value="all">All products ({counts.all})</option></select></label>
   <label className="block text-sm">Sort by<select className={input} value={filters.sortBy} onChange={e=>set({sortBy:e.target.value})}><option value="name">Name A-Z</option><option value="price-asc">Price low to high</option><option value="price-desc">Price high to low</option><option value="stock-asc">Stock low to high</option><option value="stock-desc">Stock high to low</option><option value="updated">Recently updated</option></select></label>
   <label className="block text-sm">Rows per page<select className={input} value={filters.pageSize} onChange={e=>set({pageSize:Number(e.target.value)})}>{PAGE_SIZES.map(n=><option key={n} value={n}>{n}</option>)}</select></label>
   <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
    <button disabled={disabled} className="border rounded-lg px-3 py-2" onClick={onCsv}>Export CSV ({total})</button>
    <button disabled={disabled} className="border rounded-lg px-3 py-2" onClick={onPdf}>Export PDF</button>
    <button disabled={disabled} className="border rounded-lg px-3 py-2" onClick={onXlsx}>Export XLSX</button>
   </div>
  </div>
  <p className="text-sm text-slate-600">{loaded?`${total} products match · showing ${start}-${end} · Active ${counts.active}, Draft ${counts.draft}, Archived ${counts.archived}`:'Waiting for server data.'}</p>
  {!loaded?<p>Waiting for server data. Edit and Delete are unavailable.</p>:!rows.length?<p className="p-4 bg-slate-50 rounded-lg">Is filter par koi product nahi mila.</p>:
   <div className="space-y-3">{rows.map(p=>{const state=listingState(p),editable=canEditListing(p)&&state!=='archived';return <article key={p.id} className="border rounded-xl p-3 flex flex-wrap sm:flex-nowrap gap-3 items-center min-w-0">
     {p.imageUrl?<img src={p.imageUrl} alt="" className="w-16 h-16 object-contain shrink-0 border rounded-lg bg-white"/>:<div className="w-16 h-16 shrink-0 border rounded-lg grid place-items-center text-[10px] text-slate-400">No photo</div>}
     <div className="min-w-0 flex-1">
      <p className="font-semibold break-words">{p.name}</p>
      <p className="text-xs text-slate-500 break-all">SKU {p.sku} · {CATEGORY_LABELS[p.category]||p.category} · HSN {p.hsn} · GST {p.gstRate}%</p>
      <p className="text-sm">Rs{p.price}{(p.originalPrice||0)>p.price&&<span className="text-xs text-slate-400 line-through ml-2">MRP Rs{p.originalPrice}</span>} · Stock {p.stock}{(p as any).listingType==='b2b'?' · B2B':''}</p>
     </div>
     <div className="flex flex-wrap items-center gap-2 shrink-0">
      {canEditListing(p)?<span className={badge(state)+' text-xs px-2 py-1 rounded-full font-semibold capitalize'}>{state}</span>:<span className="bg-slate-100 text-slate-600 text-xs px-2 py-1 rounded-full font-semibold">Supplier</span>}
      <button disabled={disabled||!editable} onClick={()=>onEdit(p)} className="border px-3 py-2 rounded-lg">Edit</button>
      <button disabled={disabled||!editable} onClick={()=>onToggle(p)} className="border px-3 py-2 rounded-lg">{state==='draft'?'Make Active':'Make Draft'}</button>
      <button disabled={disabled||!editable} onClick={()=>onDelete(p)} className="text-red-700 border border-red-200 px-3 py-2 rounded-lg disabled:opacity-40">Delete</button>
     </div>
    </article>;})}</div>}
  {loaded&&total>filters.pageSize&&<div className="flex items-center justify-between gap-2 flex-wrap"><button disabled={page<=1} onClick={()=>onPage(page-1)} className="border px-3 py-2 rounded-lg disabled:opacity-40">← Previous</button><p className="text-sm">Page {page} of {pageCount}</p><button disabled={page>=pageCount} onClick={()=>onPage(page+1)} className="border px-3 py-2 rounded-lg disabled:opacity-40">Next →</button></div>}
 </div>;
}
