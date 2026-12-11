import React,{useEffect,useState} from 'react';
import {customerSetPassword,customerPinSet,customerPinLogin,customerPinStatus,customerAuth,watchCustomerIdentity} from './customerIdentity';

// 4-digit PIN sign-in for returning customers. Same server and same rules as the
// UDECS for You app: 5 wrong tries locks 15 minutes, 10 switches the PIN off and
// it is reset with a new code. The PIN cannot change the address or payment.
export function CustomerPinLogin(){
 const [ident,setIdent]=useState(''),[pin,setPin]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const submit=async()=>{
  setBusy(true);setError('');
  try{
   const looksMail=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ident.trim());
   await customerPinLogin(looksMail?{email:ident.trim()}:{phone:ident.trim()},pin);
  }catch(err){setError(err instanceof Error?err.message:'That PIN did not match. Use an OTP to log in and reset it.')}
  finally{setBusy(false)}
 };
 return <section className="customer-stage">
  <h2>3. Log in with your 4-digit PIN</h2>
  <p>For returning customers. No code needed.</p>
  <label>Mobile number or email<input maxLength={120} autoComplete="username" value={ident} onChange={e=>setIdent(e.target.value)} placeholder="+919876543210 or you@example.com"/></label>
  <label>4-digit PIN<input inputMode="numeric" type="password" maxLength={4} autoComplete="current-password" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))} placeholder="••••"/></label>
  <button type="button" onClick={()=>submit()} disabled={busy||pin.length!==4||!ident.trim()}>{busy?'Checking...':'Log in with PIN'}</button>
  <p className="text-xs">5 wrong tries locks the PIN for 15 minutes. 10 wrong tries switches it off, and you reset it with a new code.</p>
  {error&&<p role="alert">{error}</p>}
 </section>;
}

// Shown right after a first sign-in: set your own password, then the PIN.
// Both can be skipped and done later from the same place.
export function CustomerSecuritySetup(){
 // Only for an account that still has no password of its own, and only until the
 // customer sets one or dismisses the prompt for this session.
 const forced=()=>typeof window!=='undefined'&&window.location.hash==='#setup';
 const [me,setMe]=useState<string|null>(customerAuth.currentUser?.uid||null);
 useEffect(()=>watchCustomerIdentity(u=>setMe(u?.uid||null)),[]);
 const [hidden,setHidden]=useState(()=>{
  if(forced())return false;
  const u=customerAuth.currentUser;
  if(!u)return true;
  if(u.providerData.some(p=>p.providerId==='password'))return true;
  return sessionStorage.getItem('udecs-security-prompt')==='skip';
 });
 useEffect(()=>{
  if(forced()){setHidden(false);return}
  if(!me){setHidden(true);return}
  if(sessionStorage.getItem('udecs-security-prompt')==='skip'){setHidden(true);return}
  let live=true;
  (async()=>{
   const {hasPin}=await customerPinStatus();
   if(!live)return;
   const u=customerAuth.currentUser;
   const hasPassword=!!u&&u.providerData.some(p=>p.providerId==='password');
   setHidden(hasPin&&hasPassword);
  })();
  return ()=>{live=false};
 },[me]);
 const [step,setStep]=useState<'password'|'pin'|'done'>('password');
 const [pw,setPw]=useState(''),[pw2,setPw2]=useState(''),[pin,setPin]=useState(''),[pin2,setPin2]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[note,setNote]=useState(''),[pwSaved,setPwSaved]=useState(false);
 const savePassword=async()=>{
  setError('');setNote('');
  if(pw.length<8)return setError('Use at least 8 characters.');
  if(!/[A-Za-z]/.test(pw)||!/[0-9]/.test(pw))return setError('Use at least one letter and one number.');
  if(pw!==pw2)return setError('The two passwords are not the same.');
  setBusy(true);
  try{await customerSetPassword(pw);setPwSaved(true);setStep('pin')}
  catch(err:any){setError(err?.code==='auth/requires-recent-login'?'Log in with a fresh code, then set the password.':(err instanceof Error?err.message:'The password could not be saved.'))}
  finally{setBusy(false)}
 };
 const savePin=async(skip=false)=>{
  setError('');setNote('');
  if(skip){setStep('done');return}
  if(pin.length!==4)return setError('Enter 4 digits.');
  if(pin!==pin2)return setError('The two PINs are not the same.');
  setBusy(true);
  try{await customerPinSet(pin);setNote(pwSaved?'Password and PIN saved. Use either one next time.':'PIN saved. You can add a password from this page anytime.');setStep('done')}
  catch(err){setError(err instanceof Error?err.message:'The PIN could not be saved.')}
  finally{setBusy(false)}
 };
 if(hidden||!me)return null;
 if(step==='done')return <section className="customer-stage"><h2>Sign-in is ready</h2>
  <p>{note||'You can set a password and a PIN later from this page.'}</p></section>;
 return <section className="customer-stage">
  <h2>{step==='password'?'Set your password':'Set your 4-digit PIN'}</h2>
  <p>{step==='password'
   ?'Your account is ready. Set a password now - you will use it, or your PIN, to log in next time.'
   :'Log in next time with just these four digits. Keep it to yourself.'}</p>
  {step==='password'?<>
   <label>Password<input type="password" autoComplete="new-password" maxLength={128} value={pw} onChange={e=>setPw(e.target.value)} placeholder="At least 8 characters"/></label>
   <label>Repeat password<input type="password" autoComplete="new-password" maxLength={128} value={pw2} onChange={e=>setPw2(e.target.value)} placeholder="Type it again"/></label>
   <p className="text-xs">8 characters or more, with at least one letter and one number.</p>
   <div className="customer-entry-buttons">
    <button type="button" disabled={busy} onClick={savePassword}>{busy?'Saving...':'Save password and continue'}</button>
    <button type="button" disabled={busy} onClick={()=>{sessionStorage.setItem('udecs-security-prompt','skip');setStep('pin');setError('')}}>Skip for now</button>
   </div>
  </>:<>
   <label>PIN<input inputMode="numeric" type="password" maxLength={4} autoComplete="new-password" value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))} placeholder="••••"/></label>
   <label>Repeat PIN<input inputMode="numeric" type="password" maxLength={4} autoComplete="new-password" value={pin2} onChange={e=>setPin2(e.target.value.replace(/\D/g,''))} placeholder="••••"/></label>
   <p className="text-xs">5 wrong tries locks the PIN for 15 minutes. 10 wrong tries switches it off, and you reset it with a new code. The PIN cannot change your delivery address or payment details.</p>
   <div className="customer-entry-buttons">
    <button type="button" disabled={busy||pin.length!==4||pin2.length!==4} onClick={()=>savePin(false)}>{busy?'Saving...':'Save PIN'}</button>
    <button type="button" disabled={busy} onClick={()=>savePin(true)}>Set the PIN later</button>
   </div>
  </>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}

export function signedInUid(){return customerAuth.currentUser?.uid||null}
