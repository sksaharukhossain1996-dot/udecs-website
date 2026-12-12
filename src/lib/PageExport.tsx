import React,{useState}from'react';
import{exportList,LIST_FORMATS,FORMAT_LABELS,type ListFormat}from'./listFiles';
import{useStore}from'../context/StoreContext';
const TITLES:Record<string,string>={overview:'Overview',erp:'ERP - Inventory & Finance',crm:'CRM - Customers',orders:'Orders & Logistics',product_listing:'Product listing',stock_update:'Stock Update',inventory:'Automated Inventory',gst:'GST Reports & Filing',customers:'Customer portal',investors:'Investor Leads',rfq:'B2B Wholesale Inquiry',b2b_quotation:'B2B Customer Quotation',hr:'HR & Payroll',website_control:'Website Control',whatsapp_automation:'WhatsApp Hub',gmail:'Gmail Hub',notifications:'Notifications',collaboration:'Workspace',audit:'Audit Trail',software_health:'Software Health',settings:'PayU & Settings'};
async function logo(){const r=await fetch('/UDECS_Logo_Export.png');if(!r.ok)throw Error('Original logo unavailable. Export stopped.');const b=await r.blob();return new Promise<string>((res,rej)=>{const f=new FileReader();f.onload=()=>res(String(f.result));f.onerror=rej;f.readAsDataURL(b)});}
const clean=(s:string|null|undefined)=>(s||'').replace(/\s+/g,' ').trim();
const SECRET=/password|salt|secret|token|api.?key/i;
function collect(){const bar=document.querySelector('[data-pageexport]');const root=(bar&&(bar.closest('main')||bar.parentElement))||document.body;const out:string[][]=[];
root.querySelectorAll('table').forEach(t=>{if((t as HTMLElement).closest('.import-panel'))return;t.querySelectorAll('tr').forEach(tr=>{const r=Array.from(tr.children).map(c=>clean(c.textContent));if(r.some(Boolean))out.push(r)});out.push([])});
if(!out.some(r=>r.length)){root.querySelectorAll('h1,h2,h3,p,li,label,dt,dd,td').forEach(e=>{const el=e as HTMLElement;if(el.closest('.import-panel,button,[data-pageexport]'))return;if(el.children.length>3)return;const t=clean(el.textContent);if(t&&t.length<400&&!SECRET.test(t.split(':')[0]))out.push([t])})}
return out;}
export const PAGE_EXPORT_TABS=Object.keys(TITLES);
export function PageExport({tab}:{tab:string}){const{company}=useStore();const[busy,setBusy]=useState('');const[msg,setMsg]=useState('');const title=TITLES[tab]||tab;
const run=async(fmt:ListFormat)=>{setBusy(fmt);setMsg('');try{const rows=collect();setMsg(await exportList({title,rows,format:fmt,legalName:company.legalName||'UDECS'}))}catch(e){setMsg((e as Error).message)}finally{setBusy('')}};
return <div data-pageexport className="px-4 sm:px-8 pt-3 flex flex-wrap items-center gap-2"><span className="text-xs font-semibold text-slate-600">Export</span>{LIST_FORMATS.map(f=><button key={f} className="px-3 py-1.5 rounded-lg border text-sm font-semibold" disabled={!!busy} onClick={()=>run(f)}>{busy===f?'Preparing '+FORMAT_LABELS[f]+'...':'Export '+FORMAT_LABELS[f]}</button>)}{msg&&<span className="text-xs">{msg}</span>}</div>;}
