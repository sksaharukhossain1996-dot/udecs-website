// Shopping data saved on the customer's own record so the Management software can
// show what a customer is carrying. Stored as size-capped JSON strings: the Firestore
// rules only have to check a string length, which keeps the rules simple and strict.
import {doc,setDoc,serverTimestamp} from 'firebase/firestore';
import {customerAuth,customerDb} from './customerIdentity';
import {EXTRA_LIVE} from './customerExtra';
import {customerWrite} from './customerApi';

export type CartLine={productId:string;name:string;quantity:number;price:number};
export type WishLine={productId:string;name:string};

const signedInCustomer=()=>{
  const u=customerAuth.currentUser;
  return EXTRA_LIVE&&u&&u.emailVerified?u:null;
};
let lastCartJson='',lastWishJson='';

function cleanCart(items:CartLine[]):CartLine[]{
  return (Array.isArray(items)?items:[]).filter(i=>i&&typeof i.productId==='string'&&i.productId.trim())
    .slice(0,30)
    .map(i=>({productId:i.productId.slice(0,120),name:String(i.name||'').slice(0,120),quantity:Math.max(1,Math.min(999,Math.round(Number(i.quantity)||1))),price:Math.round(Number(i.price||0)*100)/100}));
}
function cleanWish(items:WishLine[]):WishLine[]{
  return (Array.isArray(items)?items:[]).filter(i=>i&&typeof i.productId==='string'&&i.productId.trim())
    .slice(0,100)
    .map(i=>({productId:i.productId.slice(0,120),name:String(i.name||'').slice(0,120)}));
}

export async function syncCustomerCart(items:CartLine[]){
  const user=signedInCustomer();
  if(!user)return;
  const json=JSON.stringify(cleanCart(items));
  if(json===lastCartJson||json.length>3900)return;
  lastCartJson=json;
  try{
    const saved=await customerWrite('/api/customer/shopping-save',{cartJson:json});
    if(saved)return;
  }catch{lastCartJson='';return;}
  try{
    await setDoc(doc(customerDb,'customers',user.uid),{cartJson:json,updatedAt:serverTimestamp()},{merge:true});
  }catch{lastCartJson='';}
}

export async function syncCustomerWishlist(items:WishLine[]){
  const user=signedInCustomer();
  if(!user)return;
  const json=JSON.stringify(cleanWish(items));
  if(json===lastWishJson||json.length>3900)return;
  lastWishJson=json;
  try{
    const saved=await customerWrite('/api/customer/shopping-save',{wishlistJson:json});
    if(saved)return;
  }catch{lastWishJson='';return;}
  try{
    await setDoc(doc(customerDb,'customers',user.uid),{wishlistJson:json,updatedAt:serverTimestamp()},{merge:true});
  }catch{lastWishJson='';}
}

export function readCartJson(value:unknown):CartLine[]{
  try{
    const list=JSON.parse(String(value||'[]'));
    return Array.isArray(list)?cleanCart(list as CartLine[]):[];
  }catch{return[];}
}
export function readWishlistJson(value:unknown):WishLine[]{
  try{
    const list=JSON.parse(String(value||'[]'));
    return Array.isArray(list)?cleanWish(list as WishLine[]):[];
  }catch{return[];}
}
