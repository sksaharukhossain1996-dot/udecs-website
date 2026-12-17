import {useLocalBack} from '../../navigation/ManagementBack';
import{SkuField,type SkuMode}from './SkuField';
import React,{useEffect,useState}from 'react';
import type{Product}from '../../types';
import {auth} from '../../firebase/config';
import {ORDER_SERVICE_ORIGIN} from '../../customer-stage/orderRuntime';

// Boss 6:02 PM: Edit Product ka save ab seedha Firestore par nahi jata - owner-only
// worker endpoint se hota hai (wahi rasta jo stock/price/customer writes ka hai).
// Raw FirebaseError kabhi screen par nahi: saaf English line + Retry.
const friendly=(msg:string)=>{
 const m=String(msg||'');
 if(/permission-denied|insufficient permissions|unauthorized|401|403/i.test(m))return 'Could not save - your session may have expired. Reload and sign in again.';
 if(/failed to fetch|network|timeout|abort/i.test(m))return 'Could not reach the server. Check your internet and try again.';
 return m||'Could not save. Try again.';
};

export function ProductEditDialog({product,onClose,onSaved,takenSkus}:{product:Product;onClose:()=>void;onSaved:()=>void;takenSkus?:string[]}){
 const[input,setInput]=useState({
  name:product.name,
  description:product.description||'',
  price:String(product.price),
  wholesalePrice:String(product.wholesalePrice),
  hsn:product.hsn,
  gstRate:String(product.gstRate),
  category:String((product as any).category||'kitchen'),
  brand:String((product as any).brand||''),
  barcode:String((product as any).barcode||''),
  imageUrl:String((product as any).imageUrl||''),
  sku:String(product.sku||''),
 });
 const[busy,setBusy]=useState(false),[attempted,setAttempted]=useState(false),[error,setError]=useState('');
 // Boss 6:08 PM: SKU change history - owner-only worker se padhta hai.
 const[skuHistory,setSkuHistory]=useState<Array<{at:string;from:string;to:string;by?:string}>|null>(null);
 const[skuMode,setSkuMode]=useState<SkuMode>('manual');
 useEffect(()=>{
  let live=true;
  void(async()=>{
   try{
    const t=await auth.currentUser?.getIdToken();
    if(!t)return;
    const r=await fetch(ORDER_SERVICE_ORIGIN+'/api/owner/product-history?productId='+encodeURIComponent(product.id),{headers:{Authorization:'Bearer '+t}});
    const d=await r.json().catch(()=>({}));
    if(live&&r.ok)setSkuHistory(Array.isArray(d?.skuHistory)?d.skuHistory:[]);
   }catch{}
  })();
  return()=>{live=false;};
 },[product.id]);

 const dirty=()=>input.name!==product.name||input.description!==(product.description||'')||input.price!==String(product.price)||input.wholesalePrice!==String(product.wholesalePrice)||input.hsn!==product.hsn||input.gstRate!==String(product.gstRate);
 const back=()=>{
  if(busy)return;
  if(!attempted&&dirty()&&!confirm('Return to product list? Unsaved edits will not be saved.'))return;
  onClose();
 };
 useLocalBack(true,'Back to product list',back);

 async function save(){
  setError('');
  const price=Number(input.price),wp=Number(input.wholesalePrice),gst=Number(input.gstRate);
  if(input.name.trim().length<2){setError('Enter the product name.');return;}
  if(!Number.isInteger(price)||price<1){setError('Enter a selling price of at least 1 rupee.');return;}
  if(!Number.isInteger(wp)||wp<0){setError('Enter a whole wholesale price of 0 or more.');return;}
  if(!/^[0-9]{4,8}$/.test(input.hsn.trim())){setError('HSN must be 4 to 8 digits.');return;}
  if(input.sku.trim().length<2){setError('Enter a SKU of at least 2 characters.');return;}
  setBusy(true);setAttempted(true);
  try{
   const token=await auth.currentUser?.getIdToken();
   if(!token)throw new Error('unauthorized');
   const r=await fetch(ORDER_SERVICE_ORIGIN+'/api/owner/product-patch',{
    method:'POST',
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
    body:JSON.stringify({productId:product.id,name:input.name.trim(),description:input.description,price,wholesalePrice:wp,hsn:input.hsn.trim(),gstRate:gst,sku:input.sku.trim(),category:input.category,brand:input.brand.trim(),barcode:input.barcode.trim(),imageUrl:input.imageUrl.trim()}),
   });
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error((d&&d.error)||('Save failed ('+r.status+')'));
   onSaved();
  }catch(e:any){
   setError(friendly(e?.message||String(e)));
  }finally{setBusy(false);}
 }

 const field=(label:string,key:'name'|'sku'|'description'|'price'|'wholesalePrice'|'hsn'|'brand'|'barcode'|'imageUrl')=>(
  <label className="block" key={key}>
   {label}
   <input
    className="block border p-2 w-full"
    disabled={busy}
    value={input[key]}
    onChange={e=>{setError('');setAttempted(false);setInput({...input,[key]:e.target.value});}}
   />
  </label>
 );

 return <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
  <form
   role="dialog"
   aria-label="Edit product metadata"
   className="bg-white max-w-xl w-full rounded-xl p-5 space-y-3 max-h-[90vh] overflow-auto"
   onSubmit={e=>{e.preventDefault();void save();}}
  >
   <h3 className="text-xl font-bold">Edit product</h3>
   <p>SKU: {product.sku}. Available stock: {product.stock}. Stock, SKU, supplier, photos, order history and minimum order remain unchanged. Stock changes use Stock Update.</p>
   {field('Product name','name')}
   <SkuField
    value={input.sku}
    mode={skuMode}
    onMode={setSkuMode}
    onChange={(v)=>{setError('');setAttempted(false);setInput({...input,sku:v});}}
    taken={(takenSkus||[]).filter((x)=>x!==product.sku)}
    category={(input as any).category}
    disabled={busy}
    inputClass="block border p-2 w-full rounded-lg"
   />
   <p className="text-xs text-[#475569]">Old orders keep their original SKU. The previous SKU stays saved on this product as an alias.</p>
   {(() => {
    const prev = Array.isArray((product as any).previousSkus) ? (product as any).previousSkus.filter((x: any) => typeof x === 'string') : [];
    if (!prev.length) return null;
    return <p className="text-xs text-[#475569]"><strong>Previous SKUs:</strong> {prev.join(', ')}</p>;
   })()}
   {skuHistory&&skuHistory.length>0&&(
    <div className="text-xs text-[#475569]">
     <strong>SKU change history</strong>
     <ul className="list-disc pl-5">
      {skuHistory.slice(0,10).map((h,i)=>(
       <li key={i}>{h.at?new Date(h.at).toLocaleString('en-IN'):'Earlier'}: {h.from} → {h.to}{h.by?' (by '+h.by+')':''}</li>
      ))}
     </ul>
    </div>
   )}
   {field('Description','description')}
   {field('Retail price (Rs, existing tax basis unchanged)','price')}
   {field('Wholesale price (Rs, existing tax basis unchanged)','wholesalePrice')}
   {field('HSN from invoice','hsn')}
   <label className="block">Category
    <select className="block border p-2 w-full" disabled={busy} value={input.category} onChange={e=>{setError('');setAttempted(false);setInput({...input,category:e.target.value});}}>
     <option value="kitchen">Kitchen</option>
     <option value="sports">Sports</option>
     <option value="wholesale">Wholesale</option>
     <option value="industrial">Industrial</option>
    </select>
   </label>
   {field('Brand','brand')}
   {field('Barcode / EAN','barcode')}
   {field('Main image link','imageUrl')}
   <label className="block">GST rate from invoice
    <select
     className="block border p-2 w-full"
     disabled={busy}
     value={input.gstRate}
     onChange={e=>{setError('');setAttempted(false);setInput({...input,gstRate:e.target.value});}}
    >
     {[5,12,18,28].map(v=><option key={v} value={v}>{v}%</option>)}
    </select>
   </label>
   {error&&<div role="alert" className="p-3 rounded bg-red-50 text-red-800 text-sm space-y-2">
    <p>{error}</p>
    <button type="button" className="btn btn-secondary border border-red-300 rounded px-3 py-1 text-xs font-semibold" onClick={()=>{setError('');setAttempted(false);}}>Retry</button>
   </div>}
   <p>Saving publishes these metadata changes to udecs.store. If the product changed since opening, save stops.</p>
   <div className="flex gap-2">
    <button disabled={busy} className="border p-2 rounded">{busy?'Saving...':'Save reviewed edit'}</button>
    <button type="button" disabled={busy} className="btn btn-secondary border p-2 rounded" onClick={back}>← Back</button>
   </div>
  </form>
 </div>;
}
