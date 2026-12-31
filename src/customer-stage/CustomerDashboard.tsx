import{TrustPanel}from'./TrustPanel';
import{CustomerAccountExtras}from'./CustomerAccountExtras';
import{EXTRA_LIVE,LANGUAGES,PAY_OPTIONS}from'./customerExtra';
import React,{useEffect,useState} from 'react';
import {customerAuth,customerSignOut} from './customerIdentity';
import {getCustomerContact,type CustomerContact} from './customerService';
import {parseAddresses,legacyAddress} from './customerAddresses';
import './customer-dashboard.css';
const avatarKey=(uid:string)=>'udecs-avatar-'+uid;
// Resize to 128x128 JPEG (about 5-8 KB) and keep it on this device. Free, no server storage.
async function resizeAvatar(file:File):Promise<string>{
 if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw Error('Choose a JPG, PNG or WebP photo.');
 if(file.size>8*1024*1024)throw Error('Photo is too large. Choose one under 8 MB.');
 const url=URL.createObjectURL(file);
 try{const img=await new Promise<HTMLImageElement>((res,rej)=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>rej(Error('Could not read this photo.'));i.src=url});
  const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d')!;const m=Math.min(img.width,img.height);x.drawImage(img,(img.width-m)/2,(img.height-m)/2,m,m,0,0,128,128);
  return c.toDataURL('image/jpeg',0.82);}finally{URL.revokeObjectURL(url)}
}
const initials=(n:string)=>n.trim().split(/\s+/).slice(0,2).map(w=>w[0]?.toUpperCase()||'').join('')||'U';
const maskPhone=(p:string)=>p.length>6?p.slice(0,3)+' '+'\u2022'.repeat(Math.max(3,p.length-7))+' '+p.slice(-4):p;
export function CustomerDashboard({uid,onEdit,children}:{uid:string;onEdit:()=>void;children?:React.ReactNode}){
 const [c,setC]=useState<CustomerContact|null>(null),[err,setErr]=useState(''),[busy,setBusy]=useState(false);
 const [menu,setMenu]=useState(false);
 const go=(id:string)=>{setMenu(false);document.getElementById(id)?.scrollIntoView({behavior:'smooth',block:'start'});};
 const [photo,setPhoto]=useState<string>(()=>{try{return localStorage.getItem(avatarKey(uid))||''}catch{return ''}});
 const onPhoto=async(e:React.ChangeEvent<HTMLInputElement>)=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;setErr('');try{const d=await resizeAvatar(f);localStorage.setItem(avatarKey(uid),d);setPhoto(d);}catch(er){setErr(er instanceof Error?er.message:'Photo could not be saved.');}};
 const removePhoto=()=>{try{localStorage.removeItem(avatarKey(uid))}catch{}setPhoto('');};
 useEffect(()=>{let alive=true;getCustomerContact(uid).then(v=>{if(alive)setC(v)}).catch(e=>{if(alive)setErr(e instanceof Error?e.message:'Your saved details could not be loaded. Please refresh.')});return()=>{alive=false}},[uid]);
 const user=customerAuth.currentUser;
 const method=user?.providerData.some(p=>p.providerId==='google.com')?'Google':user?.providerData.some(p=>p.providerId==='password')?'Email and password':user?.phoneNumber?'Mobile OTP':'Email link';
 const list=c?parseAddresses(c.address):[];const legacy=c?legacyAddress(c.address):'';
 return <div className="udash" data-testid="customer-dashboard">
  <img className="udash-logo" src="/udecs-cart-logo.jpg" alt="UDECS" width="56" height="56"/>
  <div className="udash-nav"><button type="button" className="udash-burger" aria-label="Open menu" aria-expanded={menu} aria-controls="udash-drawer" onClick={()=>setMenu(m=>!m)}><span/><span/><span/></button><span className="udash-nav-title">My account</span>
  {menu&&<><div className="udash-scrim" onClick={()=>setMenu(false)}/><nav id="udash-drawer" className="udash-drawer" aria-label="Account menu"><button type="button" onClick={()=>go('udash-profile')}>Profile</button><button type="button" onClick={()=>go('udash-addr')}>Saved addresses</button><button type="button" onClick={()=>go('udash-orders')}>Your orders</button><button type="button" onClick={()=>go('udash-wish')}>Wishlist</button>{EXTRA_LIVE&&<button type="button" onClick={()=>go('udash-prefs')}>Preferences</button>}<button type="button" onClick={()=>go('udash-account')}>Your data and account</button><button type="button" onClick={()=>{setMenu(false);onEdit();}}>Edit details</button><a href="/">Back to store</a><button type="button" className="udash-out" onClick={async()=>{setMenu(false);try{await customerSignOut();}catch{}}}>Log out</button></nav></>}</div>
  <section className="udash-hero"><div className="udash-avatar-wrap"><div className="udash-avatar" aria-hidden>{photo||user?.photoURL?<img src={photo||user!.photoURL!} alt="" referrerPolicy="no-referrer"/>:(c?initials(c.name):'U')}</div><label className="udash-photo-btn" title="Change photo"><input type="file" accept="image/jpeg,image/png,image/webp" onChange={onPhoto} aria-label="Change profile photo"/>Change photo</label>{photo&&<button type="button" className="udash-photo-rm" onClick={removePhoto}>Remove</button>}</div>
   <div className="udash-hero-text"><p className="udash-eyebrow">YOUR UDECS ACCOUNT</p><h2>{c?`Welcome back, ${c.name.split(' ')[0]}`:'Your dashboard'}</h2><p className="udash-sub">Your details are saved. You never have to type them again at checkout.</p></div>
   <div className="udash-hero-actions"><button type="button" className="udash-btn" onClick={onEdit}>Edit details</button><button type="button" className="udash-btn udash-ghost" disabled={busy} onClick={async()=>{setBusy(true);try{await customerSignOut();}finally{setBusy(false)}}}>Log out</button></div></section>
  {err&&<p role="alert" className="udash-err">{err}</p>}
  <div className="udash-grid">
   <section className="udash-card" aria-labelledby="udash-profile"><h3 id="udash-profile">Profile</h3>
    <dl className="udash-dl"><div><dt>Name</dt><dd>{c?.name||'\u2014'}</dd></div><div><dt>Email</dt><dd>{user?.email||c?.email||'\u2014'}</dd></div><div><dt>Mobile</dt><dd>{c?(c.phone?maskPhone(c.phone):'\u2014'):'\u2014'}</dd></div>{EXTRA_LIVE&&<><div><dt>Date of birth</dt><dd>{c?.extra?.dob||'\u2014'}</dd></div><div><dt>Communication language</dt><dd>{LANGUAGES.find(l=>l[0]===c?.extra?.commLanguage)?.[1]||'English'}</dd></div><div><dt>Alternate phone</dt><dd>{c?.extra?.altPhone||'\u2014'}</dd></div><div><dt>GST number</dt><dd>{c?.extra?.gstin||'Optional, not added'}</dd></div><div><dt>Preferred payment</dt><dd>{PAY_OPTIONS.find(o=>o[0]===c?.extra?.payPref)?.[1]||'\u2014'}</dd></div></>}<div><dt>Signed in with</dt><dd>{method}</dd></div></dl></section>
   <section className="udash-card udash-wide" aria-labelledby="udash-addr"><div className="udash-card-head"><h3 id="udash-addr">Saved addresses</h3><button type="button" className="udash-link" onClick={onEdit}>Add or edit</button></div>
    <div className="udash-addrs">{list.map((a,i)=><article key={i} className={'udash-addr'+(i===0?' is-default':'')}><div className="udash-addr-top"><span className="udash-chip">{a.label}</span>{i===0&&<span className="udash-default">{'\u2714'} Default</span>}</div><p>{a.street}</p><p className="udash-muted">{a.city}, {a.state} - {a.pincode}</p></article>)}
     {!list.length&&legacy&&<article className="udash-addr is-default"><div className="udash-addr-top"><span className="udash-chip">Saved</span><span className="udash-default">{'\u2714'} Default</span></div><p>{legacy}</p></article>}
     {c&&!list.length&&!legacy&&<p className="udash-muted">No address saved yet.</p>}</div></section>
  </div>
  <section className="udash-card"><TrustPanel/></section>
  <CustomerAccountExtras c={c} uid={uid} onSaved={setC}/>
  <section className="udash-card udash-orders" aria-labelledby="udash-orders"><h3 id="udash-orders">Your orders</h3>{children}</section>
 </div>;
}
