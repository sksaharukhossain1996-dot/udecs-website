import React,{useEffect,useState}from'react';
import{deleteUser}from'firebase/auth';
import{doc,deleteDoc,getDocs,collection}from'firebase/firestore';
import{customerAuth,customerDb,customerSignOut}from'./customerIdentity';
import{customerWrite}from'./customerApi';
import{saveCustomerContact,type CustomerContact}from'./customerService';
import{EXTRA_LIVE,LANGUAGES,PAY_OPTIONS,emptyExtra,type CustomerExtra}from'./customerExtra';
import{useWishlist,toggleWishlist,mergeCloudWishlist}from'./wishlist';
export function CustomerAccountExtras({c,uid,onSaved}:{c:CustomerContact|null;uid:string;onSaved:(c:CustomerContact)=>void}){
 const wish=useWishlist();
 const[ex,setEx]=useState<CustomerExtra>(c?.extra||emptyExtra());
 const[msg,setMsg]=useState(''),[busy,setBusy]=useState(false),[confirm,setConfirm]=useState(''),[open,setOpen]=useState(false);
 useEffect(()=>{if(c?.extra)setEx(c.extra)},[c]);
 useEffect(()=>{void mergeCloudWishlist()},[uid]);
 const savePrefs=async()=>{if(!c)return;setBusy(true);setMsg('');try{const s=await saveCustomerContact(c.name,c.phone,c.gender,c.address,ex);onSaved({...c,...s,extra:ex});setMsg('Saved.');}catch(e){setMsg(e instanceof Error?e.message:'Could not save. Try again.');}finally{setBusy(false)}};
 const download=()=>{if(!c)return;const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),profile:{name:c.name,phone:c.phone,email:c.email,gender:c.gender,address:c.address,...c.extra},wishlist:wish},null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='udecs-my-data.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);};
 const del=async()=>{const u=customerAuth.currentUser;if(!u||u.uid!==uid||confirm!=='DELETE')return;setBusy(true);setMsg('');
  try{try{await u.reload();await u.getIdToken(true);}catch{}
   const viaWorker=await customerWrite('/api/customer/account-delete',{});
   const workerDeletedAuth=!!(viaWorker&&(viaWorker as any).authDeleted);
   if(!viaWorker){try{const snap=await getDocs(collection(customerDb,'customers',uid,'wishlist'));await Promise.all(snap.docs.map(d=>deleteDoc(d.ref)));}catch{}
   await deleteDoc(doc(customerDb,'customers',uid));}
   if(workerDeletedAuth){try{localStorage.removeItem('udecs-wishlist-v1');localStorage.removeItem('udecs-avatar-'+uid);}catch{};await customerSignOut().catch(()=>{});setMsg('Your account is deleted. All your details and the sign-in itself are removed.');return;}
   try{localStorage.removeItem('udecs-wishlist-v1');localStorage.removeItem('udecs-avatar-'+uid);}catch{}
   try{await deleteUser(u);}catch(e:any){if(e?.code==='auth/requires-recent-login'){setMsg('Your saved details are deleted. To remove the sign-in itself, log in again and press delete once more.');setBusy(false);return;}throw e;}
   await customerSignOut().catch(()=>{});
  }catch(e){setMsg(e instanceof Error?e.message:'Could not delete. Nothing else was changed.');}finally{setBusy(false)}};
 const tog=(k:'whatsapp'|'sms'|'email')=>setEx(o=>({...o,notify:{...o.notify,[k]:!o.notify[k]}}));
 return <>
 <section className="udash-card" id="udash-wish" aria-labelledby="udash-wish-h"><h3 id="udash-wish-h">Wishlist</h3>
  {wish.length?<ul className="udash-wish">{wish.map(w=><li key={w.id}><span>{w.name||w.id}</span><button type="button" className="udash-link" onClick={()=>toggleWishlist(w.id,w.name)}>Remove</button></li>)}</ul>:<p className="udash-muted">Tap the heart on any product to keep it here.</p>}
  {!EXTRA_LIVE&&<p className="udash-muted">Kept on this device for now.</p>}</section>
 {EXTRA_LIVE&&<section className="udash-card" id="udash-prefs" aria-labelledby="udash-prefs-h"><h3 id="udash-prefs-h">Preferences</h3>
  <p className="udash-sub2">Preferred payment</p>
  <div className="udash-opts">{PAY_OPTIONS.map(o=><label key={o[0]} className="udash-radio"><input type="radio" name="dashPay" checked={ex.payPref===o[0]} onChange={()=>setEx(x=>({...x,payPref:o[0]}))}/>{o[1]}</label>)}</div>
  <p className="udash-muted">Saved cards: coming soon, kept securely by PayU. UDECS never stores card numbers.</p>
  <p className="udash-sub2">Order updates by</p>
  <div className="udash-opts">{(['whatsapp','sms','email'] as const).map(k=><label key={k} className="udash-radio"><input type="checkbox" checked={ex.notify[k]} onChange={()=>tog(k)}/>{k==='whatsapp'?'WhatsApp':k==='sms'?'SMS':'Email'}</label>)}</div>
  <p className="udash-sub2">Communication language</p>
  <select className="udash-select" value={ex.commLanguage} onChange={e=>setEx(x=>({...x,commLanguage:e.target.value}))}>{LANGUAGES.map(l=><option key={l[0]} value={l[0]}>{l[1]}</option>)}</select>
  <div className="udash-row"><button type="button" className="udash-btn" disabled={busy||!c||!EXTRA_LIVE} onClick={()=>void savePrefs()}>Save preferences</button>{msg&&<span role="status" className="udash-muted">{msg}</span>}</div>
  </section>}
 <section className="udash-card" id="udash-account" aria-labelledby="udash-acc-h"><h3 id="udash-acc-h">Your data and account</h3>
  <p className="udash-muted">{EXTRA_LIVE?'Download a copy of your saved details, or delete your account. Past orders are kept as business records (GST and legal), but your profile, addresses and wishlist are removed.':'Download a copy of your saved details as a file.'}</p>
  <div className="udash-row"><button type="button" className="udash-btn udash-ghost2" disabled={!c} onClick={download}>Download my data</button>{EXTRA_LIVE&&<button type="button" className="udash-btn udash-danger" onClick={()=>setOpen(o=>!o)}>Delete my account</button>}</div>
  {open&&<div className="udash-confirm"><label>Type DELETE to confirm<input value={confirm} onChange={e=>setConfirm(e.target.value)} autoComplete="off"/></label><button type="button" className="udash-btn udash-danger" disabled={busy||confirm!=='DELETE'||!EXTRA_LIVE} onClick={()=>void del()}>Delete everything now</button>{!EXTRA_LIVE&&<p className="udash-muted">Preview only: account deletion switches on when UDECS enables it.</p>}</div>}
  {msg&&<p role="status" className="udash-muted">{msg}</p>}</section>
 </>;
}
