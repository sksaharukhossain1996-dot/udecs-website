import React,{useEffect,useRef}from'react';
import{PRODUCT_PLATE_IDS}from'./productCutIds';

type Item={id:string;plate:boolean};

/**
 * Largest item size that keeps every orb inside the banner with right padding and
 * never lets two orbs touch. Ported from the approved preview (v2): same numbers,
 * measured 0 clip / 0 overlap at 360-1280px.
 */
function fit(wrap:HTMLElement){
 const W=wrap.clientWidth||180,H=wrap.clientHeight||140;
 const sMax=1.12,sMin=0.64,PH=48,MARGIN=0.06,PAD=8;
 const ok=(slots:number,item:number)=>{
  const rx=W/2-item*sMax/2-PAD,ry=H/2-item*sMax/2-PAD;
  if(rx<8||ry<8)return null;
  for(let k=0;k<PH;k++){
   const a=2*Math.PI*k/PH;const boxes:{x:number;y:number;hw:number}[]=[];
   for(let i=0;i<slots;i++){
    const ang=a+2*Math.PI/slots*i,sin=Math.sin(ang),d=(sin+1)/2;
    const sc=sMin+(sMax-sMin)*d;
    boxes.push({x:Math.cos(ang)*rx,y:sin*ry,hw:item*sc/2});
   }
   for(let i=0;i<slots;i++)for(let j=i+1;j<slots;j++){
    const dx=Math.abs(boxes[i].x-boxes[j].x),dy=Math.abs(boxes[i].y-boxes[j].y);
    const need=(boxes[i].hw+boxes[j].hw)*(1+MARGIN);
    if(dx<need&&dy<need)return null;
   }
  }
  return{slots,item,rx,ry,sMin,sMax};
 };
 for(const slots of [5,4,3])for(let item=Math.round(Math.min(W*0.34,H*0.42,112));item>=30;item--){const r=ok(slots,item);if(r)return r;}
 return{slots:3,item:28,rx:8,ry:6,sMin:0.8,sMax:1};
}

/**
 * Rotating showcase of in-stock products for the home hero.
 * `ids` are the transparent cut-outs in /product-cut/<id>.png (photos with no
 * person or unreadable object). `plates` adds the products whose supplier photo
 * keeps its own background, shown on a white tile, from /product-plate/<id>.jpg.
 */
export function ProductOrbit({ids,plates=false,period=26}:{ids:string[];plates?:boolean;period?:number}){
 const host=useRef<HTMLDivElement|null>(null);
 const ringA=useRef<HTMLSpanElement|null>(null);
 const ringB=useRef<HTMLSpanElement|null>(null);
 const [tick,setTick]=React.useState(0);
 useEffect(()=>{const on=()=>setTick(t=>t+1);window.addEventListener('resize',on);return()=>window.removeEventListener('resize',on)},[]);
 const key=ids.join(',')+'|'+plates+'|'+tick;
 useEffect(()=>{
  const stage=host.current;if(!stage||!ids.length)return;
  const list=[...new Set(ids)];
  const items:Item[]=[];
  const plateList=plates?PRODUCT_PLATE_IDS.filter(id=>!list.includes(id)):[];
  const n=Math.max(list.length,plateList.length);
  for(let i=0;i<n;i++){
   if(list[i])items.push({id:list[i],plate:false});
   if(plateList[i])items.push({id:plateList[i],plate:true});
  }
  if(!items.length)return;
  const wrap=stage.parentElement as HTMLElement;
  const cfg=fit(wrap);
  stage.innerHTML='';
  if(ringA.current){ringA.current.style.width=(cfg.rx*2+cfg.item*0.8)+'px';ringA.current.style.height=(cfg.ry*2+cfg.item*0.8)+'px';}
  if(ringB.current){ringB.current.style.width=(cfg.rx*1.4+cfg.item*0.6)+'px';ringB.current.style.height=(cfg.ry*1.4+cfg.item*0.6)+'px';}
  const els:HTMLDivElement[]=[];const imgs:HTMLImageElement[]=[];
  const paint=(img:HTMLImageElement,it:Item)=>{
   if(it.plate){img.className='plate';img.src='/product-plate/'+it.id+'.jpg';}
   else{img.className='';img.src='/product-cut/'+it.id+'.png';}
  };
  for(let i=0;i<cfg.slots;i++){
   const d=document.createElement('div');d.className='orb';
   d.style.width=cfg.item+'px';d.style.height=cfg.item+'px';
   d.style.marginLeft=(-cfg.item/2)+'px';d.style.marginTop=(-cfg.item/2)+'px';
   const img=document.createElement('img');img.alt='';img.decoding='async';
   paint(img,items[i%items.length]);
   d.appendChild(img);stage.appendChild(d);els.push(d);imgs.push(img);
  }
  let cursor=cfg.slots,raf=0;const t0=performance.now();
  const place=(i:number,ang:number)=>{
   const sin=Math.sin(ang),depth=(sin+1)/2;
   const sc=cfg.sMin+(cfg.sMax-cfg.sMin)*depth;
   els[i].style.transform=`translate(${(Math.cos(ang)*cfg.rx).toFixed(1)}px,${(sin*cfg.ry).toFixed(1)}px) scale(${sc.toFixed(3)})`;
   els[i].style.zIndex=String(10+Math.round(depth*100));
   els[i].style.opacity=String(0.55+0.45*depth);
   return depth;
  };
  // Place every orb before the first paint so a re-mount never shows them stacked.
  els.forEach((_el,i)=>place(i,(2*Math.PI/cfg.slots)*i));
  const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce){/* static layout above */}
  else{
   const swapping:boolean[]=new Array(cfg.slots).fill(false);
   const step=(now:number)=>{
    const a=((now-t0)/1000)*(2*Math.PI/period);
    for(let i=0;i<cfg.slots;i++){
     const ang=a+(2*Math.PI/cfg.slots)*i;
     const depth=place(i,ang);
     if(depth<0.2&&!swapping[i]){swapping[i]=true;paint(imgs[i],items[cursor%items.length]);cursor++;}
     else if(depth>0.45&&swapping[i])swapping[i]=false;
    }
    raf=requestAnimationFrame(step);
   };
   raf=requestAnimationFrame(step);
  }
  return ()=>{cancelAnimationFrame(raf);stage.innerHTML='';};
 },[key,ids,plates,period]);
 return <div className="hero-orbit" aria-hidden="true">
  <span className="orbit a" ref={ringA}/><span className="orbit b" ref={ringB}/>
  <div className="stage" ref={host}/>
 </div>;
}
