import{useEffect,useState}from'react';
import{getDocFromServer,doc}from'firebase/firestore';
import{customerAuth,customerDb}from'./customerIdentity';
import{EXTRA_LIVE}from'./customerExtra';
import{syncCustomerWishlist,readWishlistJson}from'./customerShopping';
export type WishItem={id:string;name:string;at:number};
const KEY='udecs-wishlist-v1',EVT='udecs-wishlist-change';
export const readWishlist=():WishItem[]=>{try{const v=JSON.parse(localStorage.getItem(KEY)||'[]');return Array.isArray(v)?v.filter((x:any)=>x&&typeof x.id==='string').slice(0,200):[]}catch{return[]}};
const write=(l:WishItem[])=>{try{localStorage.setItem(KEY,JSON.stringify(l.slice(0,200)))}catch{}window.dispatchEvent(new Event(EVT));};
const liveUser=()=>{const u=customerAuth.currentUser;return EXTRA_LIVE&&u?.emailVerified?u:null;};
export function toggleWishlist(id:string,name:string){
 const l=readWishlist();const has=l.some(x=>x.id===id);
 const next=has?l.filter(x=>x.id!==id):[{id,name:name.slice(0,120),at:Date.now()},...l];
 write(next);
 const u=liveUser();
 // Saved on the customer's own record so the Management software can show it.
 if(u)void syncCustomerWishlist(next.map(x=>({productId:x.id,name:x.name})));
}
export async function mergeCloudWishlist(){
 const u=liveUser();if(!u)return;
 try{
  const snap=await getDocFromServer(doc(customerDb,'customers',u.uid));
  if(!snap.exists())return;
  const cloud=readWishlistJson(snap.data()?.wishlistJson).map(c=>({id:c.productId,name:c.name,at:Date.now()}));
  const l=readWishlist(),ids=new Set(l.map(x=>x.id));
  write([...l,...cloud.filter(c=>!ids.has(c.id))]);
 }catch{}
}
export function useWishlist(){
 const[l,setL]=useState<WishItem[]>(readWishlist);
 useEffect(()=>{const f=()=>setL(readWishlist());window.addEventListener(EVT,f);window.addEventListener('storage',f);return()=>{window.removeEventListener(EVT,f);window.removeEventListener('storage',f)}},[]);
 return l;
}
