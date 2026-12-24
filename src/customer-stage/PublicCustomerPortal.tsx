import{B2bRegistration}from'./B2bRegistration';
import React,{useState,useEffect}from'react';
import{CustomerIntake}from'./CustomerIntake';
import{CustomerPinLogin,CustomerSecuritySetup}from'./CustomerPin';
import{watchCustomerIdentity}from'./customerIdentity';
import'./customer-stage.css';
import'./customer-ivory.css';
import'./customer-skyblue.css';
import{MyOrders}from'./MyOrders';
import{TrustPanel}from'./TrustPanel';
import{CustomerDashboard}from'./CustomerDashboard';
import{customerOrderClient,ORDER_SERVICE_ORIGIN}from'./orderRuntime';
import{BrandLogo}from'../components/common/BrandLogo';

export function PublicCustomerPortal(){
  const[saved,setSaved]=useState(false);
  const[mode,setMode]=useState<'retail'|'b2b'>('retail');
  const[reviewExisting,setReviewExisting]=useState(false);
  const[uid,setUid]=useState<string|null>(null);
  useEffect(()=>watchCustomerIdentity(u=>{setSaved(false);setReviewExisting(false);setUid(u?.uid||null)}),[]);
  return(
    <div className="ivory-customer udecs-customer-portal min-h-screen bg-[#EEF0E7] text-[#0F1913] font-sans flex flex-col">
      <header className="sticky top-0 z-40 bg-[#EEF0E7]/95 backdrop-blur-md border-b border-[#CBCFB9]">
        <div className="max-w-3xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <a href="/" aria-label="UDECS store home" className="flex items-center">
            <BrandLogo size="sm"/>
          </a>
          <a href="/" className="text-xs font-semibold text-[#3C6656] hover:text-[#0F1913] transition-colors">
            &larr; Back to store
          </a>
        </div>
      </header>
      <main className="portal-layout"><div className="portal-intro"><img className="portal-brand" src="/UDECS_Logo_Premium_Transparent-v2.png" alt="UDECS Commerce Solutions"/><p className="portal-eyebrow">YOUR UDECS ACCOUNT</p>
        <h1 className="text-2xl font-bold mt-2">Customer sign in</h1>
        <p className="text-sm text-[#565F52] mt-1 mb-2">Sign in, save your delivery details and see your orders.</p><p className="portal-separation">Sign in with Google, mobile OTP, email link or your own password. Staff sign-in is separate.</p><TrustPanel compact/></div><div className="portal-content">
        <CustomerSecuritySetup/>
        {!saved&&<div className="portal-mode" role="tablist" aria-label="Account type"><button type="button" role="tab" aria-selected={mode==='retail'} className={mode==='retail'?'on':''} onClick={()=>setMode('retail')}>Retail customer</button><button type="button" role="tab" aria-selected={mode==='b2b'} className={mode==='b2b'?'on':''} onClick={()=>setMode('b2b')}>Business / B2B (GSTIN)</button><p className="portal-mode-note">{mode==='retail'?'For personal orders: name, phone, email and delivery address. No GSTIN needed.':'For wholesale buyers: GSTIN and PAN are checked, then UDECS reviews the details.'}</p></div>}
        {saved&&uid?<CustomerDashboard uid={uid} onEdit={()=>{setReviewExisting(true);setSaved(false)}}>{ORDER_SERVICE_ORIGIN&&<MyOrders uid={uid} load={cursor=>customerOrderClient().mine(cursor)}/>}</CustomerDashboard>:<> <div hidden={mode!=='retail'}><CustomerIntake enabled googleFirst reviewExisting={reviewExisting} onSaved={()=>{setReviewExisting(false);setSaved(true)}}/>{!uid&&<CustomerPinLogin/>}</div></>}
        <div hidden={mode!=='b2b'}><B2bRegistration uid={uid}/></div>
        {!saved&&ORDER_SERVICE_ORIGIN&&<MyOrders uid={uid} load={cursor=>customerOrderClient().mine(cursor)}/>}
      </div></main>
      <footer className="w-full max-w-xl mx-auto p-4 text-center">
        <a href="/" className="text-xs font-semibold text-white hover:underline">&larr; Back to udecs.store</a>
      </footer>
    </div>
  );
}
