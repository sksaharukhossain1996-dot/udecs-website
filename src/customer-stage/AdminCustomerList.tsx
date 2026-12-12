import React,{useCallback,useEffect,useMemo,useState} from 'react';
import './customer-stage.css';
import {auth,db} from '../firebase/config';
import {collection,getDocsFromServer,query,orderBy,limit} from 'firebase/firestore';
import {onAuthStateChanged} from 'firebase/auth';
import {ADMIN_EMAILS} from '../firebase/firestoreService';
import {parseAddresses,legacyAddress} from './customerAddresses';
import {readCartJson,readWishlistJson} from './customerShopping';
import {ORDER_SERVICE_ORIGIN} from './orderRuntime';

// Boss 5:48 PM: Customers tab card grid hata kar Recent Orders jaisa table -
// columns, status badge, har row par Edit/Delete, upar Add + search + filter,
// row click par poora detail. Writes owner-only worker endpoints se hote hain.
const isOwner=()=>{const u=auth.currentUser;return !!u?.emailVerified&&ADMIN_EMAILS.includes((u.email||'').toLowerCase());};
const toDate=(v:any):Date|null=>{try{if(!v)return null;if(typeof v?.toDate==='function')return v.toDate();if(typeof v==='number')return new Date(v);if(typeof v==='string'){const d=new Date(v);return isNaN(d.getTime())?null:d;}return null;}catch{return null;}};
const day=(v:any)=>{const d=toDate(v);return d?d.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}):'';};
const money=(n:any)=>{const v=Number(n||0);return '\u20b9'+v.toLocaleString('en-IN',{maximumFractionDigits:2});};
const digits=(v:any)=>String(v||'').replace(/[^0-9]/g,'').slice(-10);
const csvCell=(v:any)=>'"'+String(v??'').replace(/"/g,'""').replace(/[\r\n]+/g,' ')+'"';
const isTestRow=(r:any)=>/test|preview|checkout test|dummy/i.test([r?.name,r?.email,r?.phone].join(' '));
const extrasText=(r:any)=>{
 const parts:string[]=[];
 if(r?.dob)parts.push('DOB '+String(r.dob));
 if(r?.altPhone)parts.push('Alt '+String(r.altPhone));
 if(r?.landmark)parts.push('Landmark '+String(r.landmark));
 if(r?.gstin)parts.push('GSTIN '+String(r.gstin));
 if(r?.commLanguage)parts.push('Lang '+String(r.commLanguage));
 if(r?.payPref)parts.push('Pay '+String(r.payPref));
 return parts.length?parts.join(' \u00b7 '):'-';
};
const badge=(text:string,tone:'paid'|'pending'|'none')=>{
 const map={paid:{bg:'#DCFCE7',fg:'#166534'},pending:{bg:'#FEF3C7',fg:'#92400E'},none:{bg:'#E5E7EB',fg:'#374151'}};
 const c=map[tone];
 return <span style={{background:c.bg,color:c.fg,padding:'2px 8px',borderRadius:'4px',fontSize:'11px',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.02em'}}>{text}</span>;
};

type Edit = {id?:string;name:string;phone:string;email:string;gstin:string;address:string;type:string};

export function AdminCustomerList({enabled=false}:{enabled?:boolean}){
 const [rows,setRows]=useState<any[]>([]);
 const [orders,setOrders]=useState<any[]>([]);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [loadedAt,setLoadedAt]=useState('');
 const [search,setSearch]=useState('');
 const [kindFilter,setKindFilter]=useState('all');
 const [sortBy,setSortBy]=useState<'spend'|'orders'|'latest'>('latest');
 const [showTest,setShowTest]=useState(false);
 const [openId,setOpenId]=useState('');
 const [edit,setEdit]=useState<Edit|null>(null);
 const [delRow,setDelRow]=useState<any|null>(null);
 const [saveBusy,setSaveBusy]=useState(false);
 const [msg,setMsg]=useState('');

 const load=useCallback(async()=>{
  setError('');
  if(!isOwner()){setError('An authorized admin account is required.');setRows([]);setOrders([]);return;}
  const ownerUid=auth.currentUser?.uid;
  setBusy(true);
  try{
   const [cust,ord]=await Promise.all([
    getDocsFromServer(query(collection(db,'customers'),orderBy('updatedAt','desc'),limit(300))),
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
  const map=new Map<string,{count:number;spent:number;last:any;lastStatus:string;paid:number;pending:number}>();
  for(const o of orders){
   const keys=[String(o.customerId||''),digits(o.customerPhone)].filter(Boolean);
   for(const k of keys){
    const cur=map.get(k)||{count:0,spent:0,last:null,lastStatus:'',paid:0,pending:0};
    const created=toDate(o.createdAt);
    cur.count+=1;
    if(String(o.paymentStatus||'').toLowerCase()==='paid'){cur.spent+=Number(o.totalAmount||0);cur.paid+=1;}else{cur.pending+=1;}
    if(!cur.last||(created&&created>cur.last)){cur.last=created||cur.last;cur.lastStatus=String(o.orderStatus||'');}
    map.set(k,cur);
   }
  }
  return map;
 },[orders]);

 const statFor=(r:any)=>{const keys=[String(r.id||''),digits(r.phone)];return keys.map(k=>byCustomer.get(k)).find(Boolean);};

 const view=useMemo(()=>{
  const q=search.trim().toLowerCase();
  let list=rows.filter(r=>!r.deleted);
  if(!showTest)list=list.filter(r=>!isTestRow(r));
  if(kindFilter==='b2b')list=list.filter(r=>String(r.type||'').toLowerCase()==='b2b'||String(r.gstin||'').trim()!=='');
  if(kindFilter==='gst')list=list.filter(r=>String(r.gstin||'').trim()!=='');
  if(kindFilter==='pending')list=list.filter(r=>{const st=statFor(r);return !!st&&st.pending>0;});
  if(q)list=list.filter(r=>[r.name,r.phone,r.email,r.gstin,r.address].some(v=>String(v||'').toLowerCase().includes(q)));
  const sorted=[...list];
  sorted.sort((a,b)=>{
   if(sortBy==='spend')return (statFor(b)?.spent||0)-(statFor(a)?.spent||0);
   if(sortBy==='orders')return (statFor(b)?.count||0)-(statFor(a)?.count||0);
   const da=toDate(a.updatedAt)?.getTime()||0, dbb=toDate(b.updatedAt)?.getTime()||0;
   return dbb-da;
  });
  return sorted;
 },[rows,search,kindFilter,sortBy,showTest,byCustomer]);

 const exportCsv=()=>{
  const head=['Name','Phone','Email','GSTIN','Address','Orders','Paid value','Last order','Last status','Updated','Account id'];
  const lines=[head.map(csvCell).join(',')];
  for(const r of view){
   const st=statFor(r);
   lines.push([r.name,r.phone,r.email,r.gstin||'',String(r.address||'').replace(/\n/g,' | '),st?.count||0,st?Number(st.spent||0):0,day(st?.last),st?.lastStatus||'',day(r.updatedAt),r.id].map(csvCell).join(','));
  }
  const blob=new Blob([lines.join('\n')],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;a.download='udecs-customers-'+new Date().toISOString().slice(0,10)+'.csv';
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
 };

 async function ownerPost(path:string,body:any){
  const token=await auth.currentUser?.getIdToken();
  if(!token)throw new Error('Sign in again to save.');
  const r=await fetch(ORDER_SERVICE_ORIGIN+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error((d&&d.error)||('Save failed ('+r.status+')'));
  return d as any;
 }

 async function saveCustomer(){
  if(!edit)return;
  if(edit.name.trim().length<2){setMsg('Enter the customer name.');return;}
  if(digits(edit.phone).length!==10){setMsg('Enter a 10-digit mobile number.');return;}
  setSaveBusy(true);setMsg('');
  try{
   const d=await ownerPost('/api/owner/customer-save',{...edit,id:edit.id||''});
   setMsg('Saved: '+(d&&d.name?d.name:edit.name)+' (confirmed on server).');
   setEdit(null);
   await load();
  }catch(e:any){setMsg(String(e?.message||e));}
  finally{setSaveBusy(false);}
 }

 async function deleteCustomer(){
  if(!delRow)return;
  setSaveBusy(true);setMsg('');
  try{
   await ownerPost('/api/owner/customer-delete',{id:delRow.id});
   setMsg('Deleted '+String(delRow.name||'customer')+' from the list (past orders stay).');
   setDelRow(null);
   await load();
  }catch(e:any){setMsg(String(e?.message||e));}
  finally{setSaveBusy(false);}
 }

 if(!enabled)return <section className="customer-stage"><h2>Customers</h2><p>Not activated. No live customer data loaded.</p></section>;

 const th:React.CSSProperties={textAlign:'left',padding:'10px 12px',fontSize:'11px',fontWeight:700,textTransform:'uppercase',letterSpacing:'0.04em',color:'#33413a',background:'#EEF0E7',borderBottom:'1px solid #CBCFB9'};
 const td:React.CSSProperties={padding:'10px 12px',fontSize:'13px',color:'#0F1913',borderBottom:'1px solid #E5E7EB',verticalAlign:'middle'};
 const btn:React.CSSProperties={border:'1px solid #CBCFB9',background:'#fff',borderRadius:'6px',padding:'6px 10px',fontSize:'12px',fontWeight:600,minHeight:'32px',cursor:'pointer'};

 return <section className="customer-stage">
  <h2 style={{margin:'0 0 4px'}}>Customers</h2>
  <p style={{margin:'0 0 12px',fontSize:'13px',color:'#475569'}}>Every customer in one line with orders, spend and status. Edit or delete from the row; click a row for full details.</p>

  <div style={{display:'flex',gap:'8px',flexWrap:'wrap',alignItems:'center',margin:'0 0 12px'}}>
   <input aria-label="Search customers" placeholder="Search name, phone, email, GSTIN" value={search} onChange={e=>setSearch(e.target.value)} style={{minWidth:'16rem',padding:'8px',border:'1px solid #CBCFB9',borderRadius:'6px'}}/>
   <select aria-label="Filter customers" value={kindFilter} onChange={e=>setKindFilter(e.target.value)} style={{padding:'8px',border:'1px solid #CBCFB9',borderRadius:'6px'}}>
    <option value="all">All customers</option>
    <option value="b2b">B2B / GST</option>
    <option value="gst">GST registered</option>
    <option value="pending">Pending payment</option>
   </select>
   <select aria-label="Sort customers" value={sortBy} onChange={e=>setSortBy(e.target.value as any)} style={{padding:'8px',border:'1px solid #CBCFB9',borderRadius:'6px'}}>
    <option value="latest">Latest first</option>
    <option value="spend">Highest spend</option>
    <option value="orders">Most orders</option>
   </select>
   <label style={{display:'flex',alignItems:'center',gap:'6px',fontSize:'12px'}}><input type="checkbox" checked={showTest} onChange={e=>setShowTest(e.target.checked)}/>Show test records</label>
   <button style={btn} onClick={()=>void load()} disabled={busy}>{busy?'Loading...':'Refresh'}</button>
   <button style={btn} onClick={exportCsv} disabled={!view.length}>Export CSV ({view.length})</button>
   <button style={{...btn,background:'#17385b',color:'#fff',borderColor:'#17385b'}} onClick={()=>{setMsg('');setEdit({name:'',phone:'',email:'',gstin:'',address:'',type:'retail'});}}>Add Customer</button>
  </div>

  {msg&&<p role="status" style={{padding:'8px 12px',borderRadius:'6px',background:'#F1F5F9',fontSize:'13px',margin:'0 0 10px'}}>{msg}</p>}
  {error&&<p role="alert" style={{padding:'8px 12px',borderRadius:'6px',background:'#FEF2F2',color:'#991B1B',fontSize:'13px'}}>{error}</p>}
  {!busy&&!error&&<p style={{fontSize:'12px',color:'#475569',margin:'0 0 10px'}}>{view.length} shown · {rows.length} saved · {orders.length} recent orders checked {loadedAt?('· loaded '+loadedAt):''}</p>}

  <div style={{overflowX:'auto',background:'#fff',border:'1px solid #CBCFB9',borderRadius:'8px'}}>
   <table style={{width:'100%',borderCollapse:'collapse',minWidth:'720px'}}>
    <thead>
     <tr>
      <th style={th}>Customer</th>
      <th style={th}>Orders</th>
      <th style={th}>Total spend</th>
      <th style={th}>Last order</th>
      <th style={th}>Status</th>
      <th style={{...th,textAlign:'right'}}>Actions</th>
     </tr>
    </thead>
    <tbody>
     {view.length===0&&<tr><td style={td} colSpan={6}>{busy?'Loading customers...':'No customer matches this search or filter.'}</td></tr>}
     {view.map(r=>{
      const st=statFor(r);
      const open=openId===r.id;
      const tone:'paid'|'pending'|'none'=st?(st.pending>0?'pending':'paid'):'none';
      const toneText=st?(st.pending>0?'Payment pending':'Paid'):'No orders';
      return <React.Fragment key={r.id}>
       <tr onClick={()=>setOpenId(open?'':r.id)} style={{cursor:'pointer',background:open?'#FBFAF5':'#fff'}}>
        <td style={td}>
         <div style={{display:'flex',alignItems:'center',gap:'6px'}}>
          <strong>{String(r.name||'(no name)')}</strong>
          {isTestRow(r)&&<span style={{background:'#E5E7EB',color:'#374151',padding:'1px 6px',borderRadius:'4px',fontSize:'10px',fontWeight:700}}>TEST</span>}
         </div>
         <div style={{fontSize:'11px',color:'#64748B'}}>{String(r.phone||'-')}{r.email?' · '+String(r.email):''}</div>
        </td>
        <td style={td}>{st?st.count:0}</td>
        <td style={td}>{money(st?st.spent:0)}</td>
        <td style={td}>{st&&st.last?day(st.last):'-'}</td>
        <td style={td}>{badge(toneText,tone)}</td>
        <td style={{...td,textAlign:'right'}} onClick={e=>e.stopPropagation()}>
         <div style={{display:'inline-flex',gap:'6px'}}>
          <button style={btn} onClick={()=>{setMsg('');setEdit({id:r.id,name:String(r.name||''),phone:String(r.phone||''),email:String(r.email||''),gstin:String(r.gstin||''),address:String(r.address||''),type:String(r.type||'retail')});}}>Edit</button>
          <button style={{...btn,borderColor:'#FCA5A5',color:'#B91C1C'}} onClick={()=>setDelRow(r)}>Delete</button>
         </div>
        </td>
       </tr>
       {open&&<tr><td colSpan={6} style={{...td,background:'#FBFAF5'}}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:'10px'}}>
         <div><div style={{fontSize:'11px',fontWeight:700,color:'#33413a'}}>ADDRESSES</div><div style={{fontSize:'12px'}}>{(()=>{const addrs=parseAddresses(String(r.address||''));return addrs.length?addrs.map(a=>`${a.label}: ${a.street}, ${a.city}, ${a.state} - ${a.pincode}`).join(' | '):(legacyAddress(String(r.address||''))||'-');})()}</div></div>
         <div><div style={{fontSize:'11px',fontWeight:700,color:'#33413a'}}>PROFILE</div><div style={{fontSize:'12px'}}>{extrasText(r)}</div></div>
         <div><div style={{fontSize:'11px',fontWeight:700,color:'#33413a'}}>ORDERS</div><div style={{fontSize:'12px'}}>{st?`${st.count} order(s) · ${money(st.spent)} paid · ${st.pending} pending`:'No orders yet'}</div></div>
         <div><div style={{fontSize:'11px',fontWeight:700,color:'#33413a'}}>SOURCE / UPDATED</div><div style={{fontSize:'12px'}}>{String(r.source||'-')} · {day(r.updatedAt)||'-'}</div></div>
         <div><div style={{fontSize:'11px',fontWeight:700,color:'#33413a'}}>ACCOUNT</div><div style={{fontSize:'11px',wordBreak:'break-all'}}>{r.id}</div></div>
        </div>
       </td></tr>}
      </React.Fragment>;
     })}
    </tbody>
   </table>
  </div>

  {edit&&<div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.5)',zIndex:100,display:'flex',alignItems:'center',justifyContent:'center',padding:'16px'}}>
   <div role="dialog" aria-modal="true" aria-label="Customer form" style={{background:'#fff',borderRadius:'12px',padding:'20px',maxWidth:'460px',width:'100%',maxHeight:'90vh',overflowY:'auto'}}>
    <h3 style={{margin:'0 0 12px',fontSize:'18px'}}>{edit.id?'Edit customer':'Add customer'}</h3>
    <label style={{display:'block',fontSize:'13px',marginBottom:'8px'}}>Name
     <input value={edit.name} onChange={e=>setEdit({...edit,name:e.target.value})} style={{display:'block',width:'100%',padding:'8px',border:'1px solid #CBCFB9',borderRadius:'6px',marginTop:'4px'}}/>
    </label>
    <label style={{display:'block',fontSize:'13px',marginBottom:'8px'}}>Phone (10 digits)
     <input value={edit.phone} inputMode="numeric" onChange={e=>setEdit({...edit,phone:e.target.value.replace(/[^0-9]/g,'').slice(0,10)})} style={{display:'block',width:'100%',padding:'8px',border:'1px solid #CBCFB9',borderRadius:'6px',marginTop:'4px'}}/>
    </label>
    <label style={{display:'block',fontSize:'13px',marginBottom:'8px'}}>Email
     <input value={edit.email} onChange={e=>setEdit({...edit,email:e.target.value})} style={{display:'block',width:'100%',padding:'8px',border:'1px solid #CBCFB9',borderRadius:'6px',marginTop:'4px'}}/>
    </label>
    <label style={{display:'block',fontSize:'13px',marginBottom:'8px'}}>GSTIN (optional)
     <input value={edit.gstin} onChange={e=>setEdit({...edit,gstin:e.target.value.toUpperCase()})} style={{display:'block',width:'100%',padding:'8px',border:'1px solid #CBCFB9',borderRadius:'6px',marginTop:'4px'}}/>
    </label>
    <label style={{display:'block',fontSize:'13px',marginBottom:'8px'}}>Type
     <select value={edit.type} onChange={e=>setEdit({...edit,type:e.target.value})} style={{display:'block',width:'100%',padding:'8px',border:'1px solid #CBCFB9',borderRadius:'6px',marginTop:'4px'}}>
      <option value="retail">Retail</option>
      <option value="b2b">B2B</option>
     </select>
    </label>
    <label style={{display:'block',fontSize:'13px',marginBottom:'12px'}}>Address
     <textarea value={edit.address} onChange={e=>setEdit({...edit,address:e.target.value})} rows={3} style={{display:'block',width:'100%',padding:'8px',border:'1px solid #CBCFB9',borderRadius:'6px',marginTop:'4px'}}/>
    </label>
    <div style={{display:'flex',gap:'8px',justifyContent:'flex-end'}}>
     <button style={btn} onClick={()=>setEdit(null)} disabled={saveBusy}>Cancel</button>
     <button style={{...btn,background:'#17385b',color:'#fff',borderColor:'#17385b'}} onClick={()=>void saveCustomer()} disabled={saveBusy}>{saveBusy?'Saving...':'Save'}</button>
    </div>
   </div>
  </div>}

  {delRow&&<div style={{position:'fixed',inset:0,background:'rgba(0,0,0,0.5)',zIndex:100,display:'flex',alignItems:'center',justifyContent:'center',padding:'16px'}}>
   <div role="dialog" aria-modal="true" aria-label="Confirm delete" style={{background:'#fff',borderRadius:'12px',padding:'20px',maxWidth:'420px',width:'100%'}}>
    <h3 style={{margin:'0 0 10px',fontSize:'18px'}}>Delete "{String(delRow.name||'customer')}"?</h3>
    <p style={{fontSize:'13px',margin:'0 0 14px'}}>This removes the customer from this list. Their past orders and payments stay recorded.</p>
    <div style={{display:'flex',gap:'8px',justifyContent:'flex-end'}}>
     <button style={btn} onClick={()=>setDelRow(null)} disabled={saveBusy}>Cancel</button>
     <button style={{...btn,background:'#B91C1C',color:'#fff',borderColor:'#B91C1C'}} onClick={()=>void deleteCustomer()} disabled={saveBusy}>{saveBusy?'Deleting...':'Delete'}</button>
    </div>
   </div>
  </div>}
 </section>;
}
