import React,{useEffect,useState}from'react';
import{ArrowLeft,Eye,EyeOff,KeyRound,Lock,Mail,ShieldCheck,Smartphone,MessageCircle,Check}from'lucide-react';
import{signInWithCustomToken,signInWithEmailAndPassword,sendPasswordResetEmail,signOut,updatePassword}from'firebase/auth';
import{customerAuth,customerSignIn}from'../customer-stage/customerIdentity';
import{PhoneField,phoneValid,splitPhone}from'./PhoneField';import{APP_LOGO}from'./logo';

// One account for the app and the website: the same udecs-orders-api worker
// issues the OTP codes, the password and the 4-digit PIN all live on the same
// Firebase account, so a customer who signs up on udecs.store can sign in here.
const API='https://udecs-orders-api.sksaharukhossain1996.workers.dev';
const SESSION='udecs_app_session';
// Both OTP routes enforce a 60-second resend cooldown on the order service.
const OTP_RESEND_MS=60_000;
const remainingSeconds=(deadline:number)=>Math.max(0,Math.ceil((deadline-Date.now())/1000));
type Method='otp'|'password'|'pin'|'google';
type Session={method:Method;at:number};
export const readSession=():Session|null=>{try{const v=JSON.parse(sessionStorage.getItem(SESSION)||'null');return v&&v.method?v:null}catch{return null}};
const writeSession=(method:Method)=>{try{sessionStorage.setItem(SESSION,JSON.stringify({method,at:Date.now()}))}catch{}};
export const clearSession=()=>{try{sessionStorage.removeItem(SESSION);sessionStorage.removeItem('udecs_app_guest')}catch{}};
export const pinSession=()=>readSession()?.method==='pin';
export const guestMode=()=>{try{return sessionStorage.getItem('udecs_app_guest')==='1'}catch{return false}};
const setGuest=(on:boolean)=>{try{on?sessionStorage.setItem('udecs_app_guest','1'):sessionStorage.removeItem('udecs_app_guest')}catch{}};

const digits=(v:string)=>v.replace(/\D/g,'');
const mailOk=(v:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

async function post(path:string,body:unknown,token?:string){
 const r=await fetch(API+path,{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(typeof d?.error==='string'&&d.error?d.error:'That did not work. Try again.');
 return d;
}
const e164=(v:string)=>{const{cc,num}=splitPhone(v);return cc+num};

// ---------- shared pieces ----------
const Brand=()=><div className="auth-brand"><img src={APP_LOGO} alt="UDECS for You"/><span>UDECS <b>for You</b></span></div>;

const CodeInput=({value,onChange}:{value:string;onChange:(v:string)=>void})=>
 <input className="auth-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-label="6-digit code" placeholder="••••••" value={value} onChange={e=>onChange(digits(e.target.value).slice(0,6))}/>;

function Field({label,hint,children}:{label:string;hint?:string;children:React.ReactNode}){
 return <label className="auth-field"><span>{label}</span>{children}{hint&&<small>{hint}</small>}</label>;
}
function Secret({label,value,onChange,placeholder,length,maxLength}:{label:string;value:string;onChange:(v:string)=>void;placeholder:string;length?:number;maxLength?:number}){
 const[show,setShow]=useState(false);
 return <label className="auth-field"><span>{label}</span>
  <div className="auth-secret">
   <input type={show?'text':'password'} value={value} inputMode={length?'numeric':'text'} maxLength={maxLength} autoComplete={length?'off':'new-password'} placeholder={placeholder}
    onChange={e=>onChange(length?digits(e.target.value).slice(0,length):e.target.value)}/>
   <button type="button" aria-label={show?'Hide':'Show'} onClick={()=>setShow(s=>!s)}>{show?<EyeOff size={18}/>:<Eye size={18}/>}</button>
  </div>
  {length?<div className="auth-dots" aria-hidden="true">{[0,1,2,3].map(i=><i key={i} className={value.length>i?'on':''}/>)}</div>:null}
 </label>;
}

// ---------- the gate ----------
export function AuthGate({children}:{children:React.ReactNode}){
 const[signed,setSigned]=useState<boolean>(()=>!!customerAuth.currentUser);
 // ?auth=password / ?auth=pin reopen the setup steps for a customer who signed
 // in but closed the app before finishing. Ignored when nobody is signed in.
 const resume=():'password'|'pin'|null=>{
  if(!customerAuth.currentUser)return null;
  const want=new URLSearchParams(location.search).get('auth');
  return want==='password'?'password':want==='pin'?'pin':null;
 };
 const[step,setStep]=useState<'welcome'|'signup'|'code'|'password'|'pin'|'login'|'app'>(()=>{
  if(customerAuth.currentUser)return resume()||'app';
  if(guestMode())return'app';
  return'welcome';
 });
 useEffect(()=>{const un=customerAuth.onAuthStateChanged(u=>{setSigned(!!u);setStep(s=>u?(s==='welcome'||s==='login'||s==='signup'||s==='code'?(resume()||'app'):s):(s==='app'&&!guestMode()?'welcome':s))});return()=>un()},[]);
 useEffect(()=>{if(signed)writeSession(readSession()?.method||'otp')},[signed]);
 if(step==='app')return <>{children}</>;

 const back=()=>setStep('welcome');
 const done=()=>setStep('app');

 return <div className="customer-app auth-app auth-elite">
  {step==='welcome'&&<Welcome onCreate={()=>setStep('signup')} onLogin={()=>setStep('login')} onBrowse={()=>{setGuest(true);done()}} onGoogle={async()=>{try{await customerSignIn();writeSession('google');done()}catch{}}}/>}
  {step==='signup'&&<SignUp onBack={back} onCode={()=>setStep('code')}/>}
  {step==='code'&&<CodeStep onBack={()=>setStep('signup')} onVerified={(next)=>setStep(next)}/>}
  {step==='password'&&<PasswordStep onDone={()=>setStep('pin')}/>}
  {step==='pin'&&<PinStep onDone={done}/>}
  {step==='login'&&<LoginStep onBack={back} onSignedIn={done} onOtp={()=>setStep('code')}/>}
 </div>;
}

// ---------- 1. welcome ----------
function Welcome({onCreate,onLogin,onBrowse,onGoogle}:{onCreate:()=>void;onLogin:()=>void;onBrowse:()=>void;onGoogle:()=>void}){
 return <div className="auth-shell">
  <div className="auth-top"><Brand/></div>
  <div className="auth-hero">
   <h1>Your UDECS account</h1>
   <p>One account for the app and udecs.store. Sign up in under a minute with a Gmail or WhatsApp code.</p>
   <ul>
    <li><Mail size={16}/> Gmail code — free, arrives in a few seconds</li>
    <li><MessageCircle size={16}/> WhatsApp code — on your mobile number</li>
    <li><Lock size={16}/> Then your own password and a 4-digit PIN</li>
   </ul>
  </div>
  <div className="auth-actions">
   <button className="app-btn" onClick={onCreate}>Create account</button>
   <button className="app-btn outline" onClick={onLogin}>Log in</button>
   <button className="app-btn outline" onClick={onGoogle}>Continue with Google</button>
   <button className="auth-link" onClick={onBrowse}>Browse the shop without an account</button>
  </div>
  <div className="auth-trust"><span>Genuine stock</span><span>Cash on delivery</span><span>Order alerts in 1-2 min</span></div>
  <div className="auth-premier" aria-hidden="true">
   <div className="band"><span className="rule"/><span className="corner tl"/><span className="corner tr"/><span className="corner bl"/><span className="corner br"/><span className="inner"><span className="line1">UDECS <b>Ultra</b> · Since 2021</span><span className="line2"><em>WhatsApp orders</em> +91 86605 80564</span></span></div>
  </div>
 </div>;
}

// ---------- 2. sign up: both OTP routes, Gmail first ----------
function SignUp({onBack,onCode}:{onBack:()=>void;onCode:()=>void}){
 const[name,setName]=useState('');const[phone,setPhone]=useState('');const[email,setEmail]=useState('');
 const[channel,setChannel]=useState<'gmail'|'whatsapp'>('gmail');
 const[busy,setBusy]=useState(false);const[err,setErr]=useState('');
 const send=async()=>{
  setErr('');
  if(!name.trim())return setErr('Enter your name.');
  if(!phoneValid(phone))return setErr('Enter your 10-digit mobile number.');
  if(!mailOk(email))return setErr('Enter your Gmail address for the code.');
  setBusy(true);
  try{
   if(channel==='gmail')await post('/api/auth/em-otp/start',{email:email.trim(),phone:e164(phone),name:name.trim()});
   else await post('/api/auth/wa-otp/start',{phone:e164(phone)});
   try{sessionStorage.setItem('udecs_signup',JSON.stringify({name:name.trim(),phone:e164(phone),email:email.trim(),channel}))}catch{}
   onCode();
  }catch(e:any){setErr(e?.message||'The code could not be sent. Try the other option.')}finally{setBusy(false)}
 };
 return <div className="auth-shell">
  <header className="auth-bar"><button aria-label="Back" onClick={onBack}><ArrowLeft/></button><h2>Create your account</h2></header>
  <div className="auth-body">
   <Field label="Full name"><input value={name} onChange={e=>setName(e.target.value)} autoComplete="name" placeholder="Your name"/></Field>
   <Field label="Mobile number" hint="Used for delivery updates and the WhatsApp code."><PhoneField value={phone} onChange={setPhone} inputClassName="auth-input" plain/></Field>
   <Field label="Gmail address" hint="Your orders, invoice and the email code come here."><input value={email} onChange={e=>setEmail(e.target.value)} inputMode="email" autoComplete="email" placeholder="you@gmail.com"/></Field>
   <Field label="Send my code on">
    <select value={channel} onChange={e=>setChannel(e.target.value as any)} className="auth-select">
     <option value="gmail">Gmail OTP (free) — default</option>
     <option value="whatsapp">WhatsApp OTP — on my mobile</option>
    </select>
   </Field>
   <p className="auth-note">{channel==='gmail'?'A 6-digit code goes to your Gmail. It expires in 10 minutes.':'A 6-digit code goes to your WhatsApp on '+ (phone?e164(phone):'your mobile') +'. It expires in 10 minutes.'}</p>
   {err&&<p role="alert" className="auth-err">{err}</p>}
   <button className="app-btn" disabled={busy} onClick={send}>{busy?'Sending code…':'Send code'}</button>
   <p className="auth-fine">By continuing you agree to UDECS store terms and privacy policy.</p>
  </div>
 </div>;
}

// ---------- 3. code entry ----------
function CodeStep({onBack,onVerified}:{onBack:()=>void;onVerified:(next:'password'|'pin'|'app')=>void}){
 const info=React.useMemo<{name:string;phone:string;email:string;channel:'gmail'|'whatsapp';login?:boolean}|null>(()=>{try{return JSON.parse(sessionStorage.getItem('udecs_signup')||'null')}catch{return null}},[]);
 const[code,setCode]=useState('');const[busy,setBusy]=useState(false);const[err,setErr]=useState('');const[resendAt,setResendAt]=useState(()=>Date.now()+OTP_RESEND_MS);const[wait,setWait]=useState(60);
 useEffect(()=>{const tick=()=>setWait(remainingSeconds(resendAt));tick();if(remainingSeconds(resendAt)===0)return;const t=setInterval(()=>{tick();if(remainingSeconds(resendAt)===0)clearInterval(t)},250);return()=>clearInterval(t)},[resendAt]);
 const dest=info?(info.channel==='gmail'?info.email:info.phone):'your phone';
 const verify=async()=>{
  setErr('');
  if(code.length!==6)return setErr('Enter the 6-digit code.');
  setBusy(true);
  try{
   const body=info?.channel==='whatsapp'?{phone:info.phone,code,email:info?.email}:{email:info?.email,code};
   const d=await post(info?.channel==='whatsapp'?'/api/auth/wa-otp/verify':'/api/auth/em-otp/verify',body);
   if(typeof d?.token!=='string')throw Error('That code did not work. Ask for a new one.');
   await signInWithCustomToken(customerAuth,d.token);
   writeSession('otp');
   onVerified(d.isNew?'password':(d.hasPin?'app':'pin'));
  }catch(e:any){setErr(e?.message||'That code did not match.')}finally{setBusy(false)}
 };
 const resend=async()=>{
  setErr('');setBusy(true);
  try{
   if(info?.channel==='whatsapp')await post('/api/auth/wa-otp/start',{phone:info.phone});
   else await post('/api/auth/em-otp/start',{email:info?.email,phone:info?.phone,name:info?.name});
   setResendAt(Date.now()+OTP_RESEND_MS);setWait(60);setCode('');
  }catch(e:any){setErr(e?.message||'The code could not be sent again.')}finally{setBusy(false)}
 };
 return <div className="auth-shell">
  <header className="auth-bar"><button aria-label="Back" onClick={onBack}><ArrowLeft/></button><h2>Enter your code</h2></header>
  <div className="auth-body">
   <p className="auth-lead">We sent a 6-digit code to <b>{dest}</b> on {info?.channel==='whatsapp'?'WhatsApp':'Gmail'}.</p>
   <p className="auth-note">{info?.channel==='whatsapp'?'Use the code from the newest WhatsApp message.':'Use the code from the newest email.'} Older codes no longer work after a resend.</p>
   <CodeInput value={code} onChange={setCode}/>
   {err&&<p role="alert" className="auth-err">{err}</p>}
   <button className="app-btn" disabled={busy||code.length!==6} onClick={verify}>{busy?'Checking…':'Verify and continue'}</button>
   <div className="auth-row">
    <button className="auth-link" disabled={busy||wait>0} onClick={resend}>{wait>0?'Resend in '+wait+'s':'Resend code'}</button>
    <button className="auth-link" onClick={onBack}>Change number or email</button>
   </div>
  </div>
 </div>;
}

// ---------- 4. password ----------
function PasswordStep({onDone}:{onDone:()=>void}){
 const[pw,setPw]=useState('');const[pw2,setPw2]=useState('');const[busy,setBusy]=useState(false);const[err,setErr]=useState('');
 const strong=pw.length>=8&&/[A-Za-z]/.test(pw)&&/[0-9]/.test(pw);
 const save=async()=>{
  setErr('');
  if(pw.length<8)return setErr('Use at least 8 characters.');
  if(!strong)return setErr('Add at least one letter and one number.');
  if(pw!==pw2)return setErr('The two passwords are not the same.');
  const u=customerAuth.currentUser;
  if(!u)return setErr('Sign in again to set your password.');
  setBusy(true);
  try{await updatePassword(u,pw);writeSession('password');onDone()}
  catch(e:any){setErr(e?.code==='auth/requires-recent-login'?'Please verify your code again, then set the password.':(e?.message||'The password could not be saved.'))}
  finally{setBusy(false)}
 };
 return <div className="auth-shell">
  <header className="auth-bar"><div className="auth-step">Step 1 of 2</div><h2>Set your password</h2></header>
  <div className="auth-body">
   <p className="auth-lead">Your account is ready. Now set a password — you will use it, or your PIN, to log in next time.</p>
   <Secret label="Password" value={pw} onChange={setPw} placeholder="At least 8 characters"/>
   <Secret label="Repeat password" value={pw2} onChange={setPw2} placeholder="Type it again"/>
   <ul className="auth-rules"><li className={pw.length>=8?'ok':''}>8 characters or more</li><li className={/[A-Za-z]/.test(pw)&&/[0-9]/.test(pw)?'ok':''}>At least one letter and one number</li></ul>
   {err&&<p role="alert" className="auth-err">{err}</p>}
   <button className="app-btn" disabled={busy} onClick={save}>{busy?'Saving…':'Continue'}</button>
  </div>
 </div>;
}

// ---------- 5. PIN ----------
function PinStep({onDone}:{onDone:()=>void}){
 const[pin,setPin]=useState('');const[pin2,setPin2]=useState('');const[busy,setBusy]=useState(false);const[err,setErr]=useState('');
 const save=async(skip=false)=>{
  setErr('');
  if(skip){writeSession('password');onDone();return}
  if(pin.length!==4)return setErr('Enter 4 digits.');
  if(pin!==pin2)return setErr('The two PINs are not the same.');
  const u=customerAuth.currentUser;
  if(!u)return setErr('Sign in again to set your PIN.');
  setBusy(true);
  try{
   const idToken=await u.getIdToken();
   await post('/api/auth/pin/set',{pin},idToken);
   writeSession('pin');onDone();
  }catch(e:any){setErr(e?.message||'The PIN could not be saved.')}finally{setBusy(false)}
 };
 return <div className="auth-shell">
  <header className="auth-bar"><div className="auth-step">Step 2 of 2</div><h2>Set your 4-digit PIN</h2></header>
  <div className="auth-body">
   <p className="auth-lead">Log in next time with just these four digits. Keep it to yourself.</p>
   <Secret label="PIN" value={pin} onChange={setPin} placeholder="••••" length={4} maxLength={4}/>
   <Secret label="Repeat PIN" value={pin2} onChange={setPin2} placeholder="••••" length={4} maxLength={4}/>
   <div className="auth-safe">
    <b><ShieldCheck size={15}/> How your PIN is protected</b>
    <ul>
     <li>5 wrong tries locks the PIN for 15 minutes.</li>
     <li>10 wrong tries switches the PIN off — reset it with a new OTP.</li>
     <li>The PIN cannot change your delivery address or payment details.</li>
    </ul>
   </div>
   {err&&<p role="alert" className="auth-err">{err}</p>}
   <button className="app-btn" disabled={busy||pin.length!==4||pin2.length!==4} onClick={()=>save(false)}>{busy?'Saving…':'Finish and start shopping'}</button>
   <button className="auth-link" onClick={()=>save(true)}>Set the PIN later</button>
  </div>
 </div>;
}

// ---------- 6. login ----------
function LoginStep({onBack,onSignedIn,onOtp}:{onBack:()=>void;onSignedIn:()=>void;onOtp:()=>void}){
 const[tab,setTab]=useState<'pin'|'password'|'otp'>('pin');
 const[ident,setIdent]=useState('');const[pin,setPin]=useState('');const[email,setEmail]=useState('');const[pw,setPw]=useState('');
 const[busy,setBusy]=useState(false);const[err,setErr]=useState('');const[msg,setMsg]=useState('');
 const[phone,setPhone]=useState('');const[channel,setChannel]=useState<'gmail'|'whatsapp'>('gmail');
 const sendCode=async()=>{
  setErr('');setMsg('');
  if(channel==='gmail'&&!mailOk(email))return setErr('Enter the Gmail address on your account.');
  if(channel==='whatsapp'&&!phoneValid(phone))return setErr('Enter your 10-digit mobile number.');
  setBusy(true);
  try{
   if(channel==='gmail')await post('/api/auth/em-otp/start',{email:email.trim()});
   else await post('/api/auth/wa-otp/start',{phone:e164(phone)});
   try{sessionStorage.setItem('udecs_signup',JSON.stringify({name:'',phone:e164(phone),email:email.trim(),channel,login:true}))}catch{}
   onOtp();
  }catch(e:any){setErr(e?.message||'The code could not be sent. Try the other option.')}finally{setBusy(false)}
 };
 const byPin=async()=>{
  setErr('');setMsg('');
  if(pin.length!==4)return setErr('Enter your 4-digit PIN.');
  const looksMail=ident.includes('@');
  if(looksMail? !mailOk(ident) : !phoneValid(ident))return setErr(looksMail?'Enter the email on your account.':'Enter your 10-digit mobile number.');
  setBusy(true);
  try{
   const d=await post('/api/auth/pin/login',looksMail?{email:ident.trim(),pin}:{phone:e164(ident),pin});
   if(typeof d?.token!=='string')throw Error('That PIN did not match.');
   await signInWithCustomToken(customerAuth,d.token);
   writeSession('pin');onSignedIn();
  }catch(e:any){setErr(e?.message||'That PIN did not match.')}finally{setBusy(false)}
 };
 const byPassword=async()=>{
  setErr('');setMsg('');
  if(!mailOk(email)||!pw)return setErr('Enter your email and password.');
  setBusy(true);
  try{await signInWithEmailAndPassword(customerAuth,email.trim(),pw);writeSession('password');onSignedIn()}
  catch(e:any){
   const c=e?.code||'';
   setErr(c==='auth/invalid-credential'||c==='auth/wrong-password'?'Email or password is not correct. Use the PIN or an OTP if you have forgotten it.':(e?.message||'Could not log in.'));
  }finally{setBusy(false)}
 };
 const reset=async()=>{
  if(!mailOk(email))return setErr('Type your email above first, then tap Forgot password.');
  setBusy(true);setErr('');
  try{await sendPasswordResetEmail(customerAuth,email.trim());setMsg('A reset link is on its way to '+email.trim()+'.')}
  catch{setErr('The reset email could not be sent just now.')}finally{setBusy(false)}
 };
 return <div className="auth-shell">
  <header className="auth-bar"><button aria-label="Back" onClick={onBack}><ArrowLeft/></button><h2>Log in</h2></header>
  <div className="auth-tabs" role="tablist">
   <button role="tab" aria-selected={tab==='pin'} className={tab==='pin'?'on':''} onClick={()=>setTab('pin')}><KeyRound size={15}/> PIN</button>
   <button role="tab" aria-selected={tab==='password'} className={tab==='password'?'on':''} onClick={()=>setTab('password')}><Lock size={15}/> Password</button>
   <button role="tab" aria-selected={tab==='otp'} className={tab==='otp'?'on':''} onClick={()=>setTab('otp')}><Smartphone size={15}/> OTP</button>
  </div>
  <div className="auth-body">
   {tab==='pin'&&<>
    <Field label="Mobile number or email"><input value={ident} onChange={e=>setIdent(e.target.value)} placeholder="98765 43210 or you@gmail.com"/></Field>
    <Secret label="4-digit PIN" value={pin} onChange={setPin} placeholder="••••" length={4} maxLength={4}/>
    <button className="app-btn" disabled={busy} onClick={byPin}>{busy?'Checking…':'Log in with PIN'}</button>
    <p className="auth-fine">Forgot the PIN? Log in with your password or an OTP, then set a new one.</p>
   </>}
   {tab==='password'&&<>
    <Field label="Email"><input value={email} onChange={e=>setEmail(e.target.value)} inputMode="email" autoComplete="email" placeholder="you@gmail.com"/></Field>
    <Secret label="Password" value={pw} onChange={setPw} placeholder="Your password"/>
    <button className="app-btn" disabled={busy} onClick={byPassword}>{busy?'Checking…':'Log in with password'}</button>
    <button className="auth-link" disabled={busy} onClick={reset}>Forgot password?</button>
   </>}
   {tab==='otp'&&<>
    <p className="auth-lead">Log in with a one-time code on your Gmail or WhatsApp. No password needed.</p>
    <Field label="Gmail address"><input value={email} onChange={e=>setEmail(e.target.value)} inputMode="email" autoComplete="email" placeholder="you@gmail.com"/></Field>
    <Field label="Mobile number"><PhoneField value={phone} onChange={setPhone} inputClassName="auth-input" plain/></Field>
    <Field label="Send my code on"><select value={channel} onChange={e=>setChannel(e.target.value as any)} className="auth-select"><option value="gmail">Gmail OTP (free) — default</option><option value="whatsapp">WhatsApp OTP — on my mobile</option></select></Field>
    <button className="app-btn" disabled={busy} onClick={sendCode}>{busy?'Sending…':'Send me a code'}</button>
   </>}
   {err&&<p role="alert" className="auth-err">{err}</p>}
   {msg&&<p role="status" className="auth-ok"><Check size={14}/> {msg}</p>}
  </div>
 </div>;
}
