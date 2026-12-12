import React,{useState}from'react';import{ImportPanel}from'./ImportPanel';import{specs}from'./model';
const targets:Record<string,string[]>={erp:['products','expenses','bank','employees','attendance','salary'],crm:['customers','orders','investors','rfq'],orders:['orders'],product_listing:['products'],inventory:['products'],stock_update:['stock'],gst:['gst'],investors:['investors'],rfq:['rfq'],b2b_quotation:['quotation'],hr:['attendance','salary'],collaboration:['tasks'],notifications:['history'],audit:['history'],customers:['customers'],expenses:['expenses'],accounts:['bank'],suppliers:['suppliers']};
// Import lives in a collapsed strip so the list itself always renders first.
// Nothing is read from the server until the strip is opened.
export function ListImport({tab}:{tab:string}){
 const choices=targets[tab];
 const[open,setOpen]=useState(false);
 const[selected,setSelected]=useState(choices?.[0]||'');
 if(!choices)return null;
 return <div className="px-4 sm:px-8 pt-2">
  <details className="rounded-lg border border-slate-300 bg-white" open={open} onToggle={e=>setOpen((e.currentTarget as HTMLDetailsElement).open)}>
   <summary className="cursor-pointer select-none px-3 py-2 text-sm font-semibold text-slate-700">
    Import into this list (PDF / CSV / TXT / XLSX)
    <span className="ml-2 font-normal text-xs text-slate-500">optional · reviewed draft first, original records never overwritten</span>
   </summary>
   {open&&<div className="p-3 border-t border-slate-200">
    <div className="import-panel">
     <label>Import destination
      <select className="biz-input" value={selected} onChange={e=>setSelected(e.target.value)}>
       {choices.map(id=><option key={id} value={id}>{specs[id].label}</option>)}
      </select>
     </label>
     <p className="import-caption">Private reviewed reference draft. No automatic live record promotion. Approved GST references can open the reviewed draft editor. For manual CRM contacts or cloud employees, use the importer inside their actual list below.</p>
     <ImportPanel key={selected} spec={specs[selected]} cloudDraft/>
    </div>
   </div>}
  </details>
 </div>;
}
