import React,{useCallback,useEffect,useState}from'react';
import {signInWithEmailAndPassword,signInWithCustomToken,signOut}from'firebase/auth';
import {auth}from'../../firebase/config';
import {ADMIN_EMAILS}from'../../firebase/firestoreService';
import {ORDER_SERVICE_ORIGIN}from'../../customer-stage/orderRuntime';

// Boss 5:00 PM (final): User ID (email) + password -> agar PIN set nahi hai to
// "SET YOUR PIN" (do baar 4 digit) -> Save -> dashboard. Uske baad har login:
// password ke baad PIN screen. PIN bhool jayein to saaf dikhne wala
// "PIN bhool gaye? Reset karein" button (server se PIN clear + sign out),
// phir password se login -> naya PIN. Koi OTP/email code nahi.
// Boss 4:57 PM: User ID me poora email bhi chalta hai (chhote "founder"/"hr" bhi).
const PIN_USER_KEY='udecs.admin.pinUser';
const readPinUser=()=>{try{return String(localStorage.getItem(PIN_USER_KEY)||'').toLowerCase();}catch{return '';}};
const markPinUser=(id:string)=>{try{if(id)localStorage.setItem(PIN_USER_KEY,String(id).toLowerCase());}catch{}};
const clearPinUser=()=>{try{localStorage.removeItem(PIN_USER_KEY);}catch{}};
// Session 7 din: password se sign in hone par session stamp. 7 din baad password
// dobara maanga jayega (PIN har baar phir bhi lagta hai).
const SESSION_KEY='udecs.admin.sessionAt';
const SESSION_MS=7*24*60*60*1000;
const readSessionAt=()=>{try{return Number(localStorage.getItem(SESSION_KEY)||0)||0;}catch{return 0;}};
const markSession=()=>{try{localStorage.setItem(SESSION_KEY,String(Date.now()));}catch{}};
const clearSession=()=>{try{localStorage.removeItem(SESSION_KEY);}catch{}};
type Step='login'|'pin'|'unlock';
// Boss 4:02 PM: Founder = ecommerceunickdigital, HR = sksaharukhossain1996.
const USER_IDS:{[id:string]:{label:string;email:string}}={
 founder:{label:'Founder',email:ADMIN_EMAILS[1]},
 hr:{label:'HR',email:ADMIN_EMAILS[0]},
};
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
const ghost='w-full text-xs underline text-[#17385b] bg-transparent';
const lockText=(until:number)=>'Bahut zyada galat koshish. '+Math.max(1,Math.ceil((until-Date.now())/60000))+' minute baad try karein.';
export function OwnerLoginFlow({user,onPass,onClose}:{user:{uid:string;email:string|null}|null;onPass:()=>void;onClose:()=>void;onGoogle?:()=>void;googleBusy?:boolean;googleError?:string}){
 const[step,setStep]=useState<Step>('login');
 const[busy,setBusy]=useState(false),[err,setErr]=useState(''),[note,setNote]=useState('');
 const[userId,setUserId]=useState(()=>{const saved=readPinUser();return USER_IDS[saved]?USER_IDS[saved].email:(saved||USER_IDS.founder.email);});
 const[pw,setPw]=useState(''),[showPw,setShowPw]=useState(false);
 const[pin,setPin]=useState(''),[pin2,setPin2]=useState('');
 const[lockedUntil,setLockedUntil]=useState(0);
 const locked=lockedUntil>Date.now();
 const accountEmail=(user?.email||resolveUser(userId)?.email||'').toLowerCase();
 const call=useCallback(async(path:string,body:unknown,token?:string)=>{
  // 8 second timeout: slow worker kabhi bhi form ko "Signing in..." par atka hua nahi chhodta.
  const ctl=new AbortController(),to=window.setTimeout(()=>ctl.abort(),8000);
  try{
   const r=await fetch(ORDER_SERVICE_ORIGIN+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),signal:ctl.signal});
   const d=await r.json().catch(()=>({}));
   if(!r.ok)throw Error(d?.error||('Request failed ('+r.status+')'));
   return d as any;
  }finally{window.clearTimeout(to);}
 },[]);
 // Server-side attempt log + 15 minute lock (per account).
 const recordAttempt=useCallback(async(target:string,kind:'password'|'pin',ok:boolean)=>{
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
 // PIN set hai ya nahi - server se.
 const hasPinOnServer=useCallback(async()=>{
  try{const token=await auth.currentUser?.getIdToken();const d=await call('/api/auth/pin/status',{},token);return !!d?.hasPin;}
  catch{return false;}
 },[call]);
 useEffect(()=>{
  if(!user){setStep('login');return;}
  const started=readSessionAt();
  if(started&&Date.now()-started>SESSION_MS){
   void (async()=>{clearPinUser();clearSession();setPw('');setPin('');setNote('7 din ka session poora ho gaya. User ID aur password se dobara sign in karein.');try{await signOut(auth);}catch{}})();
   return;
  }
  markPinUser(resolveUser(userId)?.id||userId);
  void (async()=>{
   const has=await hasPinOnServer();
   setStep(has?'unlock':'pin');
  })();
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
   const has=await hasPinOnServer();
   setStep(has?'unlock':'pin');
  }catch(e:any){
   setPw('');
   const msg=e?.code==='auth/invalid-credential'?'User ID ya password galat hai.':(e?.message||'Sign-in failed.');
   setErr(msg);
   if(who&&(e?.code==='auth/invalid-credential'||e?.code==='auth/wrong-password'||e?.code==='auth/user-not-found'))await recordAttempt(who.email,'password',false);
  }
  finally{setBusy(false);}
 }
 async function savePin(){
  setErr('');setNote('');
  if(pin.length!==4)return setErr('4 digit PIN daalein.');
  if(pin!==pin2)return setErr('Dono PIN same nahi hain.');
  setBusy(true);
  try{const token=await auth.currentUser?.getIdToken();await call('/api/auth/pin/set',{pin},token);markPinUser(resolveUser(userId)?.id||userId);setPin('');setPin2('');onPass();}
  catch(e:any){setErr(e?.message||'PIN save nahi hua.');}
  finally{setBusy(false);}
 }
 async function pinUnlock(e:React.FormEvent){
  e.preventDefault();setErr('');setNote('');setBusy(true);
  try{
   if(await checkLock(accountEmail)){setErr(lockText(lockedUntil||Date.now()+900000));return;}
   const d=await call('/api/auth/pin/login',{email:accountEmail,pin});
   if(!d?.token)throw Error('PIN login did not return a session.');
   await signInWithCustomToken(auth,d.token);
   markPinUser(resolveUser(userId)?.id||userId);
   if(!readSessionAt())markSession();
   await recordAttempt(accountEmail,'pin',true);
   onPass();
  }catch(e:any){
   setPin('');
   const m=String(e?.message||'PIN match nahi hua.');
   setErr(m);
   if(/did not match|wrong|Try again/i.test(m))await recordAttempt(accountEmail,'pin',false);
   if(/No PIN is set|switched off|PIN set nahi/i.test(m))setStep('pin');
  }
  finally{setBusy(false);}
 }
 // "PIN bhool gaye? Reset karein": server se PIN clear + sign out -> password -> naya PIN.
 async function forgotPin(){
  setErr('');setNote('');setBusy(true);
  try{
   const token=await auth.currentUser?.getIdToken();
   if(token){try{await call('/api/auth/admin/pin-reset',{},token);}catch{}}
   setNote('PIN reset ho gaya. Ab email aur password se sign in karein, phir naya 4-digit PIN set karein.');
  }finally{
   clearPinUser();setPin('');setPin2('');
   try{await signOut(auth);}catch{}
   setStep('login');
   setBusy(false);
  }
 }
 const digits=(v:string,n:number)=>v.replace(/\D/g,'').slice(0,n);
 const submitPin=(e:React.FormEvent)=>{e.preventDefault();void savePin();};
 const stepLine=step==='login'?'Sign in':step==='pin'?'Step 2 of 2 · set your PIN':'Step 2 of 2 · PIN';
 return <div className="desktop-login fixed inset-0 z-50 flex items-center justify-center p-5 overflow-y-auto">
  <form className={card} onSubmit={step==='login'?passwordLogin:step==='pin'?submitPin:pinUnlock}>
   <div className="flex items-center justify-between gap-3">
    <button type="button" onClick={onClose} className="text-xs underline text-[#17385b] bg-transparent" aria-label="Back to storefront">Back to storefront</button>
    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#33587A]">{stepLine}</span>
   </div>
   <div className="text-center select-none">
    <img src="./UDECS_Logo_Premium_Transparent.png" alt="Original UDECS logo" className="desktop-login-logo"/>
    <h1 className="text-2xl font-bold">UDECS Management</h1>
    <p className="text-sm mt-2">Laptop Management · owner sign-in</p>
   </div>
   {step==='login'&&<p className="text-sm">Aapka password Gmail se alag hai. Cloud records Firebase me rehte hain. Internet zaroori hai.</p>}
   {err&&<p role="alert" className="p-3 rounded bg-red-50 text-red-800 text-sm break-words">{err}</p>}
   {note&&!err&&<p role="status" className="p-3 rounded bg-emerald-50 text-emerald-800 text-sm break-words">{note}</p>}
   {step==='login'&&<>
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
   </>}
   {step==='pin'&&<>
    <p className="text-sm">Agli baar ke liye apna 4-digit PIN set karein. PIN hash hokar save hota hai; 5 galat par 15 minute lock.</p>
    <label className="block text-sm">4-digit PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <label className="block text-sm">Confirm PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" value={pin2} disabled={busy} onChange={e=>setPin2(digits(e.target.value,4))} placeholder="----"/></label>
    <button type="submit" className={primary} disabled={busy||pin.length!==4||pin2.length!==4}>{busy?'Saving...':'Save PIN and open dashboard'}</button>
   </>}
   {step==='unlock'&&<>
    <p className="text-sm">Namaste <b className="break-all">{resolveUser(userId)?.label||userId}</b>. PIN daal kar dashboard kholein.</p>
    <label className="block text-sm">4-digit PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" autoFocus value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <button type="submit" className={primary} disabled={busy||pin.length!==4||locked}>{busy?'Checking...':'Unlock dashboard'}</button>
    <button type="button" onClick={()=>void forgotPin()} disabled={busy} className="w-full text-sm font-semibold underline text-[#17385b] bg-transparent py-1">PIN bhool gaye? Reset karein</button>
    <button type="button" className={ghost} disabled={busy} onClick={async()=>{clearPinUser();setPin('');setPw('');setStep('login');try{await signOut(auth);}catch{}}}>Doosre User ID se sign in</button>
   </>}
  </form>
 </div>;
}
