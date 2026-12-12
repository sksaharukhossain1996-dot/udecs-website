import {readFileSync,writeFileSync} from 'node:fs';
const cfg=JSON.parse(readFileSync('/tmp/udecs-live/firebase-applet-config.json','utf8'));
const DB=cfg.firestoreDatabaseId||'(default)';
const ROOT=`https://firestore.googleapis.com/v1/projects/${cfg.projectId}/databases/${DB}/documents`;
const dec=(v)=>{if(v==null)return null;if('stringValue'in v)return v.stringValue;if('integerValue'in v)return Number(v.integerValue);if('doubleValue'in v)return v.doubleValue;if('booleanValue'in v)return v.booleanValue;if('nullValue'in v)return null;if('timestampValue'in v)return v.timestampValue;if('referenceValue'in v)return v.referenceValue;if('mapValue'in v)return decFields(v.mapValue.fields||{});if('arrayValue'in v)return (v.arrayValue.values||[]).map(dec);return null;};
const decFields=(f)=>{const o={};for(const k of Object.keys(f||{}))o[k]=dec(f[k]);return o;};
const all=[];let offset=0;const size=300;
for(;;){
 const body={structuredQuery:{from:[{collectionId:'products'}],orderBy:[{field:{fieldPath:'__name__'},direction:'ASCENDING'}],limit:size,offset}};
 const r=await fetch(`${ROOT}:runQuery?key=${cfg.apiKey}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!r.ok){console.log('FAIL',r.status,(await r.text()).slice(0,200));break;}
 const rows=await r.json();
 const docs=rows.filter(x=>x.document).map(x=>({id:x.document.name.split('/').pop(),data:decFields(x.document.fields)}));
 for(const d of docs)all.push(d);
 if(docs.length<size)break;
 offset+=size;
}
console.log('fetched',all.length);
const stamp=new Date().toISOString().slice(0,10);
writeFileSync(`/downloads/udecs-products-backup-${stamp}.json`,JSON.stringify({exportedAt:new Date().toISOString(),count:all.length,products:all},null,1));
const cols=['id','sku','name','price','originalPrice','stock','category','hsn','gstRate','listingStatus','hidden','supplier','stockManaged','listingType','imageUrl'];
const esc=(v)=>/[",\n]/.test(String(v??''))?'"'+String(v).replaceAll('"','""')+'"':String(v??'');
const lines=[cols.join(',')];
for(const p of all)lines.push(cols.map(c=>esc(c==='imageUrl'?String(p.data.imageUrl||'').slice(0,50):p.data[c])).join(','));
writeFileSync(`/downloads/udecs-products-backup-${stamp}.csv`,lines.join('\r\n'));
const st={};for(const p of all){const k=p.data.hidden?'archived':p.data.listingStatus==='draft'?'draft':'active';st[k]=(st[k]||0)+1;}
console.log('state',JSON.stringify(st));
const sample=all.slice(0,3).map(p=>({id:p.id,sku:p.data.sku,name:p.data.name,price:p.data.price,stock:p.data.stock}));
console.log(JSON.stringify(sample));
