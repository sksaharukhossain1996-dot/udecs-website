import React,{useEffect,useState}from'react';
import{User,MapPin,Plus,Trash2,Pencil,Check,LogOut}from'lucide-react';
import{customerAuth,customerSignIn,watchCustomerIdentity}from'../customer-stage/customerIdentity';
import{VerifyMobile}from'./VerifyMobile';
import{PhoneField,phoneValid}from'./PhoneField';
import{signOut,signInWithEmailAndPassword,updatePassword}from'firebase/auth';
import{KeyRound,Lock,ShieldCheck}from'lucide-react';
import{pinSession,readSession,clearSession}from'./auth';
export type SavedAddress={id:string;label:'Home'|'Work'|'Other';name:string;phone:string;address:string;landmark:string;city:string;state:string;pincode:string;isDefault:boolean};
export type AppProfile={name:string;phone:string;gender:''|'male'|'female';dob?:string;addresses:SavedAddress[]};
const KEY='udecs_app_profile';
const empty:AppProfile={name:'',phone:'',gender:'',dob:'',addresses:[]};
export function readProfile():AppProfile{try{const v=JSON.parse(localStorage.getItem(KEY)||'null');return v&&Array.isArray(v.addresses)?{...empty,...v}:empty}catch{return empty}}
function writeProfile(p:AppProfile){try{localStorage.setItem(KEY,JSON.stringify(p))}catch{}}
const blank=():SavedAddress=>({id:'a'+Date.now(),label:'Home',name:'',phone:'',address:'',landmark:'',city:'',state:'',pincode:'',isDefault:false});
const STATES=['Andhra Pradesh','Assam','Bihar','Chhattisgarh','Delhi','Goa','Gujarat','Haryana','Himachal Pradesh','Jharkhand','Karnataka','Kerala','Madhya Pradesh','Maharashtra','Odisha','Punjab','Rajasthan','Tamil Nadu','Telangana','Uttar Pradesh','Uttarakhand','West Bengal','Other'];
export function ProfileView(){
const[p,setP]=useState<AppProfile>(readProfile);const[user,setUser]=useState(customerAuth.currentUser);const[err,setErr]=useState('');const[edit,setEdit]=useState<SavedAddress|null>(null);const[saved,setSaved]=useState(false);const[aerr,setAerr]=useState('');
useEffect(()=>watchCustomerIdentity(u=>setUser(u as any)),[]);
useEffect(()=>{writeProfile(p)},[p]);
const flash=()=>{setSaved(true);setTimeout(()=>setSaved(false),1400)};
const saveAddress=()=>{if(!edit)return;const e=edit;if(!e.name.trim()||!phoneValid(e.phone)||!e.address.trim()||!e.city.trim()||!e.state||!/^\d{6}$/.test(e.pincode.trim())){setAerr('Fill name, a 10-digit phone, address, city, state and a 6-digit PIN.');return}setAerr('');setP(old=>{let list=old.addresses.some(a=>a.id===e.id)?old.addresses.map(a=>a.id===e.id?e:a):[...old.addresses,e];if(e.isDefault||list.length===1)list=list.map(a=>({...a,isDefault:a.id===e.id||(list.length===1)}));return{...old,addresses:list}});setEdit(null);flash()};
const del=(id:string)=>setP(old=>{let list=old.addresses.filter(a=>a.id!==id);if(list.length&&!list.some(a=>a.isDefault))list=list.map((a,i)=>({...a,isDefault:i===0}));return{...old,addresses:list}});
const mk=(id:string)=>setP(old=>({...old,addresses:old.addresses.map(a=>({...a,isDefault:a.id===id}))}));
const f=(k:keyof SavedAddress)=>(ev:React.ChangeEvent<HTMLInputElement|HTMLSelectElement>)=>setEdit(e=>e?{...e,[k]:ev.target.value}:e);
const[unlocked,setUnlocked]=useState(!pinSession());
const locked=!unlocked;
return <main className="app-main profile">
<section className="app-panel"><h3><User size={16}/> Your account</h3>
{user?<div className="prof-signed"><span><b>{user.displayName||'Signed in'}</b><small>{user.email||user.phoneNumber||'UDECS account'}</small></span><button className="app-btn outline" onClick={async()=>{clearSession();await signOut(customerAuth);location.href='/customer-app.html'}}><LogOut size={14}/> Sign out</button></div>:<><p>You are browsing as a guest. Create an account to place orders and keep your history.</p><button className="app-btn" onClick={()=>{clearSession();location.href='/customer-app.html'}}>Create account or log in</button>{err&&<p role="alert" className="prof-err">{err}</p>}</>}</section>
<Security user={user}/>
<section className="app-panel"><h3>Your details</h3>
<label className="prof-f">Full name<input value={p.name} onChange={e=>setP({...p,name:e.target.value})} autoComplete="name" placeholder="Your name"/></label>
<label className="prof-f">Mobile number<PhoneField value={p.phone} onChange={v=>setP({...p,phone:v})}/><small>Used only for delivery updates.</small></label><VerifyMobile phone={p.phone} onVerified={()=>setUser(customerAuth.currentUser)}/>
<label className="prof-f">Email<input value={user?.email||''} readOnly placeholder="Sign in to add your email"/></label>
<label className="prof-f">Date of birth (optional)<input type="date" value={p.dob||''} min="1900-01-01" max={new Date().toISOString().slice(0,10)} onChange={e=>setP({...p,dob:e.target.value})}/></label><fieldset className="prof-gender"><legend>Gender (optional)</legend>{([['male','Male'],['female','Female'],['','Prefer not to say']] as const).map(([v,l])=><button type="button" key={l} aria-pressed={p.gender===v} className={p.gender===v?'on':''} onClick={()=>setP({...p,gender:v})}>{l}</button>)}</fieldset>
<p className="prof-note">This is saved on this device only. It is not uploaded or shared.</p></section>
<section className="app-panel"><h3><MapPin size={16}/> Delivery addresses</h3>
{locked&&<div className="pin-lock"><b><Lock size={14}/> Locked in PIN mode</b><p>Your PIN is for shopping only. Enter your password to change the delivery address.</p><UnlockBox onUnlock={()=>setUnlocked(true)}/></div>}
{p.addresses.map(a=><div className="addr" key={a.id}><div><b>{a.label}</b>{a.isDefault&&<em>Default</em>}<p>{a.name}, {a.phone}<br/>{a.address}{a.landmark?`, ${a.landmark}`:''}<br/>{a.city}, {a.state} {a.pincode}</p></div><div className="addr-act">{!locked&&!a.isDefault&&<button onClick={()=>mk(a.id)}>Set default</button>}{!locked&&<button aria-label="Edit address" onClick={()=>setEdit(a)}><Pencil size={15}/></button>}{!locked&&<button aria-label="Delete address" onClick={()=>del(a.id)}><Trash2 size={15}/></button>}</div></div>)}
{!p.addresses.length&&!edit&&!locked&&<p>No saved address yet. Add one and it fills in at checkout.</p>}
{edit?<div className="addr-form"><div className="prof-gender">{(['Home','Work','Other'] as const).map(l=><button type="button" key={l} aria-pressed={edit.label===l} className={edit.label===l?'on':''} onClick={()=>setEdit({...edit,label:l})}>{l}</button>)}</div>
<label className="prof-f">Name<input value={edit.name} onChange={f('name')}/></label><label className="prof-f">Phone<PhoneField value={edit.phone} onChange={v=>setEdit({...edit,phone:v})}/></label><label className="prof-f">Address (house, street, area)<input value={edit.address} onChange={f('address')}/></label><label className="prof-f">Landmark (optional)<input value={edit.landmark} onChange={f('landmark')}/></label><div className="prof-row"><label className="prof-f">City<input value={edit.city} onChange={f('city')}/></label><label className="prof-f">PIN code<input value={edit.pincode} onChange={f('pincode')} inputMode="numeric" maxLength={6}/></label></div><label className="prof-f">State<select value={edit.state} onChange={f('state')}><option value="">Select state</option>{STATES.map(s=><option key={s}>{s}</option>)}</select></label>
<label className="prof-chk"><input type="checkbox" checked={edit.isDefault} onChange={e=>setEdit({...edit,isDefault:e.target.checked})}/> Make this my default address</label>{aerr&&<p role="alert" className="prof-err">{aerr}</p>}<div className="prof-row"><button className="app-btn" onClick={saveAddress}>Save address</button><button className="app-btn outline" onClick={()=>{setEdit(null);setAerr('')}}>Cancel</button></div></div>:<button className="app-btn outline" onClick={()=>setEdit({...blank(),name:p.name,phone:p.phone})}><Plus size={16}/> Add new address</button>}
{saved&&<p className="prof-ok"><Check size={14}/> Saved</p>}</section><section className="app-panel"><h3>Policies</h3><p className="prof-note">Same pages that apply at website checkout.</p><p className="prof-policy"><a href="/payment-policy.html">Payment policy</a> · <a href="/shipping-policy.html">Shipping policy</a> · <a href="/return-refund-policy.html">Return and refund policy</a> · <a href="/terms-and-conditions.html">Terms and conditions</a></p></section></main>}

function UnlockBox({onUnlock}:{onUnlock:()=>void}){
 const[pw,setPw]=useState('');const[err,setErr]=useState('');const[busy,setBusy]=useState(false);
 const go=async()=>{
  setErr('');const u=customerAuth.currentUser;
  if(!u?.email)return setErr('This account has no email. Log in with an OTP to change the address.');
  if(!pw)return setErr('Enter your password.');
  setBusy(true);
  try{await signInWithEmailAndPassword(customerAuth,u.email,pw);onUnlock()}
  catch{setErr('That password is not correct.')}finally{setBusy(false)}
 };
 return <div className="pin-unlock"><input type="password" placeholder="Your password" value={pw} onChange={e=>setPw(e.target.value)} aria-label="Password to unlock address editing"/><button className="app-btn" disabled={busy} onClick={go}>{busy?'Checking…':'Unlock'}</button>{err&&<p role="alert" className="prof-err">{err}</p>}</div>;
}

function Security({user}:{user:any}){
 const s=readSession();
 const[pin,setPin]=useState('');const[pin2,setPin2]=useState('');const[pw,setPw]=useState('');
 const[msg,setMsg]=useState('');const[err,setErr]=useState('');const[busy,setBusy]=useState(false);
 const savePin=async()=>{
  setErr('');setMsg('');
  if(pin.length!==4)return setErr('Enter 4 digits.');
  if(pin!==pin2)return setErr('The two PINs are not the same.');
  if(!user)return setErr('Sign in first.');
  setBusy(true);
  try{
   const idToken=await user.getIdToken();
   const r=await fetch('https://udecs-orders-api.sksaharukhossain1996.workers.dev/api/auth/pin/set',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+idToken},body:JSON.stringify({pin})});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(d?.error||'The PIN could not be saved.');
   setMsg('PIN saved. Use it next time to log in.');setPin('');setPin2('');
  }catch(e:any){setErr(e?.message||'The PIN could not be saved.')}finally{setBusy(false)}
 };
 const savePw=async()=>{
  setErr('');setMsg('');
  if(pw.length<8)return setErr('Use at least 8 characters.');
  if(!user)return setErr('Sign in first.');
  setBusy(true);
  try{await updatePassword(user,pw);setMsg('Password changed.');setPw('')}
  catch(e:any){setErr(e?.code==='auth/requires-recent-login'?'For safety, log in with an OTP and try again.':(e?.message||'The password could not be changed.'))}
  finally{setBusy(false)}
 };
 return <section className="app-panel"><h3><ShieldCheck size={16}/> Sign-in security</h3>
  <p className="prof-note">Signed in with {s?.method==='pin'?'your 4-digit PIN':s?.method==='password'?'your password':'a one-time code'}. The PIN is for shopping only; it cannot change your address or payment details.</p>
  <div className="sec-block"><b><KeyRound size={14}/> 4-digit PIN</b>
   <div className="prof-row"><label className="prof-f">New PIN<input inputMode="numeric" maxLength={4} value={pin} onChange={e=>setPin(e.target.value.replace(/[^0-9]/g,''))} placeholder="••••"/></label>
   <label className="prof-f">Repeat PIN<input inputMode="numeric" maxLength={4} value={pin2} onChange={e=>setPin2(e.target.value.replace(/[^0-9]/g,''))} placeholder="••••"/></label></div>
   <button className="app-btn outline" disabled={busy||pin.length!==4||pin!==pin2} onClick={savePin}>Save PIN</button>
  </div>
  <div className="sec-block"><b><Lock size={14}/> Password</b>
   <label className="prof-f">New password<input type="password" value={pw} onChange={e=>setPw(e.target.value)} placeholder="At least 8 characters"/></label>
   <button className="app-btn outline" disabled={busy||pw.length<8} onClick={savePw}>Save password</button>
  </div>
  {msg&&<p className="prof-ok"><Check size={14}/> {msg}</p>}{err&&<p role="alert" className="prof-err">{err}</p>}
 </section>;
}
