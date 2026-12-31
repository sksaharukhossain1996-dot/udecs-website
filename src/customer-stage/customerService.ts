import {EXTRA_LIVE,extraToDoc,readExtra,validateExtra,type CustomerExtra} from './customerExtra';
import {validateCustomerContact,validateCustomerPhoneContact} from './customerValidation';
import {customerAuth as auth,customerDb as db} from './customerIdentity';
export {customerSignIn} from './customerIdentity';
import {doc,setDoc,getDocFromServer,serverTimestamp} from 'firebase/firestore';
import {customerWrite} from './customerApi';
export type CustomerContact={name:string;phone:string;email:string;source:'mysa';phoneVerified:boolean;noticeVersion:'customer-profile-v2';gender:string;address:string;extra?:CustomerExtra};
export async function saveCustomerContact(name:string,phone:string,gender:string,address:string,extra?:CustomerExtra){
 const user=auth.currentUser;
 let contact:CustomerContact;
 if(user?.emailVerified&&user.email){
  contact=validateCustomerContact(name,phone,user.email,gender,address);
 }else if(user?.phoneNumber){
  // Phone-OTP session: the verified number comes from the token, not the form.
  contact=validateCustomerPhoneContact(name,user.phoneNumber,gender,address);
 }else{
  throw new Error('Sign in with your verified email or mobile OTP first.');
 }
 const cleanExtra=EXTRA_LIVE&&extra?validateExtra(extra):null;
 // Profile writes go through the order service; null means use the old direct path.
 const viaWorker=await customerWrite<{profile:any}>('/api/customer/profile-save',{name:contact.name,phone:contact.phone,gender:contact.gender,address:contact.address,...(cleanExtra?{extra:cleanExtra}:{})});
 if(viaWorker?.profile){
  const p=viaWorker.profile;
  if(p.name!==contact.name||p.phone!==contact.phone||p.address!==contact.address||p.gender!==contact.gender)throw new Error('Save could not be confirmed. Please check your details before trying again.');
  return contact;
 }
 const ref=doc(db,'customers',user.uid);
 const doc0:Record<string,unknown>={...contact,...(cleanExtra?extraToDoc(cleanExtra):{})};
 // Keep the shopping data already saved on this record: a profile save must not wipe it.
 const keep:Record<string,unknown>={};
 try{
  const current=await getDocFromServer(ref);
  if(current.exists()){
   const saved:any=current.data();
   if(typeof saved?.cartJson==='string')keep.cartJson=saved.cartJson;
   if(typeof saved?.wishlistJson==='string')keep.wishlistJson=saved.wishlistJson;
  }
 }catch{}
 await setDoc(ref,{...doc0,...keep,updatedAt:serverTimestamp()});
 if(auth.currentUser?.uid!==user.uid)throw new Error('Account changed. Sign in again before continuing.');
 const saved=await getDocFromServer(ref);
 if(auth.currentUser?.uid!==user.uid)throw new Error('Account changed. Sign in again before continuing.');
 if(!saved.exists()||Object.entries(doc0).some(([k,v])=>JSON.stringify(saved.data()?.[k])!==JSON.stringify(v)))throw new Error('Save could not be confirmed. Please check your details before trying again.');
 return contact;
}

export type CustomerProfileDraft={name:string;phone:string;email:string;gender:string;address:string;extra?:CustomerExtra;warning:string};

// Reads the saved record without judging where it was written. Records arrive from the
// customer portal, the admin panel and the order service, so provenance is not a reason to
// reject one; only the identity that owns the record is checked. Anything unusable in the
// saved values is returned as a warning naming the field, so the form stays editable and the
// customer can correct it and save instead of being locked out.
export async function readCustomerProfile(uid:string):Promise<CustomerProfileDraft|null>{
 const user=auth.currentUser;
 const isEmailUser=!!(user?.emailVerified&&user.email);
 const isPhoneUser=!!(!isEmailUser&&user?.phoneNumber);
 if(!user||user.uid!==uid||(!isEmailUser&&!isPhoneUser))throw new Error('Sign in with your verified email or mobile OTP first.');
 const snapshot=await getDocFromServer(doc(db,'customers',uid));
 if(auth.currentUser?.uid!==uid)throw new Error('Account changed. Sign in again before continuing.');
 if(!snapshot.exists())return null;
 const data:any=snapshot.data()||{};
 if(data.deleted===true)throw new Error('These saved details are archived. Contact UDECS support to restore them.');
 const savedEmail=String(data.email??'').trim(),savedPhone=String(data.phone??'').trim();
 const email=isEmailUser?user.email!:'';
 const phone=isPhoneUser?user.phoneNumber!:(savedPhone||'');
 const name=String(data.name??'').trim();
 const gender=String(data.gender??'prefer_not_to_say');
 const address=String(data.address??'').trim();
 let warning='';
 if(isEmailUser&&savedEmail&&savedEmail.toLowerCase()!==email.toLowerCase())
  warning='The saved email '+savedEmail+' is not the email you signed in with ('+email+'). We kept the signed-in email; press Save to update the record.';
 if(name.length<2)warning=warning||'Your saved name is missing. Enter your name and save.';
 else if(!/^\+?[0-9]{7,15}$/.test(phone))warning=warning||'Your saved phone number is missing or not valid. Enter a phone number with country code and save.';
 else if(address.length<5)warning=warning||'Your saved address is incomplete. Enter your full address and save.';
 return {name,phone,email,gender,address,extra:readExtra(data),warning};
}

export async function getCustomerContact(uid:string):Promise<CustomerContact|null>{
 const draft=await readCustomerProfile(uid);
 if(!draft)return null;
 const user=auth.currentUser!;
 if(user.emailVerified&&user.email)
  return {...validateCustomerContact(draft.name,draft.phone,draft.email,draft.gender,draft.address),extra:draft.extra};
 return {...validateCustomerPhoneContact(draft.name,draft.phone,draft.gender,draft.address),extra:draft.extra};
}
