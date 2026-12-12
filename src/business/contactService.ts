import {collection,doc,getDocsFromServer,query,orderBy,limit} from 'firebase/firestore';
import {auth,db} from '../firebase/config';
import {ORDER_SERVICE_ORIGIN} from '../customer-stage/orderRuntime';
import {owner} from './service';
import {ContactInput,validateContact,sameContact} from './contactModel';

export type ContactRecord=ContactInput&{id:string;source:'owner_manual';phoneVerified:false;emailVerified:false;createdBy:string;createdAt:string;updatedBy:string;updatedAt:string;status:'active'|'archived';revision:number;auditId:string;archiveReason?:string};

// Boss 6:22 PM item 1: CRM contact writes client Firestore se hata kar owner-only worker par.
// Read Firestore se (getDocsFromServer), write sirf /api/owner/contact-save aur -archive se.
export function newContactId(){return doc(collection(db,'crmManualContacts')).id;}

export async function readContactRegister(){
 const uid=owner().uid;
 const s=await getDocsFromServer(query(collection(db,'crmManualContacts'),orderBy('updatedAt','desc'),limit(201)));
 if(owner().uid!==uid)throw Error('Account changed');
 if(s.size>200)throw Error('More than 200 manual contacts: filtered paging required. No partial export.');
 return s.docs.map(d=>({...d.data(),id:d.id}as ContactRecord));
}

async function ownerPost(path:string,body:any){
 const token=await auth.currentUser?.getIdToken();
 if(!token)throw Error('Could not save - your session may have expired. Reload and sign in again.');
 let r:Response;
 try{
  r=await fetch(ORDER_SERVICE_ORIGIN+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
 }catch{throw Error('Could not reach the server. Check your internet and try again.');}
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(String(d?.error||('Save failed ('+r.status+')')));
 return d as any;
}

export async function saveContact(id:string,input:ContactInput,opened:ContactRecord|null){
 const uid=owner().uid;
 const d=validateContact(input);
 const res=await ownerPost('/api/owner/contact-save',{id,input:d,opened:opened?{revision:opened.revision,kind:opened.kind}:null});
 const saved=res?.contact as ContactRecord|undefined;
 if(owner().uid!==uid||!saved||!sameContact(saved as any,d)||saved.status!=='active'||(opened&&Number(saved.revision)!==Number(opened.revision)+1))throw Error('Contact save unverified. Refresh before new action.');
}

export async function archiveContact(opened:ContactRecord,reason:string){
 const uid=owner().uid;
 if(!reason.trim()||reason.length>500)throw Error('Enter archive reason (max 500 characters).');
 const res=await ownerPost('/api/owner/contact-archive',{id:opened.id,revision:opened.revision,reason:reason.trim()});
 const saved=res?.contact as ContactRecord|undefined;
 if(owner().uid!==uid||!saved||saved.status!=='archived'||Number(saved.revision)!==Number(opened.revision)+1)throw Error('Archive readback unverified. Refresh.');
}
