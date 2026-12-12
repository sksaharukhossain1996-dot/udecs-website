import type{Product}from '../types';
import {LISTING_CATEGORIES}from './productListing';
import {isPreparedPhoto,MAX_PHOTOS}from './photoPrep';
export type ProductEditInput={name:string;description:string;price:string;mrp:string;wholesalePrice:string;stock:string;category:string;hsn:string;gstRate:string;listingStatus:'active'|'draft';photos?:string[]};
export const EDIT_LOCK='Supplier-linked, hidden, saved-view or verification products are edited in their own section, not here.';
export function canEditListing(p:Product){return !((p as any).hidden||(p as any).gatewayVerification||(p as any).browseOnly)&&p.supplier!=='rajkot'&&p.stockManaged!==false;}
export function editInputFor(p:Product):ProductEditInput{return{name:p.name,description:p.description||'',price:String(p.price),mrp:p.originalPrice?String(p.originalPrice):'',wholesalePrice:String(p.wholesalePrice??p.price),stock:String(p.stock),category:p.category,hsn:p.hsn,gstRate:String(p.gstRate),listingStatus:(p as any).listingStatus==='draft'?'draft':'active',photos:Array.isArray((p as any).photos)?[...(p as any).photos]:[]};}
export function sameEditInput(a:ProductEditInput,b:ProductEditInput){return JSON.stringify({...a,photos:a.photos||[]})===JSON.stringify({...b,photos:b.photos||[]});}
export function productEditPatch(current:Product,input:ProductEditInput){
 if(!canEditListing(current))throw Error(EDIT_LOCK);
 const name=input.name.trim(),hsn=input.hsn.trim(),description=input.description.trim();
 if(!name||name.length>200)throw Error('Enter a name (max200 characters).');
 if(description.length>4000)throw Error('Description exceeds4000 characters.');
 if(!/^\d{4,8}$/.test(hsn))throw Error('Enter HSN from a verified invoice, not a guess.');
 if(!['5','12','18','28'].includes(input.gstRate))throw Error('Choose invoice-backed GST rate.');
 for(const [label,p] of [['Retail price',input.price],['Wholesale price',input.wholesalePrice]] as const)if(!/^\d+(\.\d{1,2})?$/.test(p)||Number(p)<=0||Number(p)>10000000)throw Error(label+' must be a positive rupee amount, max2 decimals.');
 if(!LISTING_CATEGORIES.includes(input.category as any))throw Error('Choose a category.');
 if(!/^\d+$/.test(input.stock)||!Number.isSafeInteger(Number(input.stock))||Number(input.stock)>10000000)throw Error('Stock must be a whole number, including0.');
 const price=Number(input.price),mrp=input.mrp.trim()===''?0:Number(input.mrp);
 if(input.mrp.trim()!==''&&(!/^\d+(\.\d{1,2})?$/.test(input.mrp)||mrp>10000000))throw Error('MRP must be a rupee amount, max2 decimals.');
 if(mrp>0&&mrp<price)throw Error('MRP cannot be lower than the selling price.');
 if(input.listingStatus!=='active'&&input.listingStatus!=='draft')throw Error('Choose Active or Draft.');
 const patch:Record<string,any>={name,nameBn:name,nameHi:name,description,descriptionBn:description,price,originalPrice:mrp,wholesalePrice:Number(input.wholesalePrice),stock:Number(input.stock),category:input.category,hsn,gstRate:Number(input.gstRate),listingStatus:input.listingStatus};
 if(input.photos){
  const photos=input.photos;
  if(photos.length>MAX_PHOTOS)throw Error('Keep up to6 photos.');
  if(photos.some(p=>!isPreparedPhoto(p)))throw Error('Each photo must be a prepared JPG under110KB. Remove it and add it again.');
  if(photos.length){patch.photos=photos;patch.imageUrl=photos[0];}
  else if((current as any).photos?.length){throw Error('A live listing needs at least one photo. Add a photo before saving.');}
 }
 if(input.listingStatus==='active'&&!((patch.photos||(current as any).photos)||[]).length&&!current.imageUrl)throw Error('Add a photo before making this listing Active on the store.');
 return patch;
}
