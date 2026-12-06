// Labelled saved addresses (Home / Office / Work), stored as readable text lines inside the
// existing customers/{uid}.address string (5-500 chars). No new database fields or rules.
// Line format:  "[Home] street, city, state - 700001"   (first line = default)
export const ADDRESS_LABELS=['Home','Office','Work'] as const;
export type AddressLabel=typeof ADDRESS_LABELS[number];
export interface SavedAddress{label:AddressLabel;street:string;city:string;state:string;pincode:string}
const clean=(v:string)=>v.replace(/[\r\n\[\]]+/g,' ').replace(/\s+/g,' ').trim();
export function serializeAddresses(list:SavedAddress[]):string{
 const lines=list.map(a=>`[${a.label}] ${clean(a.street)}, ${clean(a.city)}, ${clean(a.state)} - ${a.pincode.trim()}`);
 const text=lines.join('\n');
 if(text.length>500)throw Error('Addresses are too long. Shorten the street lines (all saved addresses together must fit in 500 characters).');
 return text;
}
export function validateAddress(a:SavedAddress){
 if(clean(a.street).length<5)throw Error(`${a.label}: enter the street / house address.`);
 if(clean(a.city).length<2)throw Error(`${a.label}: enter the city.`);
 if(clean(a.state).length<2)throw Error(`${a.label}: enter the state.`);
 if(!/^[1-9][0-9]{5}$/.test(a.pincode.trim()))throw Error(`${a.label}: enter a valid 6-digit PIN code.`);
}
export function parseAddresses(text:string):SavedAddress[]{
 const out:SavedAddress[]=[];
 for(const raw of String(text||'').split('\n')){
  const line=raw.trim();if(!line)continue;
  const m=/^\[(Home|Office|Work)\]\s+(.*),\s*([^,]+),\s*([^,]+?)\s*-\s*([1-9][0-9]{5})$/.exec(line);
  if(m)out.push({label:m[1] as AddressLabel,street:m[2],city:m[3],state:m[4],pincode:m[5]});
 }
 return out;
}
// Older profiles saved one free-text address. Show it as "Home" street text so nothing is lost.
export function legacyAddress(text:string):string{return parseAddresses(text).length?'':String(text||'').trim();}
// Shape used by the checkout saved-address picker.
export function toCheckoutAddresses(text:string,name:string,phone:string){
 return parseAddresses(text).map((a,i)=>({id:'srv-'+i,label:a.label,name,phone,address:a.street,city:a.city,state:a.state,pincode:a.pincode,isDefault:i===0}));
}
