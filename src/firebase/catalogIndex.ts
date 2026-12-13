import {collection,doc,getDocsFromServer,getDocFromServer,getCountFromServer,query,where,documentId,limit,orderBy,startAfter, type DocumentSnapshot} from 'firebase/firestore';
import {db} from './config';
import {restGetDoc,restBatchGet,restPage,restCount,withRest} from './firestoreRest';
import type {Product} from '../types';
import {INDEX_COLLECTION,CHUNK_COUNT,INDEX_VERSION,matchesEntry} from '../../public/catalog-index-core.mjs';
export type SearchEntry={id:string;name:string;nameBn:string;sku:string;category:string;hsn:string;supplier:string};
import { publicCatalogEnabled, fetchPublicCatalog } from './publicCatalog';
import type { Product as CatalogProduct } from '../types';

// Worker catalog (60 s edge cache) ko module me thoda cache karte hain, taaki ek page par
// kai callers ek hi fetch share karein.
let publicCache: { at: number; cards: CatalogProduct[] } | null = null;
async function publicCards(): Promise<CatalogProduct[]> {
  if (publicCache && Date.now() - publicCache.at < 3 * 60 * 1000) return publicCache.cards;
  const cards = await fetchPublicCatalog();
  publicCache = { at: Date.now(), cards };
  return cards;
}
function cardToEntry(c: CatalogProduct): SearchEntry {
  return { id: c.id, name: c.name, nameBn: (c as any).nameBn || c.name, sku: c.sku, category: c.category, hsn: c.hsn, supplier: c.supplier || '' };
}
export const CATALOG_PAGE_SIZE=24;
// Firestore reads free quota se zyada ja rahe the: index cache 30 min se 6 ghante.
// Naya product aane par INDEX_VERSION badalne se cache khud invalid ho jaata hai.
const CACHE_MS=6*60*60*1000;
function cacheGet<T>(key:string):T|null{try{const raw=localStorage.getItem(key);if(!raw)return null;const v=JSON.parse(raw);if(!v||typeof v.t!=='number'||Date.now()-v.t>CACHE_MS||v.t>Date.now()+60000||v.ver!==INDEX_VERSION)return null;return v.d as T;}catch{return null;}}
function cachePut(key:string,d:unknown){try{localStorage.setItem(key,JSON.stringify({t:Date.now(),ver:INDEX_VERSION,d}));}catch{}}
export async function readSearchIndex(useCache=false):Promise<SearchEntry[]>{
 if(!useCache)return readSearchIndexFresh();
 const cached=cacheGet<SearchEntry[]>('udecs.catIdx.v1');if(cached&&Array.isArray(cached)&&cached.length)return cached;
 const fresh=await readSearchIndexFresh();cachePut('udecs.catIdx.v1',fresh);return fresh;
}
async function readSearchIndexFresh():Promise<SearchEntry[]>{
 // Boss approved: catalog worker ke edge-cached endpoint se padho, Firestore reads bachao.
 if (publicCatalogEnabled()) {
   try {
     const cards = await publicCards();
     if (cards.length) return cards.map(cardToEntry).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
   } catch {}
 }
 const snapshots=await Promise.all(Array.from({length:CHUNK_COUNT},(_,n)=>{const id=String(n).padStart(2,'0');return withRest(async()=>{const d=await getDocFromServer(doc(db,INDEX_COLLECTION,id));return {exists:()=>d.exists(),data:()=>d.data() as any};},async()=>{const r=await restGetDoc(INDEX_COLLECTION,id);return {exists:()=>r.exists,data:()=>r.data as any};});}));
 const seen=new Set<string>();const entries:SearchEntry[]=[];
 for(const d of snapshots){if(!d.exists())throw Error('Catalog search index is incomplete. Please try later.');const v=d.data();if(v.version!==INDEX_VERSION||!Array.isArray(v.entries))throw Error('Catalog search index version unavailable.');for(const e of v.entries){if(!e?.id||seen.has(e.id))throw Error('Catalog search index invalid.');seen.add(e.id);entries.push(e);}}
 return entries.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
export function matchCatalog(index:SearchEntry[],text='',category='all',extra=false){return index.filter(e=>matchesEntry(e,text,category,extra));}
export async function readProductsByIds(ids:string[]):Promise<Product[]>{
 if (publicCatalogEnabled() && ids.length) {
   try {
     const cards = await publicCards();
     const byId = new Map(cards.map((p) => [p.id, p] as [string, Product]));
     const out = ids.map((id) => byId.get(id)).filter(Boolean) as Product[];
     if (out.length === ids.length) return out;
   } catch {}
 }
 if(ids.length>CATALOG_PAGE_SIZE)throw Error('Catalog page size exceeded');if(!ids.length)return [];
 const rows=await withRest(async()=>{const snapshot=await getDocsFromServer(query(collection(db,'products'),where(documentId(),'in',ids),limit(CATALOG_PAGE_SIZE)));return snapshot.docs.map(d=>({id:d.id,data:d.data() as any}));},()=>restBatchGet('products',ids));
 const byId=new Map(rows.map(d=>[d.id,{...d.data,id:d.id} as Product]));
 return ids.flatMap(id=>{const p=byId.get(id);return p&&!(p as any).hidden&&!(p as any).gatewayVerification?[p]:[];});
}
// Admin-only: merge supplier cost/source fields from productsPrivate. Rules deny
// this collection to non-admins; callers must be owner-verified admin views.
export async function readProductsPrivateByIds(ids:string[]):Promise<Map<string,Record<string,any>>>{
 const out=new Map<string,Record<string,any>>();
 for(let i=0;i<ids.length;i+=10){
  const snap=await getDocsFromServer(query(collection(db,'productsPrivate'),where(documentId(),'in',ids.slice(i,i+10))));
  snap.docs.forEach(d=>out.set(d.id,d.data()));
 }
 return out;
}
export async function readProductPage(cursor?:any){
 const afterId:string|undefined=cursor?.id;
 const r=await withRest(async()=>{
  const constraints:any[]=[orderBy(documentId()),limit(CATALOG_PAGE_SIZE)];if(afterId)constraints.push(startAfter(afterId));
  const snapshot=await getDocsFromServer(query(collection(db,'products'),...constraints));
  return {rows:snapshot.docs.map(d=>({id:d.id,data:d.data() as any})),last:snapshot.docs.at(-1) as any};
 },async()=>{const rows=await restPage('products',CATALOG_PAGE_SIZE,afterId);return {rows,last:rows.length?{id:rows[rows.length-1].id}:undefined};});
 return {products:r.rows.map(d=>({...d.data,id:d.id} as Product)).filter(p=>!(p as any).hidden&&!(p as any).gatewayVerification),cursor:r.last,hasMore:r.rows.length===CATALOG_PAGE_SIZE};
}

export async function readCatalogCount(useCache=false){
 if(!useCache)return await withRest(async()=>(await getCountFromServer(collection(db,'products'))).data().count,()=>restCount('products'));
 const cached=cacheGet<number>('udecs.catCount.v1');if(typeof cached==='number')return cached;
 const n=await withRest(async()=>(await getCountFromServer(collection(db,'products'))).data().count,()=>restCount('products'));cachePut('udecs.catCount.v1',n);return n;
}
