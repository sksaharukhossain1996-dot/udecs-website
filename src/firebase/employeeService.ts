import{collection,doc,getDocFromServer,onSnapshot,runTransaction,serverTimestamp}from'firebase/firestore';
import{auth,db}from'./config';import{ADMIN_EMAILS}from'./firestoreService';import{sameEmployee,checkEmployeeDuplicate}from'../lib/employeeManagement';import type{Employee}from'../types';
import{ORDER_SERVICE_ORIGIN}from'../customer-stage/orderRuntime';
const coll='hrEmployees';
export function requireHROwner(){const u=auth.currentUser;if(!u?.emailVerified||!ADMIN_EMAILS.includes((u.email||'').toLowerCase()))throw Error('Sign in with your owner Google account.');return u.uid;}
function record(d:any):Employee{const{createdAt,updatedAt,...rest}=d;return rest;}
export function subscribeEmployees(onData:(r:Employee[])=>void,onError:(e:Error)=>void){requireHROwner();const uid=auth.currentUser!.uid;return onSnapshot(collection(db,coll),{includeMetadataChanges:true},s=>{if(auth.currentUser?.uid!==uid){onError(Error('Account changed.'));return;}if(s.metadata.fromCache||s.metadata.hasPendingWrites)return;onData(s.docs.map(d=>record({...d.data(),id:d.id})));},onError);}
// Boss 6:09 PM: employee writes ab owner-only worker se (client Firestore write band).
async function ownerPost(path:string,body:any){
 requireHROwner();
 const token=await auth.currentUser?.getIdToken();
 if(!token)throw Error('Could not save - your session may have expired. Reload and sign in again.');
 const r=await fetch(ORDER_SERVICE_ORIGIN+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error((d&&d.error)||('Save failed ('+r.status+')'));
 return d as any;
}
export async function createEmployee(e:Employee){requireHROwner();if(e.role==='admin')throw Error('Owner access cannot be added here.');await ownerPost('/api/owner/employee-save',e);}
export async function removeEmployee(e:Employee){requireHROwner();if(e.role==='admin'||ADMIN_EMAILS.includes(e.email.toLowerCase()))throw Error('Owner record protected.');await ownerPost('/api/owner/employee-delete',{id:e.id});}
