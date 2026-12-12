import React,{useCallback,useEffect,useRef,useState}from'react';
import {signInWithEmailAndPassword,signInWithCustomToken,signOut}from'firebase/auth';
import {auth}from'../../firebase/config';
import {ADMIN_EMAILS}from'../../firebase/firestoreService';
import {ORDER_SERVICE_ORIGIN}from'../../customer-stage/orderRuntime';

// Boss 3:32 PM final spec:
// 1) Login screen 8 Dec wale card jaisa - Login role (Founder / HR), chhota User ID
//    (Gmail nahi), password, ek "Sign in to Management" button.
// 2) Google/Gmail sign-in button aur Gmail field hata diye. Koi OTP nahi.
// 3) Pehli baar password login ke baad 4-digit PIN set (confirm ke saath). Uske baad
//    site kholne par seedha PIN screen -> dashboard.
// 4) PIN bhool jaye to title ko 2 second dabaye rakho = PIN reset, phir User ID +
//    password se dobara.
// 5) 5 galat password ya PIN = 15 minute ka server-side lock (pehle se hai).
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
// Owner account jiska app password vault me hai. Dono user IDs abhi isi account se
// jude hain - password wahi jo abhi chalta hai. Alag Founder/HR accounts chahiye to
// unke passwords chahiye honge.
const OWNER_ACCOUNT=ADMIN_EMAILS[1];
// Boss 4:02 PM: Founder = ecommerceunickdigital, HR = sksaharukhossain1996.
const USER_IDS:{[id:string]:{label:string;email:string}}={
 founder:{label:'Founder',email:ADMIN_EMAILS[1]},
 hr:{label:'HR',email:ADMIN_EMAILS[0]},
};
const resolveUserId=(v:string)=>{const k=v.trim().toLowerCase();return USER_IDS[k]?{id:k,label:USER_IDS[k].label,email:USER_IDS[k].email}:null;};
const card='desktop-glass rounded-2xl p-6 sm:p-8 w-full max-w-md space-y-5 text-[#17385b]';
const input='biz-input mt-1';
const primary='biz-btn w-full';
const ghost='w-full text-xs underline text-[#17385b] bg-transparent';
const lockText=(until:number)=>'Bahut zyada galat koshish. '+Math.max(1,Math.ceil((until-Date.now())/60000))+' minute baad try karein.';
export function OwnerLoginFlow({user,onPass,onClose,initialStep,seed}:{user:{uid:string;email:string|null}|null;onPass:()=>void;onClose:()=>void;onGoogle?:()=>void;googleBusy?:boolean;googleError?:string;initialStep?:Step;seed?:{email?:string;password?:string;code?:string;pin?:string;userId?:string}}){
 const[step,setStep]=useState<Step>(initialStep||'login');
 const[busy,setBusy]=useState(false),[err,setErr]=useState(''),[note,setNote]=useState('');
 const[userId,setUserId]=useState(seed?.userId||readPinUser()||'founder'),[pw,setPw]=useState(seed?.password||'');
 const[pin,setPin]=useState(seed?.pin||''),[pin2,setPin2]=useState(seed?.pin||'');
 const[lockedUntil,setLockedUntil]=useState(0),[resetPin,setResetPin]=useState(false);
 const holdTimer=useRef<number|undefined>(undefined);
 const locked=lockedUntil>Date.now();
 const accountEmail=(user?.email||resolveUserId(userId)?.email||'').toLowerCase();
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
   const saved=readPinUser();
   const started=readSessionAt();
   if(saved&&USER_IDS[saved]&&started&&Date.now()-started>SESSION_MS){clearPinUser();clearSession();setNote('7 din ka session poora ho gaya. User ID aur password se dobara sign in karein.');setStep('login');return;}
   if(saved&&USER_IDS[saved]){setUserId(saved);setStep('unlock');void checkLock(USER_IDS[saved].email);return;}
   setStep('login');return;
  }
  markPinUser(userId);
  (async()=>{
   let hasPin=false;
   try{
    const token=await auth.currentUser?.getIdToken();
    const d=await call('/api/auth/pin/status',{},token);
    hasPin=!!d?.hasPin;
   }catch{}
   // PIN bhool kar reset kiya hai to naya PIN set karwao, warna 4 digit PIN maango.
   setStep(resetPin||!hasPin?'pin':'unlock');
  })();
 },[user?.uid]);
 async function passwordLogin(e:React.FormEvent){
  e.preventDefault();setErr('');setNote('');setBusy(true);
  const who=resolveUserId(userId);
  try{
   if(!who)throw Error('User ID galat hai. "founder" ya "hr" daalein.');
   const target=who.email;
   if(await checkLock(target)){setErr(lockText(lockedUntil||Date.now()+900000));return;}
   const r=await signInWithEmailAndPassword(auth,target,pw);
   setPw('');
   if(!r.user.emailVerified){await signOut(auth);throw Error('Owner email verification required.');}
   markPinUser(who.id);
   markSession();
   await recordAttempt(target,'password',true);
  }catch(e:any){
   setPw('');
   const msg=e?.code==='auth/invalid-credential'?'User ID ya password galat hai.':(e?.message||'Sign-in failed.');
   setErr(msg);
   const who2=resolveUserId(userId);
   if(who2&&(e?.code==='auth/invalid-credential'||e?.code==='auth/wrong-password'||e?.code==='auth/user-not-found'))await recordAttempt(who2.email,'password',false);
  }
  finally{setBusy(false);}
 }
 async function savePin(){
  setErr('');
  if(pin.length!==4)return setErr('4 digit PIN daalein.');
  if(pin!==pin2)return setErr('Dono PIN same nahi hain.');
  setBusy(true);
  try{const token=await auth.currentUser?.getIdToken();await call('/api/auth/pin/set',{pin},token);markPinUser(userId);setResetPin(false);setPin('');setPin2('');onPass();}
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
   markPinUser(userId);
   if(!readSessionAt())markSession();
   await recordAttempt(accountEmail,'pin',true);
   onPass();
  }catch(e:any){
   setPin('');
   const m=String(e?.message||'PIN did not match.');
   setErr(m);
   if(/did not match|wrong|Try again/i.test(m))await recordAttempt(accountEmail,'pin',false);
   if(/No PIN is set|switched off/i.test(m)){clearPinUser();setStep('login');}
  }
  finally{setBusy(false);}
 }
 const digits=(v:string,n:number)=>v.replace(/\D/g,'').slice(0,n);
 const submitPin=(e:React.FormEvent)=>{e.preventDefault();void savePin();};
 const stepLine=step==='login'?'Step 1 of 2':step==='pin'?'Step 2 of 2 · set your PIN':'Step 2 of 2 · PIN';
 // Title 2 second dabaye rakho = PIN reset (UDECS Pay jaisa), phir User ID + password.
 const startHold=()=>{if(step!=='unlock'||busy)return;window.clearTimeout(holdTimer.current);holdTimer.current=window.setTimeout(async()=>{setResetPin(true);clearPinUser();setPin('');setErr('');setNote('PIN reset ho gaya. User ID aur password se dobara sign in karein.');await signOut(auth);setStep('login');},2000);};
 const endHold=()=>{window.clearTimeout(holdTimer.current);};
 return <div className="desktop-login fixed inset-0 z-50 flex items-center justify-center p-5 overflow-y-auto">
  <form className={card} onSubmit={step==='login'?passwordLogin:step==='pin'?submitPin:pinUnlock}>
   <div className="flex items-center justify-between gap-3">
    <button type="button" onClick={onClose} className="text-xs underline text-[#17385b] bg-transparent" aria-label="Back to storefront">Back to storefront</button>
    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#33587A]">{stepLine}</span>
   </div>
   <div className="text-center select-none">
    <img src="./UDECS_Logo_Premium_Transparent.png" alt="Original UDECS logo" className="desktop-login-logo"/>
    <h1
     className="text-2xl font-bold"
     onPointerDown={startHold}
     onPointerUp={endHold}
     onPointerLeave={endHold}
     onPointerCancel={endHold}
     onContextMenu={e=>e.preventDefault()}
     title={step==='unlock'?'PIN bhool gaye? Title ko 2 second dabaye rakhein':undefined}
    >UDECS Management</h1>
    <p className="text-sm mt-2">Laptop Management · owner sign-in</p>
   </div>
   {step==='login'&&<p className="text-sm">Aapka password Gmail se alag hai. Cloud records Firebase me rehte hain. Internet zaroori hai.</p>}
   {err&&<p role="alert" className="p-3 rounded bg-red-50 text-red-800 text-sm break-words">{err}</p>}
   {note&&!err&&<p role="status" className="p-3 rounded bg-emerald-50 text-emerald-800 text-sm break-words">{note}</p>}
   {step==='login'&&<>
    <label className="block text-sm">Login role
     <select className={input} value={userId} disabled={busy} onChange={e=>{setUserId(e.target.value);setPw('');setErr('');}}>
      <option value="founder">Founder</option>
      <option value="hr">HR</option>
     </select></label>
    <label className="block text-sm">User ID
     <input className={input} type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required value={userId} disabled={busy} onChange={e=>{setUserId(e.target.value.toLowerCase().replace(/\s+/g,''));setErr('');}} placeholder="founder ya hr"/></label>
    <label className="block text-sm">Password
     <input className={input} type="password" autoComplete="current-password" required value={pw} disabled={busy} onChange={e=>setPw(e.target.value)}/></label>
    <button type="submit" className={primary} disabled={busy||!pw||locked}>{busy?'Signing in...':'Sign in to Management'}</button>
   </>}
   {step==='pin'&&<>
    <p className="text-sm">Agli baar ke liye 4-digit PIN set karein. PIN hash hokar save hota hai; 5 galat par 15 minute lock.</p>
    <label className="block text-sm">4-digit PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <label className="block text-sm">Confirm PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" value={pin2} disabled={busy} onChange={e=>setPin2(digits(e.target.value,4))} placeholder="----"/></label>
    <button type="submit" className={primary} disabled={busy||pin.length!==4||pin2.length!==4}>{busy?'Saving...':'Save PIN and open dashboard'}</button>
   </>}
   {step==='unlock'&&<>
    <p className="text-sm">Namaste <b className="break-all">{userId}</b>. PIN daal kar dashboard kholein.</p>
    <label className="block text-sm">4-digit PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" autoFocus value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <button type="submit" className={primary} disabled={busy||pin.length!==4||locked}>{busy?'Checking...':'Unlock dashboard'}</button>
    <p className="text-center text-xs text-[#33587A]">PIN bhool gaye? Upar "UDECS Management" title ko 2 second dabaye rakhein.</p>
    <button type="button" className={ghost} disabled={busy} onClick={async()=>{clearPinUser();setResetPin(false);await signOut(auth);setPin('');setStep('login');}}>Doosre User ID se sign in</button>
   </>}
  </form>
 </div>;
}
