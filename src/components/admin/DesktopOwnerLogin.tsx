import React,{useState} from 'react';
import {signInWithEmailAndPassword,signOut} from 'firebase/auth';
import {auth} from '../../firebase/config';
import {ADMIN_EMAILS} from '../../firebase/firestoreService';
import {BackButton} from '../../navigation/ManagementBack';

const ADMIN='ecommerceunickdigital@gmail.com';
const FOUNDER='sksaharukhossain1996@gmail.com';

/** Owner sign-in used by the Android and Windows Management apps (owner email + app password). */
export function DesktopOwnerLogin({onBack}:{onBack:()=>void}){
  const [email,setEmail]=useState(ADMIN);
  const [pw,setPw]=useState('');
  const [busy,setBusy]=useState(false);
  const [err,setErr]=useState('');
  async function submit(e:React.FormEvent){
    e.preventDefault();setErr('');
    const n=email.trim().toLowerCase();
    if(!ADMIN_EMAILS.includes(n)){setErr('Use your authorized UDECS owner email.');setPw('');return;}
    setBusy(true);
    try{
      const r=await signInWithEmailAndPassword(auth,n,pw);
      setPw('');
      if(!r.user.emailVerified||!ADMIN_EMAILS.includes((r.user.email||'').toLowerCase())){await signOut(auth);throw Error('Owner email verification required.');}
    }catch{setPw('');setErr('Sign-in could not be confirmed. Check your owner email, app password and internet connection. This is not your Gmail password.');}
    finally{setBusy(false);}
  }
  return (
    <div className="desktop-login fixed inset-0 z-50 flex items-center justify-center p-5">
      <form className="desktop-glass rounded-2xl p-6 sm:p-8 w-full max-w-md space-y-5 text-[#0F1913]" onSubmit={submit}>
        <BackButton onClick={onBack} label="Back to management entry"/>
        <div className="text-center">
          <img src="./UDECS_Logo_Premium_Transparent-v2.png" alt="Original UDECS logo" className="desktop-login-logo"/>
          <h1 className="text-2xl font-bold">{(typeof window !== 'undefined' && (window as any).__UDECS_EXPORT_ENTRY__ === true) ? 'UDECS Export Import' : 'UDECS Management'}</h1>
          <p className="text-sm mt-2">{(typeof window !== 'undefined' && (window as any).__UDECS_EXPORT_ENTRY__ === true) ? 'Export Import · owner sign-in' : 'Laptop Management · owner sign-in'}</p>
        </div>
        <p className="text-sm">Your app password is separate from Gmail. Cloud records stay in Firebase. Internet is required.</p>
        {err&&<p role="alert" className="p-3 rounded bg-red-50 text-red-800 text-sm">{err}</p>}
        <label className="block text-sm">Login role
          <select className="biz-input mt-1" value={email} disabled={busy} onChange={e=>{setEmail(e.target.value);setPw('');setErr('');}}>
            <option value={ADMIN}>Admin</option><option value={FOUNDER}>Founder/HR</option>
          </select></label>
        <label className="block text-sm">Owner login ID
          <input className="biz-input mt-1" type="email" autoComplete="username" required value={email} readOnly placeholder="Your owner email"/></label>
        <label className="block text-sm">App password
          <input className="biz-input mt-1" type="password" autoComplete="current-password" required value={pw} disabled={busy} onChange={e=>setPw(e.target.value)}/></label>
        <button className="biz-btn w-full" disabled={busy}>{busy?'Signing in...':((typeof window !== 'undefined' && (window as any).__UDECS_EXPORT_ENTRY__ === true)?'Sign in to Export Import':'Sign in to Management')}</button>
      </form>
    </div>
  );
}
