import React,{useCallback,useEffect,useState}from'react';
import {warmAdminDashboard} from'../../lib/adminWarmup';
import {signInWithEmailAndPassword,signInWithCustomToken,signOut,sendPasswordResetEmail}from'firebase/auth';
import {auth}from'../../firebase/config';
import {ADMIN_EMAILS}from'../../firebase/firestoreService';
import {ORDER_SERVICE_ORIGIN}from'../../customer-stage/orderRuntime';

// Boss 5:00 PM (final): User ID (email) + password -> agar PIN set nahi hai to
// "SET YOUR PIN" (do baar 4 digit) -> Save -> dashboard. Uske baad har login:
// password ke baad PIN screen. PIN bhool jayein to saaf dikhne wala
// "Forgot PIN? Reset it" button (server se PIN clear + sign out).
// Boss 5:01 PM: poora interface English - koi Hinglish text nahi.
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
// Boss 6:11 PM: device-bound PIN. Ek device par ek baar password, uske baad sirf PIN.
const DEVICE_KEY='udecs.admin.deviceId';
const BOUND_KEY='udecs.admin.deviceBound';
const deviceId=()=>{try{let v=localStorage.getItem(DEVICE_KEY);if(!v){v='dev-'+(crypto.randomUUID?crypto.randomUUID().replaceAll('-',''):String(Date.now()));localStorage.setItem(DEVICE_KEY,v);}return v;}catch{return 'dev-unknown';}};
const isDeviceBound=()=>{try{return localStorage.getItem(BOUND_KEY)==='1';}catch{return false;}};
const markDeviceBound=()=>{try{localStorage.setItem(BOUND_KEY,'1');}catch{}};
const clearDeviceBound=()=>{try{localStorage.removeItem(BOUND_KEY);}catch{}};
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
const card='desktop-glass rounded-2xl p-6 sm:p-8 w-full max-w-md space-y-5 text-[#0F1913]';
const input='biz-input mt-1';
const primary='biz-btn w-full';
const ghost='w-full text-xs underline text-[#0F1913] bg-transparent';
// Boss 5:14 PM: koi raw technical error user ko nahi dikhna chahiye.
const friendly=(e:any,fallback:string)=>{
 const m=String(e?.message||'');
 if(e?.name==='AbortError'||/abort|failed to fetch|networkerror|load failed|timeout|timed out/i.test(m))return 'Could not reach the server. Check your internet and try again.';
 if(/TypeError|is not a function|undefined is not/i.test(m))return 'Something went wrong. Please try again.';
 return m||fallback;
};
const lockText=(until:number)=>'Too many wrong attempts. Try again in '+Math.max(1,Math.ceil((until-Date.now())/60000))+' minute(s).';
export function OwnerLoginFlow({user,onPass,onClose}:{user:{uid:string;email:string|null}|null;onPass:()=>void;onClose:()=>void;onGoogle?:()=>void;googleBusy?:boolean;googleError?:string}){
 const[step,setStep]=useState<Step>('login');
 // Boss 25 Dec: PIN screen ke dauran dashboard chunks + catalog warm karo, taaki unlock ke baad Overview turant khule.
 useEffect(()=>{warmAdminDashboard();},[]);
 // Boss 25 Dec: PIN screen khulte hi lock-status prefetch hota hai, taaki Unlock dabane
 // par sirf PIN verify + session ka intezaar rahe. Success audit background me jata hai.
 const lockRef=React.useRef<{ok:boolean;at:number}|null>(null);
 useEffect(()=>{
  if(step!=='unlock')return;
  let live=true;
  checkLock(accountEmail).then(locked=>{if(live)lockRef.current={ok:!locked,at:Date.now()};}).catch(()=>{});
  return()=>{live=false;};
 },[step,accountEmail,checkLock]);
 const[busy,setBusy]=useState(false),[err,setErr]=useState(''),[note,setNote]=useState('');
 const[userId,setUserId]=useState(()=>{const saved=readPinUser();return USER_IDS[saved]?USER_IDS[saved].email:(saved||USER_IDS.founder.email);});
 const[pw,setPw]=useState(''),[showPw,setShowPw]=useState(false);
 const[pin,setPin]=useState(''),[pin2,setPin2]=useState('');
 const[lockedUntil,setLockedUntil]=useState(0),[mailBusy,setMailBusy]=useState(false);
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
  }catch(e:any){
   console.error('UDECS management request failed',path,e);
   throw Error(friendly(e,'Could not reach the server. Check your internet and try again.'));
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
 // PIN set hai ya nahi - server se. Boss 5:21 PM: PIN kabhi expire nahi hota,
 // isliye status check fail hone par "naya PIN set karo" nahi dikhana - PIN screen
 // dikhao (agar PIN nahi hai to PIN login khud "No PIN is set" bolega aur tab set screen aayega).
 const hasPinOnServer=useCallback(async():Promise<boolean|null>=>{
  const token=await auth.currentUser?.getIdToken().catch(()=>undefined);
  if(!token)return null;
  for(let i=0;i<2;i++){
   try{const d=await call('/api/auth/pin/status',{},token);return !!d?.hasPin;}
   catch(e){console.error('PIN status check failed',i,e);}
  }
  return null;
 },[call]);
 useEffect(()=>{
  if(!user){
   // Is device par pehle password se login ho chuka hai: sirf PIN maango.
   if(readPinUser()&&isDeviceBound()){setStep('unlock');return;}
   setStep('login');return;
  }
  const started=readSessionAt();
  if(started&&Date.now()-started>SESSION_MS){
   void (async()=>{clearPinUser();clearSession();setPw('');setPin('');setNote('Your 7-day session has ended. Sign in again with your email and password.');try{await signOut(auth);}catch{}})();
   return;
  }
  markPinUser(resolveUser(userId)?.id||userId);
  void (async()=>{
   const has=await hasPinOnServer();
   setStep(has===false?'pin':'unlock');
  })();
 },[user?.uid]);
 async function passwordLogin(e:React.FormEvent){
  e.preventDefault();setErr('');setNote('');setBusy(true);
  const who=resolveUser(userId);
  try{
   if(!who)throw Error('Enter your email: ecommerceunickdigital@gmail.com (Founder) or sksaharukhossain1996@gmail.com (HR). Short "founder" and "hr" also work.');
   const target=who.email;
   if(await checkLock(target)){setErr(lockText(lockedUntil||Date.now()+900000));return;}
   const r=await signInWithEmailAndPassword(auth,target,pw);
   setPw('');
   if(!r.user.emailVerified){await signOut(auth);throw Error('Owner email verification required.');}
   markPinUser(who.id);
   markSession();
   await recordAttempt(target,'password',true);
   // Naya device: password se login hote hi ye device bind ho jata hai, aage sirf PIN.
   try{const tk=await auth.currentUser?.getIdToken();await call('/api/auth/pin/bind',{deviceId:deviceId()},tk);markDeviceBound();}catch{}
   const has=await hasPinOnServer();
   setStep(has===false?'pin':'unlock');
  }catch(e:any){
   setPw('');
   const msg=e?.code==='auth/invalid-credential'?'User ID or password is incorrect.':e?.code==='auth/network-request-failed'?'Could not reach the server. Check your internet and try again.':friendly(e,'Sign-in failed.');
   setErr(msg);
   if(who&&(e?.code==='auth/invalid-credential'||e?.code==='auth/wrong-password'||e?.code==='auth/user-not-found'))await recordAttempt(who.email,'password',false);
  }
  finally{setBusy(false);}
 }
 async function savePin(){
  setErr('');setNote('');
  if(pin.length!==4)return setErr('Enter your 4-digit PIN.');
  if(pin!==pin2)return setErr('Both PINs do not match.');
  setBusy(true);
  try{const token=await auth.currentUser?.getIdToken();await call('/api/auth/pin/set',{pin,deviceId:deviceId()},token);markPinUser(resolveUser(userId)?.id||userId);markDeviceBound();setPin('');setPin2('');onPass();}
  catch(e:any){console.error('PIN save failed',e);setErr(friendly(e,'PIN could not be saved.'));}
  finally{setBusy(false);}
 }
 async function pinUnlock(e:React.FormEvent){
  e.preventDefault();setErr('');setNote('');setBusy(true);
  try{
   const cachedLock=lockRef.current;
   const isLocked=cachedLock&&Date.now()-cachedLock.at<60000?!cachedLock.ok:await checkLock(accountEmail);
   if(isLocked){setErr(lockText(lockedUntil||Date.now()+900000));return;}
   const d=await call('/api/auth/pin/login',{email:accountEmail,pin,deviceId:deviceId()});
   if(!d?.token)throw Error('PIN sign-in did not return a session.');
   await signInWithCustomToken(auth,d.token);
   markPinUser(resolveUser(userId)?.id||userId);
   markDeviceBound();
   if(!readSessionAt())markSession();
   void recordAttempt(accountEmail,'pin',true);
   onPass();
  }catch(e:any){
   setPin('');
   const m=friendly(e,'PIN did not match. Try again or reset your PIN.');
   setErr(m);
   if(/did not match|wrong|Try again/i.test(m))await recordAttempt(accountEmail,'pin',false);
   if(/No PIN is set|switched off|not set/i.test(m))setStep('pin');
   if(/not set up for PIN sign-in/i.test(m)){clearDeviceBound();setStep('login');}
  }
  finally{setBusy(false);}
 }
 // Boss 5:03 PM: login card se hi password reset link bhejo (role/User ID ke hisaab se).
 async function sendResetMail(){
  setErr('');setNote('');
  const who=resolveUser(userId);
  if(!who)return setErr('Enter your email first: ecommerceunickdigital@gmail.com (Founder) or sksaharukhossain1996@gmail.com (HR).');
  setMailBusy(true);
  try{
   await sendPasswordResetEmail(auth,who.email);
   setNote('Password reset link sent to '+who.email+'. Open the link in that inbox (check spam too), set your new password, then sign in here.');
  }catch(e:any){
   console.error('Reset email failed',e);setErr(e?.code==='auth/too-many-requests'?'Too many reset emails. Wait a few minutes and try again.':friendly(e,'Reset email could not be sent.'));
  }finally{setMailBusy(false);}
 }
 // "Forgot PIN? Reset it": server se PIN clear + sign out -> password -> naya PIN.
 async function forgotPin(){
  setErr('');setNote('');setBusy(true);
  try{
   const token=await auth.currentUser?.getIdToken();
   if(token){try{await call('/api/auth/admin/pin-reset',{},token);}catch{}}
   setNote('PIN reset. Sign in again with your email and password, then set a new 4-digit PIN.');
  }finally{
   clearPinUser();setPin('');setPin2('');
   try{await signOut(auth);}catch{}
   setStep('login');
   setBusy(false);
  }
 }
 const digits=(v:string,n:number)=>v.replace(/\D/g,'').slice(0,n);
 const submitPin=(e:React.FormEvent)=>{e.preventDefault();void savePin();};
 const stepLine=step==='login'?'Sign in':step==='pin'?'Step 2 of 2 · Set your PIN':'Step 2 of 2 · PIN';
 return <div className="desktop-login fixed inset-0 z-50 flex items-center justify-center p-5 overflow-y-auto">
  <form className={card} onSubmit={step==='login'?passwordLogin:step==='pin'?submitPin:pinUnlock}>
   <div className="flex items-center justify-between gap-3">
    <button type="button" onClick={onClose} className="btn btn-secondary text-xs underline text-[#0F1913] bg-transparent" aria-label="Back to storefront">Back to storefront</button>
    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#33587A]">{stepLine}</span>
   </div>
   <div className="text-center select-none">
    <img src="./UDECS_Logo_Premium_Transparent-v2.png" alt="Original UDECS logo" className="desktop-login-logo"/>
    <h1 className="text-2xl font-bold">{(typeof window !== 'undefined' && (window as any).__UDECS_EXPORT_ENTRY__ === true) ? 'UDECS Export Import' : 'UDECS Management'}</h1>
    <p className="text-sm mt-2">{(typeof window !== 'undefined' && (window as any).__UDECS_EXPORT_ENTRY__ === true) ? 'Export Import · Owner sign-in' : 'Laptop Management · Owner sign-in'}</p>
   </div>
   {step==='login'&&<p className="text-sm">Your password is separate from Gmail. Records are stored in the cloud. Internet required.</p>}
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
    <div className="flex items-center justify-between gap-3">
     <label className="flex items-center gap-2 text-xs text-[#33587A]"><input type="checkbox" checked={showPw} onChange={e=>setShowPw(e.target.checked)} disabled={busy}/>Show password</label>
     <button type="button" onClick={()=>void sendResetMail()} disabled={busy||mailBusy} className="text-xs font-semibold underline text-[#0F1913] bg-transparent">{mailBusy?'Sending...':'Set / Forgot password'}</button>
    </div>
    <button type="submit" className={primary} disabled={busy||!pw||locked}>{busy?'Signing in...':((typeof window !== 'undefined' && (window as any).__UDECS_EXPORT_ENTRY__ === true)?'Sign in to Export Import':'Sign in to Management')}</button>
   </>}
   {step==='pin'&&<>
    <p className="text-sm">Set your 4-digit PIN for next time. Your PIN is stored hashed. 5 wrong attempts lock it for 15 minutes.</p>
    <label className="block text-sm">4-digit PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <label className="block text-sm">Confirm PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" value={pin2} disabled={busy} onChange={e=>setPin2(digits(e.target.value,4))} placeholder="----"/></label>
    <button type="submit" className={primary} disabled={busy||pin.length!==4||pin2.length!==4}>{busy?'Saving...':'Save PIN and open dashboard'}</button>
   </>}
   {step==='unlock'&&<>
    <p className="text-sm">Hello <b className="break-all">{resolveUser(userId)?.label||userId}</b>. Enter your PIN to open the dashboard.</p>
    <label className="block text-sm">4-digit PIN
     <input className={input+' text-center text-xl tracking-[0.6em]'} inputMode="numeric" type="password" autoFocus value={pin} disabled={busy} onChange={e=>setPin(digits(e.target.value,4))} placeholder="----"/></label>
    <button type="submit" className={primary} disabled={busy||pin.length!==4||locked}>{busy?'Checking...':'Unlock dashboard'}</button>
    <button type="button" onClick={()=>void forgotPin()} disabled={busy} className="w-full text-sm font-semibold underline text-[#0F1913] bg-transparent py-1">Forgot PIN? Reset it</button>
    <button type="button" className={ghost} disabled={busy} onClick={async()=>{clearPinUser();clearDeviceBound();setPin('');setPw('');setStep('login');try{await signOut(auth);}catch{}}}>Sign in with a different User ID</button>
   </>}
  </form>
 </div>;
}
