import firebaseConfig from '../../firebase-applet-config.json';
const cfg:any=firebaseConfig;
const DB=cfg.firestoreDatabaseId||'(default)';
const ROOT=`https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${DB}/documents`;
const KEY=cfg.apiKey;
function dec(v:any):any{
 if(v==null)return null;
 if('stringValue' in v)return v.stringValue;
 if('integerValue' in v)return Number(v.integerValue);
 if('doubleValue' in v)return v.doubleValue;
 if('booleanValue' in v)return v.booleanValue;
 if('nullValue' in v)return null;
 if('timestampValue' in v)return v.timestampValue;
 if('referenceValue' in v)return v.referenceValue;
 if('mapValue' in v)return decFields(v.mapValue.fields||{});
 if('arrayValue' in v)return (v.arrayValue.values||[]).map(dec);
 return null;
}
function decFields(f:Record<string,any>){const o:Record<string,any>={};for(const k of Object.keys(f))o[k]=dec(f[k]);return o;}
const idOf=(name:string)=>name.slice(name.lastIndexOf('/')+1);
async function post(path:string,body:unknown){
 const r=await fetch(`${ROOT}${path}?key=${KEY}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!r.ok)throw Error('Catalog REST read failed '+r.status);return r.json();
}
export async function restGetDoc(col:string,id:string){
 const r=await fetch(`${ROOT}/${col}/${encodeURIComponent(id)}?key=${KEY}`);
 if(r.status===404)return {exists:false,data:{} as Record<string,any>};
 if(!r.ok)throw Error('Catalog REST read failed '+r.status);
 const j=await r.json();return {exists:true,data:decFields(j.fields||{})};
}
export async function restBatchGet(col:string,ids:string[]){
 const base=`projects/${cfg.projectId}/databases/${DB}/documents/${col}/`;
 const j=await post(':batchGet',{documents:ids.map(i=>base+i)});
 return (j as any[]).filter(x=>x.found).map(x=>({id:idOf(x.found.name),data:decFields(x.found.fields||{})}));
}
export async function restPage(col:string,pageSize:number,afterId?:string){
 const sq:any={from:[{collectionId:col}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:pageSize};
 if(afterId)sq.startAt={values:[{referenceValue:`projects/${cfg.projectId}/databases/${DB}/documents/${col}/${afterId}`}],before:false};
 const j=await post(':runQuery',{structuredQuery:sq});
 return (j as any[]).filter(x=>x.document).map(x=>({id:idOf(x.document.name),data:decFields(x.document.fields||{})}));
}
export async function restCount(col:string){
 const j=await post(':runAggregationQuery',{structuredAggregationQuery:{structuredQuery:{from:[{collectionId:col}]},aggregations:[{alias:'n',count:{}}]}});
 return Number((j as any[])[0].result.aggregateFields.n.integerValue);
}
/** Try the SDK; if it errors or is silent for sdkMs, use REST (whichever answers first wins). */
export function withRest<T>(sdk:()=>Promise<T>,rest:()=>Promise<T>,sdkMs=4000):Promise<T>{
 return new Promise<T>((resolve,reject)=>{
  let done=false,sdkErr:any,restErr:any,restStarted=false;
  const finish=(v:T)=>{if(!done){done=true;resolve(v);}};
  const startRest=()=>{if(restStarted)return;restStarted=true;rest().then(finish,e=>{restErr=e;if(sdkErr&&!done){done=true;reject(sdkErr);}});};
  const t=setTimeout(startRest,sdkMs);
  sdk().then(v=>{clearTimeout(t);finish(v);},e=>{sdkErr=e;clearTimeout(t);startRest();if(restErr&&!done){done=true;reject(e);}});
 });
}
