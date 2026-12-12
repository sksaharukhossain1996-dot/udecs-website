import {collection,doc,getDocsFromServer,limit,orderBy,query} from 'firebase/firestore';
import {auth,db} from '../firebase/config';
import {ORDER_SERVICE_ORIGIN} from '../customer-stage/orderRuntime';
import {GstDraft,GstDraftInput,validateGstDraft} from './draftInvoices';

// Boss 6:22 PM item 1: GST invoice draft writes client Firestore se hata kar owner-only worker par.
// Read Firestore se, write sirf /api/owner/gst-draft-save aur -archive se (audit server par).
function owner(){const u=auth.currentUser;if(!u?.emailVerified||!['sksaharukhossain1996@gmail.com','ecommerceunickdigital@gmail.com'].includes(u.email?.toLowerCase()||''))throw Error('Verified owner sign-in required.');return u.uid;}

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

export async function readGstDrafts(){
 owner();
 const s=await getDocsFromServer(query(collection(db,'gstInvoiceDrafts'),orderBy('updatedAt','desc'),limit(101)));
 if(s.size>100)throw Error('More than 100 GST drafts: filtered paging is required before exporting. No partial export.');
 return s.docs.map(d=>({...d.data(),id:d.id}as GstDraft));
}
export function newGstDraftId(){return doc(collection(db,'gstInvoiceDrafts')).id;}

export async function saveGstDraft(id:string,input:GstDraftInput,opened?:GstDraft){
 const uid=owner();
 const fields=validateGstDraft(input);
 const res=await ownerPost('/api/owner/gst-draft-save',{id,input:fields,opened:opened?{revision:opened.revision}:null});
 const saved=res?.draft as GstDraft|undefined;
 if(owner()!==uid||!saved||saved.status!=='draft')throw Error('Draft save unverified. Refresh before retry.');
 if(opened&&Number(saved.revision)!==Number(opened.revision)+1)throw Error('Draft save unverified. Refresh before retry.');
 if(!opened&&Number(saved.revision)!==1)throw Error('Draft save unverified. Refresh before retry.');
}

export async function archiveGstDraft(opened:GstDraft,reason:string){
 const uid=owner();
 if(!reason.trim()||reason.length>500)throw Error('Archive reason required (max 500 characters).');
 const res=await ownerPost('/api/owner/gst-draft-archive',{id:opened.id,revision:opened.revision,reason:reason.trim()});
 const saved=res?.draft as GstDraft|undefined;
 if(owner()!==uid||!saved||saved.status!=='archived'||Number(saved.revision)!==Number(opened.revision)+1)throw Error('Archive readback unverified. Refresh.');
}
