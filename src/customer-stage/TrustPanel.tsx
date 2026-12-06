import React from'react';
export function TrustPanel({compact=false}:{compact?:boolean}){
 const items=[
  ['Secure payment page','UDECS Pay opens a secure payment page on pay.udecs.store. Pay by UPI, card or net banking, with payment confirmation and a receipt. Cash on Delivery is also available.'],
  ['Card details not stored by UDECS','Card and UPI details are entered on the payment page. UDECS does not keep them on this website or in your profile.'],
  ['Your data stays private','Your saved details are visible only to you and UDECS\'s approved owner logins. We do not sell your data or share it with other businesses.'],
  ['Strong sign-in','Sign in with Google, a mobile OTP or your own password. Log out any time from the menu.'],
 ];
 return <section className={'utrust'+(compact?' utrust-compact':'')} aria-labelledby="utrust-h"><h3 id="utrust-h">Safe shopping with UDECS</h3><ul>{items.map(([t,d])=><li key={t}><span className="utrust-tick" aria-hidden>✔</span><div><strong>{t}</strong>{!compact&&<p>{d}</p>}</div></li>)}</ul></section>;
}
