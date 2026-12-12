import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {OwnerLoginFlow} from '../src/components/admin/OwnerLoginFlow';
const noop=()=>{};
const banner=`<div class="max-w-md mx-auto mb-3 p-3 rounded-xl bg-amber-100 border border-amber-300 text-amber-900 text-sm"><b>PREVIEW</b> - management login ka naya flow. Kuch deploy nahi hua; live login abhi jaisa hai waisa hai.</div>`;
function block(title:string,step:any,seed?:any){return `<div class="max-w-md mx-auto mb-6"><h3 class="text-lg font-bold text-slate-800 mb-2">${title}</h3><div class="border border-dashed border-slate-300 rounded-xl p-2 bg-slate-50">${renderToStaticMarkup(<OwnerLoginFlow user={{uid:'preview',email:'ecommerceunickdigital@gmail.com'}} onPass={noop} onClose={noop} onGoogle={noop} googleBusy={false} googleError="" initialStep={step} seed={seed}/>)}</div></div>`;}
export function render(){
 const style=`<style>.fixed.inset-0{position:relative!important;inset:auto!important;height:auto!important;background:transparent!important;backdrop-filter:none!important;padding:0!important}</style>`;
 return `${style}<div class="bg-slate-100 p-4 font-sans">${banner}
  ${block('1. User ID + password (ya Google)', 'login', {email:'ecommerceunickdigital@gmail.com',password:'app-password'})}
  ${block('2. 4-digit PIN set (agli baar ke liye)', 'pin', {pin:'4821'})}
  ${block('3. Agli baar: PIN se seedha unlock', 'unlock', {pin:'4821'})}
 </div>`;
}
