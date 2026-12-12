import {useLocalBack} from '../../navigation/ManagementBack';
import React,{useState}from 'react';
import type{Product}from '../../types';
import {editOwnerListing}from '../../firebase/productListingService';
import {editInputFor,sameEditInput,type ProductEditInput}from '../../lib/productEdit';
import {preparePhotos,MAX_PHOTOS}from '../../lib/photoPrep';
import {LISTING_CATEGORIES}from '../../lib/productListing';
export const EDIT_LABELS:Record<string,string>={kitchen:'Kitchen',sports:'Sports',wholesale:'Wholesale',industrial:'Industrial'};
const input='block w-full border border-slate-300 rounded p-2 text-base bg-white';
export function ProductEditForm({product,form,set,photos,onAddPhotos,onMove,onRemove,busy,attempted,error,photoNote,dirty,onSave,onBack,inline}:{
 product:Product;form:ProductEditInput;set:(k:keyof ProductEditInput,v:any)=>void;photos:string[];
 onAddPhotos:(e:React.ChangeEvent<HTMLInputElement>)=>void;onMove:(i:number,to:number)=>void;onRemove:(i:number)=>void;
 busy:boolean;attempted:boolean;error:string;photoNote:string;dirty:boolean;onSave:()=>void;onBack:()=>void;inline?:boolean}){
 return <form role="dialog" aria-label="Edit product" className={(inline?'':'max-h-[92vh] overflow-auto ')+'bg-white max-w-2xl w-full rounded-xl p-5 space-y-3 text-slate-800'} onSubmit={e=>{e.preventDefault();onSave();}}>
  <div className="flex items-start justify-between gap-3"><div><h3 className="text-xl font-bold">Edit product</h3><p className="text-xs text-slate-500 break-all">SKU {product.sku} · {product.id}</p></div><span className={(form.listingStatus==='draft'?'bg-amber-100 text-amber-800':'bg-emerald-100 text-emerald-800')+' text-xs px-2 py-1 rounded-full font-semibold'}>{form.listingStatus==='draft'?'Draft - store par nahi':'Active - store par live'}</span></div>
  <p className="text-sm bg-slate-50 p-3 rounded-lg">Saving writes to Firestore <code>products</code> and goes live on udecs.store immediately (Draft stays hidden). Supplier, order history and stock register stay untouched; every save is audited.</p>
  <label className="block text-sm">Product name<input className={input} disabled={busy||attempted} value={form.name} maxLength={200} onChange={e=>set('name',e.target.value)}/></label>
  <div className="grid sm:grid-cols-3 gap-3">
   <label className="block text-sm">Selling price (Rs)<input className={input} disabled={busy||attempted} inputMode="decimal" value={form.price} onChange={e=>set('price',e.target.value)}/></label>
   <label className="block text-sm">MRP (Rs, optional)<input className={input} disabled={busy||attempted} inputMode="decimal" value={form.mrp} placeholder="0" onChange={e=>set('mrp',e.target.value)}/></label>
   <label className="block text-sm">Wholesale price (Rs)<input className={input} disabled={busy||attempted} inputMode="decimal" value={form.wholesalePrice} onChange={e=>set('wholesalePrice',e.target.value)}/></label>
   <label className="block text-sm">Stock (pieces)<input className={input} disabled={busy||attempted} inputMode="numeric" value={form.stock} onChange={e=>set('stock',e.target.value)}/></label>
   <label className="block text-sm">Category<select className={input} disabled={busy||attempted} value={form.category} onChange={e=>set('category',e.target.value)}>{LISTING_CATEGORIES.map(c=><option key={c} value={c}>{EDIT_LABELS[c]}</option>)}</select></label>
   <label className="block text-sm">GST rate<select className={input} disabled={busy||attempted} value={form.gstRate} onChange={e=>set('gstRate',e.target.value)}>{[5,12,18,28].map(v=><option key={v} value={v}>{v}% extra</option>)}</select></label>
   <label className="block text-sm sm:col-span-2">HSN from invoice<input className={input} disabled={busy||attempted} inputMode="numeric" value={form.hsn} onChange={e=>set('hsn',e.target.value)}/></label>
   <label className="block text-sm">Store status<select className={input} disabled={busy||attempted} value={form.listingStatus} onChange={e=>set('listingStatus',e.target.value as any)}><option value="active">Active (live on store)</option><option value="draft">Draft (hidden from store)</option></select></label>
  </div>
  <label className="block text-sm">Description<textarea className={input} rows={3} maxLength={4000} disabled={busy||attempted} value={form.description} onChange={e=>set('description',e.target.value)}/></label>
  <div className="space-y-2"><p className="text-sm font-semibold">Photos ({photos.length}/{MAX_PHOTOS}) · first is the cover</p>
   <div className="flex flex-wrap gap-2">{photos.map((src,i)=><div key={i} className="border rounded-lg p-1 w-28"><img src={src} alt={'Photo '+(i+1)} className="w-full h-20 object-contain"/><div className="flex justify-between text-xs mt-1"><button type="button" disabled={busy||attempted||i===0} onClick={()=>onMove(i,i-1)} className="px-1 disabled:opacity-30" aria-label="Move photo up">↑</button><span>{i===0?'cover':i+1}</span><button type="button" disabled={busy||attempted||i===photos.length-1} onClick={()=>onMove(i,i+1)} className="px-1 disabled:opacity-30" aria-label="Move photo down">↓</button><button type="button" disabled={busy||attempted} onClick={()=>onRemove(i)} className="px-1 text-red-700" aria-label="Remove photo">✕</button></div></div>)}</div>
   <input className={input} type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={busy||attempted||photos.length>=MAX_PHOTOS} onChange={onAddPhotos}/>
   {photoNote&&<p className="text-xs text-slate-600">{photoNote}</p>}
  </div>
  {error&&<p role="alert" className="text-red-700 text-sm break-words">{error}</p>}
  <div className="flex flex-wrap gap-2 pt-1"><button disabled={busy||attempted||!dirty} className="bg-[#183758] text-white px-4 py-3 rounded-lg disabled:opacity-50">{busy?'Saving...':'Save to store'}</button><button type="button" disabled={busy} onClick={onBack} className="border px-4 py-3 rounded-lg">← Back</button>{!dirty&&<span className="text-xs text-slate-500 self-center">No changes yet.</span>}</div>
 </form>;
}
export function ProductEditDialog({product,onClose,onSaved}:{product:Product;onClose:()=>void;onSaved:()=>void}){
 const opened=editInputFor(product);
 const [form,setForm]=useState<ProductEditInput>(opened),[busy,setBusy]=useState(false),[attempted,setAttempted]=useState(false),[error,setError]=useState(''),[photoNote,setPhotoNote]=useState('');
 const set=(k:keyof ProductEditInput,v:any)=>setForm(f=>({...f,[k]:v}));
 const dirty=!sameEditInput(form,opened);
 const back=()=>{if(busy)return;if(!attempted&&dirty&&!confirm('Return to product list? Unsaved edits will not be saved.'))return;if(attempted&&!confirm('An edit may have saved. Refresh the live list before another edit. Close?'))return;onClose();};
 useLocalBack(true,'Back to product list',back);
 const photos=form.photos||[];
 const move=(i:number,to:number)=>{if(to<0||to>=photos.length)return;const next=[...photos];const [p]=next.splice(i,1);next.splice(to,0,p);set('photos',next);};
 const removePhoto=(i:number)=>set('photos',photos.filter((_,n)=>n!==i));
 async function addPhotos(e:React.ChangeEvent<HTMLInputElement>){const files=Array.from(e.target.files||[]);e.target.value='';if(!files.length)return;if(photos.length+files.length>MAX_PHOTOS){setPhotoNote('Keep up to'+MAX_PHOTOS+' photos.');return;}setPhotoNote('Preparing photos...');try{const prepared=await preparePhotos(files);set('photos',[...photos,...prepared]);setPhotoNote('Photo added. First photo is the store cover.');}catch(err:any){setPhotoNote(err?.message||String(err));}}
 return <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
  <ProductEditForm product={product} form={form} set={set} photos={photos} onAddPhotos={addPhotos} onMove={move} onRemove={removePhoto} busy={busy} attempted={attempted} error={error} photoNote={photoNote} dirty={dirty}
   onSave={()=>{setBusy(true);setAttempted(true);setError('');void editOwnerListing(product,form).then(onSaved).catch(e=>setError(String(e?.message||e))).finally(()=>setBusy(false));}} onBack={back}/>
 </div>;
}
