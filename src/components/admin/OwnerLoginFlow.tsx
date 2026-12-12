import React,{useCallback,useEffect,useState}from'react';
import {signInWithEmailAndPassword,signOut}from'firebase/auth';
import {auth}from'../../firebase/config';
import {ADMIN_EMAILS}from'../../firebase/firestoreService';
import {ORDER_SERVICE_ORIGIN}from'../../customer-stage/orderRuntime';

// Boss 4:55 PM (naya instruction): Management login sirf User ID + password.
// Koi PIN screen nahi, koi step 2 nahi, koi long-press nahi. Sign in = dashboard.
// Session 7 din yaad rehta hai (baar baar password nahi); sign out sidebar me hai.
// 5 galat password = 15 minute ka server-side lock (pehle se hai).
const PIN_USER_KEY='udecs.admin.pinUser';
const readPinUser=()=>{try{return String(localStorage.getItem(PIN_USER_KEY)||'').toLowerCase();}catch{return '';}};
const markPinUser=(id:string)=>{try{if(id)localStorage.setItem(PIN_USER_KEY,String(id).toLowerCase());}catch{}};
const clearPinUser=()=>{try{localStorage.removeItem(PIN_USER_KEY);}catch{}};
// Session 7 din: password se sign in hone par session stamp. 7 din baad password
// dobara maanga jayega.
const SESSION_KEY='udecs.admin.sessionAt';
const SESSION_MS=7*24*60*60*1000;
const readSessionAt=()=>{try{return Number(localStorage.getItem(SESSION_KEY)||0)||0;}catch{return 0;}};
const markSession=()=>{try{localStorage.setItem(SESSION_KEY,String(Date.now()));}catch{}};
const clearSession=()=>{try{localStorage.removeItem(SESSION_KEY);}catch{}};
type Step='login';
// Boss 4:02 PM: Founder = ecommerceunickdigital, HR = sksaharukhossain1996.
const USER_IDS:{[id:string]:{label:string;email:string}}={
 founder:{label:'Founder',email:ADMIN_EMAILS[1]},
 hr:{label:'HR',email:ADMIN_EMAILS[0]},
};
// Boss 4:57 PM: User ID me poora email bhi chalta hai (chhote "founder"/"hr" bhi).
// Email hi asli pehchan hai, isliye role dropdown galat ho to bhi email se sahi account khulta hai.
const cleanId=(v:string)=>String(v||'').trim().toLowerCase();
const resolveUser=(v:string)=>{
 const k=cleanId(v);
 if(!k)return null;
 if(USER_IDS[k])return{id:k,label:USER_IDS[k].label,email:USER_IDS[k].email};
 if(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(k)){
  const hit=Object.values(USER_IDS).find(u=>u.email.toLowerCase()===k);
  if(hit)return{id:hit.email,label:hit.label,email:hit.email};
 }
 return null;
};
const roleOf=(v:string)=>cleanId(v)===USER_IDS.hr.email.toLowerCase()||cleanId(v)==='hr'?'hr':'founder';
const card='desktop-glass rounded-2xl p-6 sm:p-8 w-full max-w-md space-y-5 text-[#17385b]';
const input='biz-input mt-1';
const primary='biz-btn w-full';
const lockText=(until:number)=>'Bahut zyada galat koshish. '+Math.max(1,Math.ceil((until-Date.now())/60000))+' minute baad try karein.';
export function OwnerLoginFlow({user,onPass,onClose}:{user:{uid:string;email:string|null}|null;onPass:()=>void;onClose:()=>void;onGoogle?:()=>void;googleBusy?:boolean;googleError?:string}){
 const[busy,setBusy]=useState(false),[err,setErr]=useState(''),[note,setNote]=useState('');
 const[userId,setUserId]=useState(()=>{const saved=readPinUser();return USER_IDS[saved]?USER_IDS[saved].email:(saved||USER_IDS.founder.email);}),[pw,setPw]=useState(''),[showPw,setShowPw]=useState(false);
 const[lockedUntil,setLockedUntil]=useState(0);
 const locked=lockedUntil>Date.now();
 const call=useCallback(async(path:string,body:unknown)=>{
  // 8 second timeout: slow worker kabhi bhi form ko "Signing in..." par atka hua nahi chhodta.
  const ctl=new AbortController(),to=window.setTimeout(()=>ctl.abort(),8000);
  try{
   const r=await fetch(ORDER_SERVICE_ORIGIN+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:ctl.signal});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(d?.error||('Request failed ('+r.status+')'));
   return d as any;
  }finally{window.clearTimeout(to);}
 },[]);
 // Server-side attempt log + 15 minute lock (per account).
 const recordAttempt=useCallback(async(target:string,kind:'password',ok:boolean)=>{
  try{
   const d=await call('/api/auth/admin/attempt',{email:target,kind,ok,device:navigator.userAgent.slice(0,180)});
   if(d?.locked&&d?.lockedUntil)setLockedUntil(Number(d.lockedUntil));
   return d as any;
  }catch{return null;}
 },[call]);
 const checkLock=useCallback(async(target:string)=>{
  try{const d=await call('/api/auth/admin/attempt-status',{email:target});if(d?.locked&&d?.lockedUntil)setLockedUntil(Number(d.lockedUntil));return !!d?.locked;}
  catch{return false;}
 },[call]);
 useEffect(()=>{
  if(!user)return;
  const started=readSessionAt();
  if(started&&Date.now()-started>SESSION_MS){
   // 7 din poore: password dobara maango (PIN jaisa koi extra step nahi).
   void (async()=>{clearPinUser();clearSession();setPw('');setNote('7 din ka session poora ho gaya. User ID aur password se dobara sign in karein.');try{await signOut(auth);}catch{}})();
   return;
  }
  markPinUser(userId);
  onPass();
 },[user?.uid]);
 async function passwordLogin(e:React.FormEvent){
  e.preventDefault();setErr('');setNote('');setBusy(true);
  const who=resolveUser(userId);
  try{
   if(!who)throw Error('User ID ya email galat hai. ecommerceunickdigital@gmail.com (Founder) ya sksaharukhossain1996@gmail.com (HR) daalein.');
   const target=who.email;
   if(await checkLock(target)){setErr(lockText(lockedUntil||Date.now()+900000));return;}
   const r=await signInWithEmailAndPassword(auth,target,pw);
   setPw('');
   if(!r.user.emailVerified){await signOut(auth);throw Error('Owner email verification required.');}
   markPinUser(who.id);
   markSession();
   await recordAttempt(target,'password',true);
   onPass();
  }catch(e:any){
   setPw('');
   const msg=e?.code==='auth/invalid-credential'?'User ID ya password galat hai.':(e?.message||'Sign-in failed.');
   setErr(msg);
   if(who&&(e?.code==='auth/invalid-credential'||e?.code==='auth/wrong-password'||e?.code==='auth/user-not-found'))await recordAttempt(who.email,'password',false);
  }
  finally{setBusy(false);}
 }
 return <div className="desktop-login fixed inset-0 z-50 flex items-center justify-center p-5 overflow-y-auto">
  <form className={card} onSubmit={passwordLogin}>
   <div className="flex items-center justify-between gap-3">
    <button type="button" onClick={onClose} className="text-xs underline text-[#17385b] bg-transparent" aria-label="Back to storefront">Back to storefront</button>
    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#33587A]">Sign in</span>
   </div>
   <div className="text-center select-none">
    <img src="./UDECS_Logo_Premium_Transparent.png" alt="Original UDECS logo" className="desktop-login-logo"/>
    <h1 className="text-2xl font-bold">UDECS Management</h1>
    <p className="text-sm mt-2">Laptop Management · owner sign-in</p>
   </div>
   <p className="text-sm">Aapka password Gmail se alag hai. Cloud records Firebase me rehte hain. Internet zaroori hai.</p>
   {err&&<p role="alert" className="p-3 rounded bg-red-50 text-red-800 text-sm break-words">{err}</p>}
   {note&&!err&&<p role="status" className="p-3 rounded bg-emerald-50 text-emerald-800 text-sm break-words">{note}</p>}
   <label className="block text-sm">Login role
    <select className={input} value={roleOf(userId)} disabled={busy} onChange={e=>{setUserId(USER_IDS[e.target.value].email);setPw('');setErr('');}}>
     <option value="founder">Founder</option>
     <option value="hr">HR</option>
    </select></label>
   <label className="block text-sm">User ID
    <input className={input} type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={userId} disabled={busy} onChange={e=>{setUserId(e.target.value.replace(/\s+/g,''));setErr('');}} placeholder="ecommerceunickdigital@gmail.com"/></label>
   <label className="block text-sm">Password
    <input className={input} type={showPw?'text':'password'} autoComplete="current-password" required value={pw} disabled={busy} onChange={e=>setPw(e.target.value)}/></label>
   <label className="flex items-center gap-2 text-xs text-[#33587A]"><input type="checkbox" checked={showPw} onChange={e=>setShowPw(e.target.checked)} disabled={busy}/>Password dikhao</label>
   <button type="submit" className={primary} disabled={busy||!pw||locked}>{busy?'Signing in...':'Sign in to Management'}</button>
  </form>
 </div>;
}
