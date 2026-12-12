// Customer-side writes now go through the order service (Cloudflare worker) instead of
// writing to Firestore from the browser. While the switch is fresh the old direct path is
// still used as a fallback when the worker is unreachable, so a live customer never loses
// a save because of the change. Once the worker answers successfully the fallback is
// dropped for the rest of the session.
import {customerAuth} from './customerIdentity';

export const CUSTOMER_API='https://udecs-orders-api.sksaharukhossain1996.workers.dev';
type Mode='unknown'|'worker'|'direct';
let mode:Mode='unknown';

async function freshToken():Promise<string|null>{
  const u=customerAuth.currentUser;
  if(!u)return null;
  // Email-verified customers and WhatsApp/phone-OTP customers both get a token; the worker
  // decides what each may write.
  if(!u.emailVerified&&!u.phoneNumber)return null;
  try{return await u.getIdToken();}catch{return null;}
}

// Returns the worker's JSON when it saved, or null when the caller should use the old path.
export async function customerWrite<T>(path:string,body:unknown):Promise<T|null>{
  if(mode==='direct')return null;
  const token=await freshToken();
  if(!token)return null;
  let res:Response;
  try{
    res=await fetch(CUSTOMER_API+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
  }catch{
    if(mode==='unknown')return null;
    throw new Error('Could not reach the server. Check your internet and try again.');
  }
  if(res.status===404||res.status===501){mode='direct';return null;}
  const data:any=await res.json().catch(()=>null);
  if(!res.ok){
    if(res.status===403&&mode==='unknown')return null;
    const msg=typeof data?.error==='string'?data.error:'';
    throw new Error(msg||'Could not save. Please try again.');
  }
  mode='worker';
  return data as T;
}
