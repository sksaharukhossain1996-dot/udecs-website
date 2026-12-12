import type{Product}from '../types';
import {LISTING_CATEGORIES}from './productListing';
export const CSV_HEADERS=['sku','name','price','mrp','stock','category','hsn','gstRate','description','imageUrl','status'] as const;
export type ImportRow={line:number;sku:string;product?:Product;error?:string;warning?:string};
export function newListingId(){return 'OWNER_'+crypto.randomUUID().replaceAll('-','');}
function cell(v:unknown){const s=String(v??'');return /[",\n\r]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;}
export function toCsv(rows:Product[]){
 const lines=[CSV_HEADERS.join(',')];
 for(const p of rows)lines.push([p.sku,p.name,p.price,p.originalPrice||'',p.stock,p.category,p.hsn,p.gstRate,p.description||'',p.imageUrl&&/^https?:\/\//.test(p.imageUrl)?p.imageUrl:'',(p as any).listingStatus==='draft'?'draft':(p as any).hidden?'archived':'active'].map(cell).join(','));
 return lines.join('\r\n');
}
export function parseCsv(text:string){
 const rows:string[][]=[];let row:string[]=[],field='',quoted=false;
 const src=text.replace(/^\uFEFF/,'');
 for(let i=0;i<src.length;i++){const c=src[i];
  if(quoted){if(c==='"'){if(src[i+1]==='"'){field+='"';i++;}else quoted=false;}else field+=c;continue;}
  if(c==='"'){quoted=true;continue;}
  if(c===','){row.push(field);field='';continue;}
  if(c==='\n'||c==='\r'){if(c==='\r'&&src[i+1]==='\n')i++;row.push(field);field='';if(row.some(v=>v.trim()!==''))rows.push(row);row=[];continue;}
  field+=c;
 }
 row.push(field);if(row.some(v=>v.trim()!==''))rows.push(row);
 return rows;
}
function buildImportProduct(cells:Record<string,string>,id:string):Product{
 const sku=(cells.sku||'').trim(),name=(cells.name||'').trim(),description=(cells.description||'').trim(),hsn=(cells.hsn||'').trim(),category=(cells.category||'').trim().toLowerCase();
 if(!sku||sku.length>64||/[\x00-\x1f\x7f]/.test(sku))throw Error('SKU is required, up to64 characters.');
 if(!name||name.length>200)throw Error('Name is required, up to200 characters.');
 if(!/^\d+(\.\d{1,2})?$/.test((cells.price||'').trim())||Number(cells.price)<=0||Number(cells.price)>10000000)throw Error('Price must be a positive rupee amount.');
 const price=Number(cells.price),mrp=(cells.mrp||'').trim()===''?0:Number(cells.mrp);
 if(mrp&&(!/^\d+(\.\d{1,2})?$/.test((cells.mrp||'').trim())||mrp>10000000))throw Error('MRP must be a rupee amount.');
 if(mrp&&mrp<price)throw Error('MRP cannot be lower than price.');
 if(!/^\d+$/.test((cells.stock||'').trim()))throw Error('Stock must be a whole number, including0.');
 if(!LISTING_CATEGORIES.includes(category as any))throw Error('Category must be one of: '+LISTING_CATEGORIES.join(', ')+'.');
 if(!/^\d{4,8}$/.test(hsn))throw Error('HSN must be the4 to8 digit code from the supplier invoice.');
 if(!['5','12','18','28'].includes((cells.gstRate||'').trim()))throw Error('GST rate must be5, 12, 18 or28.');
 if(description.length>4000)throw Error('Description exceeds4000 characters.');
 const imageUrl=(cells.imageUrl||'').trim();
 if(imageUrl&&!/^https?:\/\/[^\s]+$/i.test(imageUrl))throw Error('Photo link must be a full https:// address.');
 const wanted=(cells.status||'').trim().toLowerCase();
 if(wanted&&!['active','draft',''].includes(wanted))throw Error('Status must be active or draft.');
 const photos=imageUrl?[imageUrl]:[];
 const listingStatus=photos.length&&wanted!=='draft'?'active':'draft';
 return {id,sku,name,nameBn:name,nameHi:name,description,descriptionBn:description,category:category as Product['category'],price,originalPrice:mrp,wholesalePrice:price,minWholesaleQty:1,stock:Number(cells.stock),minStockAlert:5,hsn,gstRate:Number(cells.gstRate),gstExtra:true,shippingMode:'quote',stockManaged:true,minimumOrderQty:1,quantityStep:1,rating:0,reviewsCount:0,imageIcon:'i-box',imageUrl:photos[0],photos,featured:false,listingSource:'owner-csv-import',listingType:'retail',listingStatus} as unknown as Product;
}
export function readImportCsv(text:string,existingSkus:string[]=[]){
 const rows=parseCsv(text);
 if(rows.length<2)throw Error('CSV needs a header row and at least one product row.');
 const header=rows[0].map(h=>h.trim());
 const missing=CSV_HEADERS.filter(h=>!header.includes(h)&&h!=='mrp'&&h!=='description'&&h!=='imageUrl'&&h!=='status');
 if(missing.length)throw Error('CSV is missing column(s): '+missing.join(', ')+'. Download the CSV template and keep the header row.');
 const seen=new Set<string>();
 const out:ImportRow[]=rows.slice(1).map((cells,index)=>{
  const record:Record<string,string>={};header.forEach((h,i)=>{if(h)record[h]=cells[i]??'';});
  const sku=(record.sku||'').trim();
  try{
   const product=buildImportProduct(record,newListingId());
   const key=sku.toLowerCase();
   if(seen.has(key))throw Error('SKU repeats inside this file.');
   seen.add(key);
   if(existingSkus.map(s=>s.toLowerCase()).includes(key))throw Error('SKU already exists in the live catalog. Existing products are never overwritten.');
   return {line:index+2,sku,product,warning:product.listingStatus==='draft'?'No photo link, so it imports as Draft.':'Will go live as Active.'};
  }catch(err:any){return {line:index+2,sku,error:err.message||String(err)};}
 });
 return {rows:out,valid:out.filter(r=>r.product).length,invalid:out.filter(r=>r.error).length};
}
