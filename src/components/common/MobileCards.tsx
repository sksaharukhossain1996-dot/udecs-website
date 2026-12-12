import React from 'react';
// One card layout for every list on phones. Desktop keeps its table; this
// component only renders under 640px, so no horizontal scrolling is needed.
export type MobileCardField={label:string;value:React.ReactNode;emphasis?:boolean};
export type MobileCard={key:string;title:React.ReactNode;subtitle?:React.ReactNode;fields:MobileCardField[];status?:React.ReactNode;action?:React.ReactNode;note?:React.ReactNode};
export function MobileCards({cards,empty}:{cards:MobileCard[];empty?:string}){
 if(!cards.length)return <p className="sm:hidden p-4 bg-white border rounded-lg text-sm text-slate-600">{empty||'No records in this filter.'}</p>;
 return <div className="sm:hidden space-y-2 w-full max-w-full overflow-hidden">
  {cards.map(card=><article key={card.key} className="bg-white border border-slate-300 rounded-lg p-3 space-y-2 w-full max-w-full min-w-0 overflow-hidden" style={{maxWidth:'100%',minWidth:0}}>
   <div className="flex items-start justify-between gap-2">
    <div className="min-w-0"><p className="font-bold text-[13px] leading-tight break-all" style={{overflowWrap:'anywhere'}}>{card.title}</p>{card.subtitle&&<p className="text-[11px] text-slate-500 break-words mt-0.5">{card.subtitle}</p>}</div>
    {card.status&&<div className="shrink-0">{card.status}</div>}
   </div>
   <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 w-full max-w-full" style={{gridTemplateColumns:'minmax(0,1fr) minmax(0,1fr)'}}>
    {card.fields.map(f=><div key={f.label} className="min-w-0">
     <dt className="text-[10px] uppercase tracking-wide text-slate-500">{f.label}</dt>
     <dd className={(f.emphasis?'text-[15px] font-bold':'text-[12px] font-semibold')+' break-words'} style={{overflowWrap:'anywhere'}}>{f.value}</dd>
    </div>)}
   </dl>
   {card.note&&<p className="text-[11px] text-slate-600 break-words">{card.note}</p>}
   {card.action&&<div className="pt-1">{card.action}</div>}
  </article>)}
 </div>;
}
