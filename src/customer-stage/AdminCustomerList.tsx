import React,{useCallback,useEffect,useMemo,useState} from 'react';
import './customer-stage.css';
import {auth,db} from '../firebase/config';
import {collection,getDocsFromServer,query,orderBy,limit} from 'firebase/firestore';
import {onAuthStateChanged} from 'firebase/auth';
import {ADMIN_EMAILS} from '../firebase/firestoreService';
import {parseAddresses,legacyAddress} from './customerAddresses';
import {readCartJson,readWishlistJson} from './customerShopping';

// Read-only owner view of saved customer profiles plus their order history.
// Nothing here writes: registration data stays owned by the customer account.
const isOwner=()=>{const u=auth.currentUser;return !!u?.emailVerified&&ADMIN_EMAILS.includes((u.email||'').toLowerCase());};
const toDate=(v:any):Date|null=>{try{if(!v)return null;if(typeof v?.toDate==='function')return v.toDate();if(typeof v==='number')return new Date(v);if(typeof v==='string'){const d=new Date(v);return isNaN(d.getTime())?null:d;}return null;}catch{return null;}};
const day=(v:any)=>{const d=toDate(v);return d?d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}):'';};
const money=(n:any)=>{const v=Number(n||0);return '\u20b9'+v.toLocaleString('en-IN',{maximumFractionDigits:2});};
const digits=(v:any)=>String(v||'').replace(/[^0-9]/g,'').slice(-10);
const csvCell=(v:any)=>'"'+String(v??'').replace(/"/g,'""').replace(/[\r\n]+/g,' ')+'"';
const extrasText=(r:any)=>{
 const parts:string[]=[];
 if(r?.dob)parts.push('DOB '+String(r.dob));
 if(r?.altPhone)parts.push('Alt '+String(r.altPhone));
 if(r?.landmark)parts.push('Landmark '+String(r.landmark));
 if(r?.gstin)parts.push('GSTIN '+String(r.gstin));
 if(r?.commLanguage)parts.push('Lang '+String(r.commLanguage));
 if(r?.payPref)parts.push('Pay '+String(r.payPref));
 if(r?.notify&&typeof r.notify==='object'){const on=['whatsapp','sms','email'].filter(k=>r.notify[k]);parts.push('Notify '+(on.length?on.join('/'):'none'));}
 return parts.length?parts.join(' \u00b7 '):'-';
};

export function AdminCustomerList({enabled=false}:{enabled?:boolean}){
 const [rows,setRows]=useState<any[]>([]);
 const [orders,setOrders]=useState<any[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [loadedAt,setLoadedAt]=useState('');
 const [search,setSearch]=useState('');

 const load=useCallback(async()=>{
  setError('');
  if(!isOwner()){setError('An authorized admin account is required.');setRows([]);setOrders([]);return;}
  const ownerUid=auth.currentUser?.uid;
  setBusy(true);
  try{
   const [cust,ord]=await Promise.all([
    getDocsFromServer(query(collection(db,'customers'),orderBy('updatedAt','desc'),limit(200))),
    getDocsFromServer(query(collection(db,'orders'),orderBy('createdAt','desc'),limit(500))).catch(()=>null),
   ]);
   if(auth.currentUser?.uid!==ownerUid)throw Error('Account changed');
   setRows(cust.docs.map(d=>({id:d.id,...d.data()})));
   setOrders(ord?ord.docs.map(d=>({id:d.id,...d.data()})):[]);
   setLoadedAt(new Date().toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'}));
  }catch{
   setError('Customer list could not be loaded. No customer records are shown.');
   setRows([]);setOrders([]);
  }finally{setBusy(false);}
 },[]);

 useEffect(()=>{if(!enabled)return;void load();return onAuthStateChanged(auth,()=>{setRows([]);setOrders([]);setError('');setLoadedAt('');});},[enabled,load]);

 const byCustomer=useMemo(()=>{
  const map=new Map<string,{count:number;spent:number;last:any;lastStatus:string}>();
  for(const o of orders){
   const keys=[String(o.customerId||''),digits(o.customerPhone)].filter(Boolean);
   for(const k of keys){
    const cur=map.get(k)||{count:0,spent:0,last:null,lastStatus:''};
    const created=toDate(o.createdAt);
    cur.count+=1;
    if(String(o.paymentStatus||'').toLowerCase()==='paid')cur.spent+=Number(o.totalAmount||0);
    if(!cur.last||(created&&created>cur.last)){cur.last=created||cur.last;cur.lastStatus=String(o.orderStatus||'');}
    map.set(k,cur);
   }
  }
  return map;
 },[orders]);

 const view=useMemo(()=>{
  const q=search.trim().toLowerCase();
  if(!q)return rows;
  return rows.filter(r=>[r.name,r.phone,r.email,r.address,r.gender].some(v=>String(v||'').toLowerCase().includes(q)));
 },[rows,search]);

 const stats=useMemo(()=>{
  let withOrders=0,noAddress=0,noPhone=0;
  for(const r of rows){
   const k=[String(r.id||''),digits(r.phone)];
   if(k.some(x=>x&&byCustomer.has(x)))withOrders+=1;
   if(!String(r.address||'').trim())noAddress+=1;
   if(!String(r.phone||'').trim())noPhone+=1;
  }
  return {total:rows.length,withOrders,noAddress,noPhone,orders:orders.length};
 },[rows,orders,byCustomer]);

 const exportCsv=()=>{
  const head=['Name','Phone','Email','Gender','Addresses','Orders','Paid value','Last order','Last status','Source','Updated','Account id','DOB','Alt phone','Landmark','GSTIN','Language','Pay preference','Cart','Wishlist'];
  const lines=[head.map(csvCell).join(',')];
  for(const r of view){
   const k=[String(r.id||''),digits(r.phone)];
   const st=k.map(x=>byCustomer.get(x)).find(Boolean);
   const cartList=readCartJson(r.cartJson),wishList=readWishlistJson(r.wishlistJson);
   lines.push([r.name,r.phone,r.email,r.gender==='prefer_not_to_say'?'Prefer not to say':r.gender,String(r.address||'').replace(/\n/g,' | '),st?.count||0,st?Number(st.spent||0):0,day(st?.last),st?.lastStatus||'',r.source,day(r.updatedAt),r.id,r.dob||'',r.altPhone||'',r.landmark||'',r.gstin||'',r.commLanguage||'',r.payPref||'',cartList.map(i=>i.name+' x'+i.quantity).join(' | '),wishList.map(i=>i.name).join(' | ')].map(csvCell).join(','));
  }
  const blob=new Blob([lines.join('\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download='udecs-customers-'+new Date().toISOString().slice(0,10)+'.csv';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
 };

 if(!enabled)return <section className="customer-stage"><h2>Customer list</h2><p>Not activated. No live customer data loaded.</p></section>;

 return <section className="customer-stage">
  <h2>Customer list</h2>
  <p>Read-only view of saved customer profiles and their orders. Phone numbers are saved by the customer and are not verified unless the account signed in with a mobile OTP.</p>
  <div style={{display:'flex',gap:'0.5rem',flexWrap:'wrap',alignItems:'center',margin:'0.75rem 0'}}>
   <button onClick={()=>void load()} disabled={busy}>{busy?'Loading...':'Refresh'}</button>
   <button onClick={exportCsv} disabled={!view.length}>Export CSV ({view.length})</button>
   <input aria-label="Search customers" placeholder="Search name, phone, email, address" value={search} onChange={e=>setSearch(e.target.value)} style={{minWidth:'16rem',padding:'0.5rem',border:'1px solid #cbd5e1',borderRadius:'0.5rem'}}/>
   {loadedAt&&<small>Loaded {loadedAt}</small>}
  </div>
  {!busy&&!error&&<p style={{fontSize:'0.9rem'}}>
   {stats.total} registered customer{stats.total===1?'':'s'} · {stats.withOrders} with orders · {stats.orders} recent order{stats.orders===1?'':'s'} checked
   {stats.noAddress>0?` · ${stats.noAddress} without address`:''}{stats.noPhone>0?` · ${stats.noPhone} without phone`:''}
  </p>}
  {!busy&&!error&&<p style={{fontSize:'0.85rem',color:'#475569'}}>
   Registration saves: name, phone, email, gender, addresses (Home / Office / Work), date of birth, alternate phone, landmark, GST number, communication language, payment preference and notification choices. Cart and wishlist come from the customer's own saved record.
  </p>}
  {error&&<p role="alert">{error}</p>}
  <div className="customer-cards">
   {busy&&rows.length===0?<p>Loading customer profiles...</p>:null}
   {!busy&&view.length===0?<p>{rows.length===0?'No customer profiles saved yet.':'No customer matches that search.'}</p>:null}
   {view.map(r=>{
    const keys=[String(r.id||''),digits(r.phone)];
    const st=keys.map(k=>byCustomer.get(k)).find(Boolean);
    const addrs=parseAddresses(String(r.address||''));
    const legacy=legacyAddress(String(r.address||''));
    return <article key={r.id} className="customer-card">
     <strong>{String(r.name||'(no name)')}</strong>
     <dl>
      <dt>Phone</dt><dd>{String(r.phone||'-')}{r.phoneVerified?' (OTP verified)':''}</dd>
      <dt>Email</dt><dd>{String(r.email||'-')}</dd>
      <dt>Gender</dt><dd>{r.gender==='prefer_not_to_say'?'Prefer not to say':String(r.gender||'-')}</dd>
      <dt>Addresses</dt><dd>{addrs.length?addrs.map(a=>`${a.label}: ${a.street}, ${a.city}, ${a.state} - ${a.pincode}`).join(' | '):(legacy||'-')}</dd>
      <dt>Orders</dt><dd>{st?`${st.count} order${st.count===1?'':'s'} · ${money(st.spent)} paid${st.last?' · last '+day(st.last):''}${st.lastStatus?' ('+st.lastStatus+')':''}`:'No orders yet'}</dd>
      <dt>Profile extras</dt><dd>{extrasText(r)}</dd>
      <dt>Cart</dt><dd>{readCartJson(r.cartJson).length?readCartJson(r.cartJson).map(i=>i.name+' x'+i.quantity).join(', '):'Empty'}</dd>
      <dt>Wishlist</dt><dd>{readWishlistJson(r.wishlistJson).length?readWishlistJson(r.wishlistJson).map(i=>i.name).join(', '):'Empty'}</dd>
      <dt>Source</dt><dd>{String(r.source||'-')}</dd>
      <dt>Updated</dt><dd>{day(r.updatedAt)||'-'}</dd>
      <dt>Account</dt><dd style={{fontSize:'0.75rem',wordBreak:'break-all'}}>{r.id}</dd>
     </dl>
    </article>;
   })}
  </div>
 </section>;
}
