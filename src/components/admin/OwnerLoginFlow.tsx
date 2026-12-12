import React,{useCallback,useEffect,useState}from'react';
import {signInWithEmailAndPassword,signInWithCustomToken,signOut}from'firebase/auth';
import {auth}from'../../firebase/config';
import {ADMIN_EMAILS}from'../../firebase/firestoreService';
import {ORDER_SERVICE_ORIGIN}from'../../customer-stage/orderRuntime';

// Boss 3:20 PM: email code (OTP) band. Management login ab do step ka hai -
// 1) User ID + password, 2) 4-digit PIN. Password Firebase ke hashed store me
// rehta hai (hamare code me plaintext kahin nahi), PIN server par hash hota hai.
// 5 galat password ya PIN par 15 minute ka server-side lock, aur har attempt
// (time, IP, device) server par record hota hai.
const PIN_EMAIL_KEY='udecs.admin.pinEmail';
const readPinEmail=()=>{try{return String(localStorage.getItem(PIN_EMAIL_KEY)||'').toLowerCase();}catch{return '';}};
const markPinEmail=(e:string)=>{try{if(e)localStorage.setItem(PIN_EMAIL_KEY,String(e).toLowerCase());}catch{}};
const clearPinEmail=()=>{try{localStorage.removeItem(PIN_EMAIL_KEY);}catch{}};
type Step='login'|'pin'|'unlock';
// Boss 3:26 PM: login screen ka design 4 din pehle (8 Dec) jaisa - wahi
// DesktopOwnerLogin card jo Android/Windows Management app use karta tha:
// brand watermark, logo, "UDECS Management", role select, owner ID, app password,
// ek dark "Sign in to Management" button. Flow naya hi hai (2 step, OTP nahi).
const card='desktop-glass rounded-2xl p-6 sm:p-8 w-full max-w-md space-y-5 text-[#17385b]';
const input='biz-input mt-1';
const primary='biz-btn w-full';
const ghost='w-full text-xs underline text-[#17385b] bg-transparent';
const lockText=(until:number)=>'Bahut zyada galat koshish. '+Math.max(1,Math.ceil((until-Date.now())/60000))+' minute baad try karein.';
export function OwnerLoginFlow({user,onPass,onClose,onGoogle,googleBusy,googleError,initialStep,seed}:{user:{uid:string;email:string|null}|null;onPass:()=>void;onClose:()=>void;onGoogle:()=>void;googleBusy:boolean;googleError:string;initialStep?:Step;seed?:{email?:string;password?:string;code?:string;pin?:string}}){
 const[step,setStep]=useState<Step>(initialStep||'login');
 const[busy,setBusy]=useState(false),[err,setErr]=useState(''),[note,setNote]=useState('');
 const[email,setEmail]=useState(seed?.email||ADMIN_EMAILS[1]||ADMIN_EMAILS[0]||''),[pw,setPw]=useState(seed?.password||'');
 const[pin,setPin]=useState(seed?.pin||''),[pin2,setPin2]=useState(seed?.pin||'');
 const[lockedUntil,setLockedUntil]=useState(0);
 const accountEmail=(user?.email||email||'').toLowerCase();
 const locked=lockedUntil>Date.now();
 const call=useCallback(async(path:string,body:unknown,token?:string)=>{
  const r=await fetch(ORDER_SERVICE_ORIGIN+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(d?.error||('Request failed ('+r.status+')'));
  return d as any;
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
 useEffect(()=>{
  if(!user){
   const saved=readPinEmail();
   if(saved){setEmail(saved);setStep('unlock');void checkLock(saved);return;}
   setStep('login');return;
  }
  markPinEmail(user.email||email);
  (async()=>{
   let hasPin=false;
   try{
    const token=await auth.currentUser?.getIdToken();
    const d=await call('/api/auth/pin/status',{},token);
    hasPin=!!d?.hasPin;
   }catch{}
   // Password ke baad hamesha PIN - 4 digit set hai to unlock, warna set karna hai.
   setStep(hasPin?'unlock':'pin');
  })();
 },[user?.uid]);
 async function passwordLogin(e:React.FormEvent){
  e.preventDefault();setErr('');setNote('');setBusy(true);
  const n=email.trim().toLowerCase();
  try{
   if(!ADMIN_EMAILS.includes(n))throw Error('Use your authorized UDECS owner email.');
   if(await checkLock(n)){setErr(lockText(lockedUntil||Date.now()+900000));return;}
   const r=await signInWithEmailAndPassword(auth,n,pw);
   setPw('');
   if(!r.user.emailVerified||!ADMIN_EMAILS.includes((r.user.email||'').toLowerCase())){await signOut(auth);throw Error('Owner email verification required.');}
   await recordAttempt(n,'password',true);
  }catch(e:any){
   setPw('');
   const msg=e?.code==='auth/invalid-credential'?'User ID ya app password galat hai. Ye Gmail password nahi hai.':(e?.message||'Sign-in failed.');
   setErr(msg);
   if(e?.code==='auth/invalid-credential'||e?.code==='auth/wrong-password'||e?.code==='auth/user-not-found')await recordAttempt(n,'password',false);
  }
  finally{setBusy(false);}
 }
 async function savePin(){
  setErr('');
  if(pin.length!==4)return setErr('4 digit PIN daalein.');
  if(pin!==pin2)return setErr('Dono PIN same nahi hain.');
  setBusy(true);
  try{const token=await auth.currentUser?.getIdToken();await call('/api/auth/pin/set',{pin},token);markPinEmail(accountEmail);setPin('');setPin2('');onPass();}
  catch(e:any){setErr(e?.message||'PIN save nahi hua.');}
  finally{setBusy(false);}
 }
 async function pinUnlock(e:React.FormEvent){
  e.preventDefault();setErr('');setBusy(true);
  try{
   if(await checkLock(accountEmail)){setErr(lockText(lockedUntil||Date.now()+900000));return;}
   const d=await call('/api/auth/pin/login',{email:accountEmail,pin});
   if(!d?.token)throw Error('PIN login did not return a session.');
   await signInWithCustomToken(auth,d.token);
   markPinEmail(accountEmail);
   await recordAttempt(accountEmail,'pin',true);
   onPass();
  }catch(e:any){
   setPin('');
   const m=String(e?.message||'PIN did not match.');
   setErr(m);
   if(/did not match|wrong|Try again/i.test(m))await recordAttempt(accountEmail,'pin',false);
   if(/No PIN is set|switched off/i.test(m)){clearPinEmail();setStep('login');}
  }
  finally{setBusy(false);}
 }
 const digits=(v:string,n:number)=>v.replace(/\D/g,'').slice(0,n);
 const submitPin=(e:React.FormEvent)=>{e.preventDefault();void savePin();};
 const stepLine=step==='login'?'Step 1 of 2':step==='pin'?'Step 2 of 2 · set your PIN':'Step 2 of 2 · PIN';
 return <div className="desktop-login fixed inset-0 z-50 flex items-center justify-center p-5 overflow-y-auto">
  <form className={card} onSubmit={step==='login'?passwordLogin:step==='pin'?submitPin:pinUnlock}>
   <div className="flex items-center justify-between gap-3">
    <button type="button" onClick={onClose} className="text-xs underline text-[#17385b] bg-transparent" aria-label="Back to storefront">Back to storefront</button>
    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#33587A]">{stepLine}</span>
   </div>
   <div className="text-center">
    <img src="./UDECS_Logo_Premium_Transparent.png" alt="Original UDECS logo" className="desktop-login-logo"/>
    <h1 className="text-2xl font-bold">UDECS Management</h1>
    <p className="text-sm mt-2">Laptop Management · owner sign-in</p>
   </div>
   {step==='login'&&<p className="text-sm">Your app password is separate from Gmail. Cloud records stay in Firebase. Internet is required.</p>}
   {err&&<p role="alert" className="p-3 rounded bg-red-50 text-red-800 text-sm break-words">{err}</p>}
   {note&&!err&&<p role="status" className="p-3 rounded bg-emerald-50 text-emerald-800 text-sm break-words">{note}</p>}
   {step==='login'&&<>
    <label className="block text-sm">Login role
     <select className={input} value={email} disabled={busy} onChange={e=>{setEmail(e.target.value);setPw('');setErr('');}}>
      <option value={ADMIN_EMAILS[1]}>Admin</option>
      <option value={ADMIN_EMAILS[0]}>Founder/HR</option>
     </select></label>
    <label className="block text-sm">Owner login ID
     <input className={input} type="email" autoComplete="username" required value={email} readOnly placeholder="Your owner email"/></label>
    <label className="block text-sm">App password
     <input className={input} type="password" autoComplete="current-password" required value={pw} disabled={busy} onChange={e=>setPw(e.target.value)}/></label>
    <button type="submit" className={primary} disabled={busy||!pw||locked}>{busy?'Signing in...':'Sign in to Management'}</button>
    <button type="button" className={ghost} disabled={googleBusy} onClick={onGoogle}>{googleBusy?'Connecting to Google...':'Sign in with Google'}</button>
    {googleError&&<p className="text-xs text-red-700 break-words">{googleError}</p>}
   </>}
   {step==='pin'&&<>
    <p className="text-sm">Set a 4-digit PIN for the next sign-in. The PIN is stored as a hash; 5 wrong tries lock sign-in for 15 minutes.</p>
    <label className="block text-sm">4-digit PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <label className="block text-sm">Repeat PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" value={pin2} disabled={busy} onChange={e=>setPin2(digits(e.target.value,4))} placeholder="----"/></label>
    <button type="submit" className={primary} disabled={busy||pin.length!==4||pin2.length!==4}>{busy?'Saving...':'Save PIN and open dashboard'}</button>
   </>}
   {step==='unlock'&&<>
    <p className="text-sm">Namaste <b className="break-all">{accountEmail}</b>. Enter your PIN to open the dashboard.</p>
    <label className="block text-sm">4-digit PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" autoFocus value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <button type="submit" className={primary} disabled={busy||pin.length!==4||locked}>{busy?'Checking...':'Unlock dashboard'}</button>
    <button type="button" className={ghost} disabled={busy} onClick={async()=>{clearPinEmail();await signOut(auth);setPin('');setStep('login');}}>Use another account</button>
   </>}
  </form>
 </div>;
}
