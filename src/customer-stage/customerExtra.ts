// Extra profile fields. Saved only when the Firestore rules allow these keys (VITE_EXTRA_FIELDS=1 at build).
// Unset means ON, which is how production has shipped since the flag lived in
// .env.production. Set VITE_EXTRA_FIELDS to anything other than '1' to turn the
// extra fields off in a build.
const EXTRA_FLAG=(import.meta as any).env?.VITE_EXTRA_FIELDS;
export const EXTRA_LIVE=EXTRA_FLAG===undefined||EXTRA_FLAG==='1';
export const LANGUAGES:[string,string][]=[['english','English'],['hindi','Hindi'],['bengali','Bengali'],['marathi','Marathi'],['telugu','Telugu'],['tamil','Tamil'],['gujarati','Gujarati'],['urdu','Urdu'],['kannada','Kannada'],['odia','Odia'],['malayalam','Malayalam'],['punjabi','Punjabi'],['assamese','Assamese']];
export const PAY_OPTIONS:[string,string][]=[['payu','PayU online (card, UPI, net banking)'],['upi','UPI direct (QR)'],['cod','Cash on Delivery']];
export type Notify={whatsapp:boolean;sms:boolean;email:boolean};
export type CustomerExtra={dob:string;commLanguage:string;altPhone:string;landmark:string;gstin:string;payPref:string;notify:Notify};
export const emptyExtra=():CustomerExtra=>({dob:'',commLanguage:'english',altPhone:'',landmark:'',gstin:'',payPref:'payu',notify:{whatsapp:true,sms:true,email:true}});
const GSTIN=/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
export function validateExtra(x:CustomerExtra):CustomerExtra{
 const o:CustomerExtra={...x,gstin:x.gstin.trim().toUpperCase(),altPhone:x.altPhone.replace(/[\s-]/g,''),landmark:x.landmark.trim(),dob:x.dob.trim()};
 if(o.dob){if(!/^\d{4}-\d{2}-\d{2}$/.test(o.dob)||isNaN(Date.parse(o.dob)))throw Error('Enter a valid date of birth.');const d=new Date(o.dob);const now=new Date();if(d>now||d.getFullYear()<1900)throw Error('Enter a valid date of birth.');}
 if(o.altPhone&&!/^\+?[0-9]{7,15}$/.test(o.altPhone))throw Error('Alternate phone must be 7 to 15 digits.');
 if(o.landmark.length>120)throw Error('Landmark is too long.');
 if(o.gstin&&!GSTIN.test(o.gstin))throw Error('GST number looks wrong. Leave it empty if you do not have one.');
 if(!LANGUAGES.some(l=>l[0]===o.commLanguage))o.commLanguage='english';
 if(!PAY_OPTIONS.some(p=>p[0]===o.payPref))o.payPref='payu';
 return o;
}
export function readExtra(d:any):CustomerExtra{
 const e=emptyExtra();const s=(v:any)=>typeof v==='string'?v:'';
 e.dob=s(d?.dob);e.altPhone=s(d?.altPhone);e.landmark=s(d?.landmark);e.gstin=s(d?.gstin);
 if(LANGUAGES.some(l=>l[0]===d?.commLanguage))e.commLanguage=d.commLanguage;
 if(PAY_OPTIONS.some(p=>p[0]===d?.payPref))e.payPref=d.payPref;
 if(d?.notify&&typeof d.notify==='object')e.notify={whatsapp:d.notify.whatsapp!==false,sms:d.notify.sms!==false,email:d.notify.email!==false};
 return e;
}
// Only non-empty optional keys are written, so records without extras stay valid under the old rules too.
export function extraToDoc(x:CustomerExtra):Record<string,unknown>{
 const o:Record<string,unknown>={commLanguage:x.commLanguage,payPref:x.payPref,notify:{email:x.notify.email,sms:x.notify.sms,whatsapp:x.notify.whatsapp}};
 if(x.dob)o.dob=x.dob;if(x.altPhone)o.altPhone=x.altPhone;if(x.landmark)o.landmark=x.landmark;if(x.gstin)o.gstin=x.gstin;
 return o;
}
