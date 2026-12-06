import React,{useState} from 'react';
import {customerPasswordSignUp,customerPasswordSignIn,customerSendPasswordReset} from './customerIdentity';
const friendly=(err:any,mode:'signup'|'login')=>{
 const c=String(err?.code||'');
 if(c.includes('email-already-in-use'))return 'This email already has an account. Use Log in, or Forgot password.';
 if(c.includes('weak-password'))return 'Password must be at least 8 characters.';
 if(c.includes('invalid-email'))return 'Enter a valid email address.';
 if(c.includes('invalid-credential')||c.includes('wrong-password')||c.includes('user-not-found'))return 'Email or password is not correct. If you signed up with Google or a mobile OTP, use that instead.';
 if(c.includes('too-many-requests'))return 'Too many attempts. Please wait a few minutes and try again.';
 if(c.includes('network'))return 'Network problem. Please try again.';
 return err instanceof Error&&!c?err.message:(mode==='signup'?'Sign up did not finish. Please try again.':'Log in did not finish. Please try again.');
};
export function CustomerPasswordLogin(){
 const [mode,setMode]=useState<'login'|'signup'>('login');
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 const submit=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError('');setMessage('');
  try{if(mode==='signup'){await customerPasswordSignUp(email,password);setMessage('Account created. We sent a verification link to your email. Open it, then come back here.');}else{await customerPasswordSignIn(email,password);}}
  catch(err){setError(friendly(err,mode));}finally{setBusy(false)}};
 const reset=async()=>{setBusy(true);setError('');setMessage('');try{await customerSendPasswordReset(email);setMessage('Password reset link sent. Check your inbox and spam folder.');}catch(err){setError(friendly(err,'login'));}finally{setBusy(false)}};
 return <section className="customer-stage" id="udecs-password-login"><h2>{mode==='signup'?'Sign up with email and password':'Log in with email and password'}</h2>
 <p>Choose your own password. Your saved details come back when you log in again.</p>
 <div className="customer-entry-buttons"><button type="button" aria-pressed={mode==='signup'} onClick={()=>{setMode('signup');setError('');setMessage('')}}>Sign up</button><button type="button" aria-pressed={mode==='login'} onClick={()=>{setMode('login');setError('');setMessage('')}}>Log in</button></div>
 <form onSubmit={submit}><label>Email address<input required type="email" autoComplete="email" maxLength={120} value={email} onChange={e=>setEmail(e.target.value)}/></label>
 <label>Password{mode==='signup'?' (at least 8 characters)':''}<input required type="password" minLength={mode==='signup'?8:1} maxLength={128} autoComplete={mode==='signup'?'new-password':'current-password'} value={password} onChange={e=>setPassword(e.target.value)}/></label>
 <button disabled={busy}>{busy?'Please wait...':mode==='signup'?'Create account':'Log in'}</button>
 {mode==='login'&&<button type="button" disabled={busy} onClick={reset}>Forgot password</button>}</form>
 {message&&<p role="status">{message}</p>}{error&&<p role="alert">{error}</p>}</section>;
}
