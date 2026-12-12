import React,{useCallback,useEffect,useState}from'react';
import {signInWithEmailAndPassword,signInWithCustomToken,signOut}from'firebase/auth';
import {auth}from'../../firebase/config';
import {ADMIN_EMAILS}from'../../firebase/firestoreService';
import {ORDER_SERVICE_ORIGIN}from'../../customer-stage/orderRuntime';

// Boss 13:00: User ID + password, then a 6-digit code on the account email,
// then an optional 4-digit PIN for next time. The code and PIN endpoints are the
// ones the customer app already uses, so nothing new is stored and no rules change.
const OTP_KEY='udecs.admin.otpAt';
const SKIP_KEY='udecs.admin.pinSkipped';
// Boss 13:00: agli baar seedha 4-digit PIN se unlock. Device par sirf owner email
// yaad rehti hai (koi secret nahi); PIN server par hash hota hai.
const PIN_EMAIL_KEY='udecs.admin.pinEmail';
const readPinEmail=()=>{try{return String(localStorage.getItem(PIN_EMAIL_KEY)||'').toLowerCase();}catch{return '';}};
const markPinEmail=(e:string)=>{try{if(e)localStorage.setItem(PIN_EMAIL_KEY,String(e).toLowerCase());}catch{}};
const clearPinEmail=()=>{try{localStorage.removeItem(PIN_EMAIL_KEY);}catch{}};
const OTP_WINDOW_MS=12*60*60*1000;
type Step='login'|'otp'|'pin'|'unlock';
const readOtp=(uid:string)=>{try{const v=JSON.parse(sessionStorage.getItem(OTP_KEY)||'null');return !!v&&v.uid===uid&&Date.now()-Number(v.at)<OTP_WINDOW_MS;}catch{return false;}};
const markOtp=(uid:string)=>{try{sessionStorage.setItem(OTP_KEY,JSON.stringify({uid,at:Date.now()}));}catch{}};
const card='border border-[#A9CBE8] rounded-xl max-w-md w-full p-6 sm:p-8 shadow-2xl relative space-y-4 text-[#0B2742]';
const cardBg={background:'linear-gradient(180deg,#EAF4FE 0%,#D9EAFA 100%)'};
const input='w-full rounded-lg border border-[#A9CBE8] bg-white p-3 text-base text-[#0B2742]';
const primary='w-full text-white px-4 py-3 rounded-lg font-semibold disabled:opacity-50';
const primaryBg={background:'linear-gradient(180deg,#1E4E7E 0%,#123354 100%)'};
const ghost='w-full border border-[#A9CBE8] px-4 py-3 rounded-lg font-semibold bg-white text-[#123354]';
export function OwnerLoginFlow({user,onPass,onClose,onGoogle,googleBusy,googleError,initialStep,seed}:{user:{uid:string;email:string|null}|null;onPass:()=>void;onClose:()=>void;onGoogle:()=>void;googleBusy:boolean;googleError:string;initialStep?:Step;seed?:{email?:string;password?:string;code?:string;pin?:string}}){
 const[step,setStep]=useState<Step>(initialStep||'login');
 const[busy,setBusy]=useState(false),[err,setErr]=useState(''),[note,setNote]=useState('');
 const[email,setEmail]=useState(seed?.email||ADMIN_EMAILS[0]||''),[pw,setPw]=useState(seed?.password||'');
 const[code,setCode]=useState(seed?.code||''),[pin,setPin]=useState(seed?.pin||''),[pin2,setPin2]=useState(seed?.pin||'');
 const[sentAt,setSentAt]=useState(0);
 const accountEmail=(user?.email||email||'').toLowerCase();
 const call=useCallback(async(path:string,body:unknown,token?:string)=>{
  const r=await fetch(ORDER_SERVICE_ORIGIN+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(d?.error||('Request failed ('+r.status+')'));
  return d as any;
 },[]);
 const sendCode=useCallback(async(target:string)=>{
  setBusy(true);setErr('');setNote('');
  try{const d=await call('/api/auth/em-otp/start',{email:target});setSentAt(Date.now());setStep('otp');setNote('6-digit code bheja gaya hai '+target+' par. '+Math.round((d?.expiresInSeconds||600)/60)+' minute tak valid hai.');}
  catch(e:any){setErr(e?.message||'Code could not be sent.');}
  finally{setBusy(false);}
 },[call]);
 useEffect(()=>{
  if(!user){
   const saved=readPinEmail();
   if(saved){setEmail(saved);setStep('unlock');return;}
   setStep('login');return;
  }
  const uid=user.uid;
  markPinEmail(user.email||email);
  (async()=>{
   let hasPin=false;
   try{
    const token=await auth.currentUser?.getIdToken();
    const d=await call('/api/auth/pin/status',{},token);
    hasPin=!!d?.hasPin;
   }catch{}
   // PIN ho to har gate-open par PIN hi (12h OTP bypass hata diya).
   if(hasPin){setStep('unlock');return;}
   setStep(readOtp(uid)?'pin':'otp');
  })();
 },[user?.uid]);
 async function passwordLogin(e:React.FormEvent){
  e.preventDefault();setErr('');setBusy(true);
  const n=email.trim().toLowerCase();
  try{
   if(!ADMIN_EMAILS.includes(n))throw Error('Use your authorized UDECS owner email.');
   const r=await signInWithEmailAndPassword(auth,n,pw);
   setPw('');
   if(!r.user.emailVerified||!ADMIN_EMAILS.includes((r.user.email||'').toLowerCase())){await signOut(auth);throw Error('Owner email verification required.');}
  }catch(e:any){setPw('');setErr(e?.code==='auth/invalid-credential'?'User ID ya app password galat hai. Ye Gmail password nahi hai.':(e?.message||'Sign-in failed.'));}
  finally{setBusy(false);}
 }
 async function verifyCode(e:React.FormEvent){
  e.preventDefault();setErr('');setBusy(true);
  try{
   await call('/api/auth/em-otp/verify',{email:accountEmail,code:code.trim()});
   if(user)markOtp(user.uid);
   markPinEmail(accountEmail);
   setCode('');
   try{const token=await auth.currentUser?.getIdToken();const d=await call('/api/auth/pin/status',{},token);if(d?.hasPin){onPass();return;}}catch{}
   setStep('pin');
  }catch(e:any){setErr(e?.message||'Code did not match.');}
  finally{setBusy(false);}
 }
 async function savePin(skip=false){
  setErr('');
  if(skip){if(user)try{sessionStorage.setItem(SKIP_KEY,user.uid);}catch{}onPass();return;}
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
   const d=await call('/api/auth/pin/login',{email:accountEmail,pin});
   if(!d?.token)throw Error('PIN login did not return a session.');
   await signInWithCustomToken(auth,d.token);
   if(auth.currentUser)markOtp(auth.currentUser.uid);
   markPinEmail(accountEmail);
   onPass();
  }catch(e:any){
   setPin('');
   const m=String(e?.message||'PIN did not match.');
   setErr(m);
   // PIN off ho gaya (5 galat) ya set hi nahi hai: poora login + OTP dobara.
   if(/No PIN is set|switched off/i.test(m)){clearPinEmail();setStep('login');}
  }
  finally{setBusy(false);}
 }
 const digits=(v:string,n:number)=>v.replace(/\D/g,'').slice(0,n);
 const canResend=Date.now()-sentAt>=60000;
 return <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1913]/70 backdrop-blur-sm">
  <div className={card} style={cardBg}>
   <button onClick={onClose} aria-label="Close login" className="absolute top-3 right-3 w-9 h-9 rounded-full border border-red-300 bg-red-50 text-red-700 font-bold">✕</button>
   <div className="text-center space-y-1">
    <img src="./UDECS_Logo_Premium_Transparent.png" alt="UDECS" className="h-14 mx-auto"/>
    <h2 className="text-xl font-bold">UDECS Management</h2>
    <p className="text-xs text-[#33587A]">{step==='login'?'Step 1 of 3 · sign in':step==='otp'?'Step 2 of 3 · email code':step==='pin'?'Step 3 of 3 · set your PIN':'PIN se unlock'}</p>
   </div>
   {err&&<p role="alert" className="p-3 rounded bg-red-50 text-red-800 text-sm break-words">{err}</p>}
   {note&&!err&&<p role="status" className="p-3 rounded bg-emerald-50 text-emerald-800 text-sm break-words">{note}</p>}
   {step==='login'&&<>
    <form onSubmit={passwordLogin} className="space-y-3">
     <label className="block text-sm">User ID<input className={input} type="email" autoComplete="username" value={email} disabled={busy} onChange={e=>setEmail(e.target.value)} required/></label>
     <label className="block text-sm">Password (app password, Gmail nahi)<input className={input} type="password" autoComplete="current-password" value={pw} disabled={busy} onChange={e=>setPw(e.target.value)} required/></label>
     <button className={primary} style={primaryBg} disabled={busy||!pw}>{busy?'Checking...':'Sign in'}</button>
    </form>
    <p className="text-center text-xs text-[#33587A]">ya</p>
    <button type="button" className={ghost} disabled={googleBusy} onClick={onGoogle}>{googleBusy?'Google...':'Sign in with Google'}</button>
    {googleError&&<p className="text-xs text-red-700 break-words">{googleError}</p>}
   </>}
   {step==='otp'&&<form onSubmit={verifyCode} className="space-y-3">
    <p className="text-sm">{sentAt?<>Code bheja gaya: <b className="break-all">{accountEmail}</b></>:'Email par 6-digit code bhejein:'}</p>
    <label className="block text-sm">6-digit code<input className={input+' tracking-[0.5em] text-center text-lg'} inputMode="numeric" autoComplete="one-time-code" value={code} disabled={busy} onChange={e=>setCode(digits(e.target.value,6))} placeholder="------"/></label>
    {!sentAt?<button type="button" className={primary} style={primaryBg} disabled={busy} onClick={()=>void sendCode(accountEmail)}>{busy?'Bhej rahe hain...':'Send code to my email'}</button>:<button className={primary} style={primaryBg} disabled={busy||code.length!==6}>{busy?'Checking...':'Verify code'}</button>}
    <div className="flex gap-2">
     <button type="button" className={ghost} disabled={busy||!canResend} onClick={()=>void sendCode(accountEmail)}>{canResend?'Resend code':'Resend in '+Math.max(1,Math.ceil((60000-(Date.now()-sentAt))/1000))+'s'}</button>
     <button type="button" className={ghost} disabled={busy} onClick={async()=>{await signOut(auth);setStep('login');}}>Use password</button>
    </div>
   </form>}
   {step==='pin'&&<form onSubmit={e=>{e.preventDefault();void savePin(false);}} className="space-y-3">
    <p className="text-sm">Agli baar sirf 4 digit PIN se login. PIN hashed save hota hai; 5 galat par lock.</p>
    <label className="block text-sm">4-digit PIN<input className={input+' tracking-[0.6em] text-center text-xl'} inputMode="numeric" type="password" value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <label className="block text-sm">Repeat PIN<input className={input+' tracking-[0.6em] text-center text-xl'} inputMode="numeric" type="password" value={pin2} disabled={busy} onChange={e=>setPin2(digits(e.target.value,4))} placeholder="----"/></label>
    <button className={primary} style={primaryBg} disabled={busy||pin.length!==4||pin2.length!==4}>{busy?'Saving...':'Save PIN and open dashboard'}</button>
    <button type="button" className={ghost} disabled={busy} onClick={()=>void savePin(true)}>Set the PIN later</button>
   </form>}
   {step==='unlock'&&<form onSubmit={pinUnlock} className="space-y-3">
    <p className="text-sm">Namaste <b className="break-all">{accountEmail}</b>. PIN daal kar dashboard kholein.</p>
    <label className="block text-sm">4-digit PIN<input className={input+' tracking-[0.6em] text-center text-xl'} inputMode="numeric" type="password" autoFocus value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <button className={primary} style={primaryBg} disabled={busy||pin.length!==4}>{busy?'Checking...':'Unlock'}</button>
    <button type="button" className={ghost} disabled={busy} onClick={()=>void sendCode(accountEmail)}>Email code bhejo (PIN bhool gaye)</button>
    <button type="button" className="text-xs text-[#33587A] underline w-full" disabled={busy} onClick={async()=>{clearPinEmail();await signOut(auth);setStep('login');}}>Doosre account se sign in</button>
   </form>}
  </div>
 </div>;
}
