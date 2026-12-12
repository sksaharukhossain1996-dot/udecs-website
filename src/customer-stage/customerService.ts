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

export async function getCustomerContact(uid:string):Promise<CustomerContact|null>{
 const user=auth.currentUser;
 const isEmailUser=!!(user?.emailVerified&&user.email);
 const isPhoneUser=!!(!isEmailUser&&user?.phoneNumber);
 if(!user||user.uid!==uid||(!isEmailUser&&!isPhoneUser))throw new Error('Sign in with your verified email or mobile OTP first.');
 const snapshot=await getDocFromServer(doc(db,'customers',uid));
 if(auth.currentUser?.uid!==uid)throw new Error('Account changed. Sign in again before continuing.');
 if(!snapshot.exists())return null;
 const data=snapshot.data();
 if(data.source!=='mysa'||data.noticeVersion!=='customer-profile-v2')throw new Error('Saved customer details could not be verified. Please review your details.');
 if(isEmailUser){
  if(data.email!==user.email||data.phoneVerified!==false)throw new Error('Saved customer details could not be verified. Please review your details.');
  return {...validateCustomerContact(data.name,data.phone,data.email,data.gender,data.address),extra:readExtra(data)};
 }
 if(data.email!==''||data.phone!==user.phoneNumber||data.phoneVerified!==true)throw new Error('Saved customer details could not be verified. Please review your details.');
 return {...validateCustomerPhoneContact(data.name,data.phone,data.gender,data.address),extra:readExtra(data)};
}
