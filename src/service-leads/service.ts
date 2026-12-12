import{auth}from'../firebase/config';import{ORDER_SERVICE_ORIGIN}from'../customer-stage/orderRuntime';import{owner}from'../business/service';import{LeadInput,ServiceLead,validateLead,leadStages,LeadStage,validateFeedback}from'./model';
export function watchServiceLeads(ok:(r:ServiceLead[])=>void,fail:(s:string)=>void){
 // Owner list read comes from the order worker (server credentials), not a Firestore client snapshot.
 // Client rules for serviceLeads are left untouched; the worker checks the verified owner token.
 owner();let stopped=false;
 const load=async()=>{const who=owner();try{
  const token=await auth.currentUser?.getIdToken();if(!token)throw Error('Sign in again.');
  const r=await fetch(ORDER_SERVICE_ORIGIN+'/api/owner/service-leads',{headers:{Authorization:'Bearer '+token},cache:'no-store'});
  const d=await r.json().catch(()=>({}));
  if(stopped)return;
  if(!r.ok){fail(typeof d?.error==='string'&&d.error?d.error:'Service leads could not load. No totals assumed.');return;}
  if(owner().uid!==who.uid){fail('Owner changed. Private list closed.');return;}
  const leads=Array.isArray(d?.leads)?d.leads as ServiceLead[]:[];
  if(leads.length>200){fail('More than 200 leads. Narrow or page the list before export; no partial total claimed.');return;}
  ok(leads);
 }catch{if(!stopped)fail('Service leads could not load. No totals assumed.');}};
 void load();
 const timer=setInterval(()=>{void load();},60000);
 const onBump=()=>{void load();};
 window.addEventListener('udecs:service-leads-changed',onBump);
 return ()=>{stopped=true;clearInterval(timer);window.removeEventListener('udecs:service-leads-changed',onBump);};
}
function bump(){try{window.dispatchEvent(new Event('udecs:service-leads-changed'));}catch{}}
async function callOwner(path:string,body:unknown){
 const token=await auth.currentUser?.getIdToken();
 if(!token)throw Error('Sign in again.');
 const r=await fetch(ORDER_SERVICE_ORIGIN+path,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(body)});
 const d=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(typeof d?.error==='string'&&d.error?d.error:'The change could not be saved. Retry.');
 bump();
 return d as {ok:boolean;lead?:ServiceLead};
}
export async function importServiceLead(id:string,v:LeadInput){validateLead(v);await callOwner('/api/owner/service-leads/add',{id,...v,source:'owner_csv'});}
export async function addServiceLead(id:string,v:LeadInput){validateLead(v);await callOwner('/api/owner/service-leads/add',{id,...v,source:'owner_manual'});}
export async function deleteServiceLead(v:ServiceLead){await callOwner('/api/owner/service-leads/delete',{id:v.id});}
export async function updateServiceLeadStatus(v:ServiceLead,next:LeadStage,feedback?:{rating:number;review:string}){
 if(next==='Customer feedback'){if(!feedback)throw Error('Customer feedback required.');validateFeedback(feedback.rating,feedback.review);}
 if(!leadStages.includes(next))throw Error('Choose a listed stage.');
 await callOwner('/api/owner/service-leads/status',{id:v.id,next,...(feedback?{rating:feedback.rating,review:feedback.review}:{})});
}
export async function publishServiceReview(v:ServiceLead,publish:boolean,displayName:string,permission:boolean){
 if(publish){if(!permission)throw Error('Customer permission for public display is required.');validateFeedback(v.rating||0,v.review||'');if(!displayName.trim()||displayName.length>80)throw Error('Review the public display name.');}
 await callOwner('/api/owner/service-leads/publish',{id:v.id,publish,displayName:displayName.trim(),permission});
}
