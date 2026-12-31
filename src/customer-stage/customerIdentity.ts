import {getApps,initializeApp} from 'firebase/app';
import {getAuth,setPersistence,browserSessionPersistence,GoogleAuthProvider,onAuthStateChanged,signInWithPopup,signOut,isSignInWithEmailLink,signInWithEmailLink,RecaptchaVerifier,signInWithPhoneNumber,type ConfirmationResult,createUserWithEmailAndPassword,signInWithEmailAndPassword,signInWithCustomToken,sendEmailVerification,sendPasswordResetEmail,updatePassword} from 'firebase/auth';
import {initializeFirestore} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
// Named client isolates customer sign-in from the existing staff listener/provider.
const name='udecs-customer-stage';
const app=getApps().find(a=>a.name===name)||initializeApp(firebaseConfig,name);
export const customerAuth=getAuth(app);
// Same long-polling fallback as the main store client: networks, WebViews and proxies that block
// Firestore's streaming channel otherwise leave the customer profile read failing with "client is offline".
export const customerDb=initializeFirestore(app,{experimentalAutoDetectLongPolling:true},(firebaseConfig as any).firestoreDatabaseId);
export async function customerSignIn(){
 await setPersistence(customerAuth,browserSessionPersistence);
 const provider=new GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
 return (await signInWithPopup(customerAuth,provider)).user;
}
export async function customerSignOut(){await signOut(customerAuth);}

// Tells the order service a new account exists so the WhatsApp and email welcome go
// out once. Safe on every sign-in: the server ignores accounts older than a day and
// never sends the same welcome twice.
async function claimWelcome(user:import('firebase/auth').User){
 try{const token=await user.getIdToken();await fetch(ORDER_ORIGIN+'/api/auth/welcome/claim',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:'{}'});}catch{}
}
export const watchCustomerIdentity=(callback:Parameters<typeof onAuthStateChanged>[1])=>onAuthStateChanged(customerAuth,async(u)=>{if(u){try{await u.reload();if(u.emailVerified)await u.getIdToken(true);}catch{}void claimWelcome(u);}(callback as (u:import('firebase/auth').User|null)=>void)(customerAuth.currentUser);});

export const isCustomerEmailLink=()=>isSignInWithEmailLink(customerAuth,window.location.href);
// The link mail is minted and sent by the order service (our own HTML through Resend),
// not by Firebase's default template. The Firebase link itself is still the credential,
// so signInWithEmailLink below verifies it exactly as before.
export async function sendCustomerEmailLink(email:string){
 const value=email.trim();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw Error('Enter your email address.');
 let payload:any={};
 try{
  const r=await fetch(ORDER_ORIGIN+'/api/auth/signin-mail',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:value})});
  payload=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(String(payload?.error||'Sign-in link could not be sent. Use the email code instead.'));
 }catch(e:any){
  if(e?.message&&/sign-in|email|link/i.test(e.message))throw e;
  throw Error('Sign-in link could not be sent. Check your connection, or use the email code instead.');
 }
 sessionStorage.setItem('udecs-email-link-address',value);
}
export async function completeCustomerEmailLink(email:string){
 if(!isCustomerEmailLink())throw Error('This is not a sign-in link.');
 await setPersistence(customerAuth,browserSessionPersistence);
 const result=await signInWithEmailLink(customerAuth,email.trim(),window.location.href);
 sessionStorage.removeItem('udecs-email-link-address');
 window.history.replaceState({},'',window.location.origin+'/?customer-portal=1');return result.user;
}

// Mobile OTP sign-in (Firebase Phone Auth). The verifier must live on a stable
// element; one pending confirmation at a time per page.
let phoneConfirmation:ConfirmationResult|null=null;
let phoneVerifier:RecaptchaVerifier|null=null;
export async function customerStartPhoneSignIn(phoneE164:string,containerId:string){
 const value=phoneE164.trim();
 if(!/^\+[1-9][0-9]{6,14}$/.test(value))throw Error('Enter your mobile number with country code, like +919876543210.');
 await setPersistence(customerAuth,browserSessionPersistence);
 if(phoneVerifier){try{phoneVerifier.clear();}catch{}}
 phoneVerifier=new RecaptchaVerifier(customerAuth,containerId,{size:'invisible'});
 phoneConfirmation=await signInWithPhoneNumber(customerAuth,value,phoneVerifier);
}
export async function customerConfirmPhoneCode(code:string){
 if(!phoneConfirmation)throw Error('Request the OTP first.');
 const value=code.trim();
 if(!/^[0-9]{6}$/.test(value))throw Error('Enter the 6-digit OTP.');
 const user=(await phoneConfirmation.confirm(value)).user;
 phoneConfirmation=null;
 return user;
}

// WhatsApp OTP sign-in: the order service sends the code on WhatsApp and returns
// a Firebase custom token after it verifies. No SMS and no reCAPTCHA involved.
const ORDER_ORIGIN='https://udecs-orders-api.sksaharukhossain1996.workers.dev';
export async function customerWhatsAppOtpStart(phoneE164:string){
 const value=phoneE164.trim();
 if(!/^\+[1-9][0-9]{6,14}$/.test(value))throw Error('Enter your mobile number with country code, like +919876543210.');
 const r=await fetch(ORDER_ORIGIN+'/api/auth/wa-otp/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone:value})});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(typeof d?.error==='string'?d.error:'OTP could not be sent. Try again.');
}
export async function customerWhatsAppOtpVerify(phoneE164:string,code:string,email?:string){
 const value=code.trim();
 if(!/^[0-9]{6}$/.test(value))throw Error('Enter the 6-digit OTP.');
 const r=await fetch(ORDER_ORIGIN+'/api/auth/wa-otp/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone:phoneE164.trim(),code:value,...(email&&email.trim()?{email:email.trim()}:{})})});
 const d=await r.json().catch(()=>({}));
 if(!r.ok||typeof d?.token!=='string')throw Error(typeof d?.error==='string'?d.error:'OTP did not match. Check the code and try again.');
 await setPersistence(customerAuth,browserSessionPersistence);
 return (await signInWithCustomToken(customerAuth,d.token)).user;
}

// Own-password sign-in (free). New accounts must verify their email before details can be saved.
const mailOk=(e:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
export async function customerPasswordSignUp(email:string,password:string){
 if(!mailOk(email))throw Error('Enter your email address.');
 if(password.length<8)throw Error('Password must be at least 8 characters.');
 await setPersistence(customerAuth,browserSessionPersistence);
 const cred=await createUserWithEmailAndPassword(customerAuth,email.trim(),password);
 await sendEmailVerification(cred.user);
 return cred.user;
}
export async function customerPasswordSignIn(email:string,password:string){
 if(!mailOk(email)||!password)throw Error('Enter your email and password.');
 await setPersistence(customerAuth,browserSessionPersistence);
 return (await signInWithEmailAndPassword(customerAuth,email.trim(),password)).user;
}
export async function customerSendPasswordReset(email:string){
 if(!mailOk(email))throw Error('Enter your email address first.');
 await sendPasswordResetEmail(customerAuth,email.trim());
}
export async function customerResendVerification(){
 const u=customerAuth.currentUser;if(!u)throw Error('Sign in first.');
 await sendEmailVerification(u);
}
export async function customerRefreshUser(){
 const u=customerAuth.currentUser;if(!u)throw Error('Sign in first.');
 await u.reload();await u.getIdToken(true);return u;
}

// Email OTP sign-in: the order service emails a 6-digit code from otp@udecs.store
// and returns a Firebase custom token after it verifies. Free, capped per day.
export async function customerEmailOtpStart(email:string,phone?:string,name?:string){
 const value=email.trim();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value))throw Error('Enter your email address.');
 const extra:Record<string,string>={};
 if(phone&&/^\+[1-9][0-9]{6,14}$/.test(phone.trim()))extra.phone=phone.trim();
 if(name&&name.trim())extra.name=name.trim().slice(0,60);
 const r=await fetch(ORDER_ORIGIN+'/api/auth/em-otp/start',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:value,...extra})});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(typeof d?.error==='string'?d.error:'The code could not be emailed. Try the WhatsApp code instead.');
}
export async function customerEmailOtpVerify(email:string,code:string){
 const value=code.trim();
 if(!/^[0-9]{6}$/.test(value))throw Error('Enter the 6-digit code.');
 const r=await fetch(ORDER_ORIGIN+'/api/auth/em-otp/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:email.trim(),code:value})});
 const d=await r.json().catch(()=>({}));
 if(!r.ok||typeof d?.token!=='string')throw Error(typeof d?.error==='string'?d.error:'That code did not match. Check the email and try again.');
 await setPersistence(customerAuth,browserSessionPersistence);
 const user=(await signInWithCustomToken(customerAuth,d.token)).user;
 return {user,isNew:d?.isNew===true,hasPin:d?.hasPin===true};
}
// 4-digit PIN for returning sign-in. Set after a verified sign-in, used later
// with the mobile number or the email. The server locks after wrong tries.
export async function customerPinSet(pin:string){
 const user=customerAuth.currentUser;
 if(!user)throw Error('Sign in first.');
 if(!/^[0-9]{4}$/.test(pin.trim()))throw Error('Choose a 4-digit PIN.');
 const token=await user.getIdToken();
 const r=await fetch(ORDER_ORIGIN+'/api/auth/pin/set',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({pin:pin.trim()})});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(typeof d?.error==='string'?d.error:'The PIN could not be saved.');
}
export async function customerPinLogin(who:{phone?:string;email?:string},pin:string){
 if(!/^[0-9]{4}$/.test(pin.trim()))throw Error('Enter your 4-digit PIN.');
 const r=await fetch(ORDER_ORIGIN+'/api/auth/pin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...(who.phone?{phone:who.phone.trim()}:{}),...(who.email?{email:who.email.trim()}:{}),pin:pin.trim()})});
 const d=await r.json().catch(()=>({}));
 if(!r.ok||typeof d?.token!=='string')throw Error(typeof d?.error==='string'?d.error:'That PIN did not match.');
 await setPersistence(customerAuth,browserSessionPersistence);
 return (await signInWithCustomToken(customerAuth,d.token)).user;
}

// Own password on an existing account, set right after the first sign-in.
export async function customerSetPassword(password:string){
 const user=customerAuth.currentUser;
 if(!user)throw Error('Sign in first.');
 if(password.length<8)throw Error('Use at least 8 characters.');
 if(!/[A-Za-z]/.test(password)||!/[0-9]/.test(password))throw Error('Use at least one letter and one number.');
 await updatePassword(user,password);
}

// Does this account already have a PIN? Used to decide whether to offer setup.
export async function customerPinStatus(){
 const user=customerAuth.currentUser;
 if(!user)return {hasPin:false};
 try{
  const token=await user.getIdToken();
  const r=await fetch(ORDER_ORIGIN+'/api/auth/pin/status',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:'{}'});
  const d=await r.json().catch(()=>({}));
  return {hasPin:d?.hasPin===true};
 }catch{return {hasPin:false}}
}
