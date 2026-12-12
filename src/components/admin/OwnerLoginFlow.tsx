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
const card='border border-[#A9CBE8] rounded-xl max-w-md w-full p-6 sm:p-8 shadow-2xl relative space-y-4 text-[#0B2742]';
const cardBg={background:'linear-gradient(180deg,#EAF4FE 0%,#D9EAFA 100%)'};
const input='w-full rounded-lg border border-[#A9CBE8] bg-white p-3 text-base text-[#0B2742]';
const primary='w-full text-white px-4 py-3 rounded-lg font-semibold disabled:opacity-50';
const primaryBg={background:'linear-gradient(180deg,#1E4E7E 0%,#123354 100%)'};
const ghost='w-full border border-[#A9CBE8] px-4 py-3 rounded-lg font-semibold bg-white text-[#123354]';
const lockText=(until:number)=>'Bahut zyada galat koshish. '+Math.max(1,Math.ceil((until-Date.now())/60000))+' minute baad try karein.';
export function OwnerLoginFlow({user,onPass,onClose,onGoogle,googleBusy,googleError,initialStep,seed}:{user:{uid:string;email:string|null}|null;onPass:()=>void;onClose:()=>void;onGoogle:()=>void;googleBusy:boolean;googleError:string;initialStep?:Step;seed?:{email?:string;password?:string;code?:string;pin?:string}}){
 const[step,setStep]=useState<Step>(initialStep||'login');
 const[busy,setBusy]=useState(false),[err,setErr]=useState(''),[note,setNote]=useState('');
 const[email,setEmail]=useState(seed?.email||ADMIN_EMAILS[0]||''),[pw,setPw]=useState(seed?.password||'');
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
 return <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1913]/70 backdrop-blur-sm">
  <div className={card} style={cardBg}>
   <button onClick={onClose} aria-label="Close login" className="absolute top-3 right-3 w-9 h-9 rounded-full border border-red-300 bg-red-50 text-red-700 font-bold">✕</button>
   <div className="text-center space-y-1">
    <img src="./UDECS_Logo_Premium_Transparent.png" alt="UDECS" className="h-14 mx-auto"/>
    <h2 className="text-xl font-bold">UDECS Management</h2>
    <p className="text-xs text-[#33587A]">{step==='login'?'Step 1 of 2 · sign in':step==='pin'?'Step 2 of 2 · set your PIN':'Step 2 of 2 · PIN'}</p>
   </div>
   {err&&<p role="alert" className="p-3 rounded bg-red-50 text-red-800 text-sm break-words">{err}</p>}
   {note&&!err&&<p role="status" className="p-3 rounded bg-emerald-50 text-emerald-800 text-sm break-words">{note}</p>}
   {step==='login'&&<>
    <form onSubmit={passwordLogin} className="space-y-3">
     <label className="block text-sm">User ID<input className={input} type="email" autoComplete="username" value={email} disabled={busy} onChange={e=>setEmail(e.target.value)} required/></label>
     <label className="block text-sm">Password (app password, Gmail nahi)<input className={input} type="password" autoComplete="current-password" value={pw} disabled={busy} onChange={e=>setPw(e.target.value)} required/></label>
     <button className={primary} style={primaryBg} disabled={busy||!pw||locked}>{busy?'Checking...':'Sign in'}</button>
    </form>
    <p className="text-center text-xs text-[#33587A]">ya</p>
    <button type="button" className={ghost} disabled={googleBusy} onClick={onGoogle}>{googleBusy?'Google...':'Sign in with Google'}</button>
    {googleError&&<p className="text-xs text-red-700 break-words">{googleError}</p>}
   </>}
   {step==='pin'&&<form onSubmit={e=>{e.preventDefault();void savePin();}} className="space-y-3">
    <p className="text-sm">Agli baar isi 4 digit PIN se login. PIN hashed save hota hai; 5 galat par 15 minute lock.</p>
    <label className="block text-sm">4-digit PIN<input className={input+' tracking-[0.6em] text-center text-xl'} inputMode="numeric" type="password" value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <label className="block text-sm">Repeat PIN<input className={input+' tracking-[0.6em] text-center text-xl'} inputMode="numeric" type="password" value={pin2} disabled={busy} onChange={e=>setPin2(digits(e.target.value,4))} placeholder="----"/></label>
    <button className={primary} style={primaryBg} disabled={busy||pin.length!==4||pin2.length!==4}>{busy?'Saving...':'Save PIN and open dashboard'}</button>
   </form>}
   {step==='unlock'&&<form onSubmit={pinUnlock} className="space-y-3">
    <p className="text-sm">Namaste <b className="break-all">{accountEmail}</b>. PIN daal kar dashboard kholein.</p>
    <label className="block text-sm">4-digit PIN<input className={input+' tracking-[0.6em] text-center text-xl'} inputMode="numeric" type="password" autoFocus value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <button className={primary} style={primaryBg} disabled={busy||pin.length!==4||locked}>{busy?'Checking...':'Unlock'}</button>
    <button type="button" className="text-xs text-[#33587A] underline w-full" disabled={busy} onClick={async()=>{clearPinEmail();await signOut(auth);setPin('');setStep('login');}}>Doosre account se sign in</button>
   </form>}
  </div>
 </div>;
}
