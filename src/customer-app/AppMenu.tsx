import React,{useEffect,useRef,useState}from'react';
import{Menu,X,Search,User,ShoppingCart,Heart,Package,LayoutGrid,MapPin,MessageCircle,Info,Undo2,ChevronDown,ArrowLeft,Filter,Check}from'lucide-react';
import{APP_LOGO}from'./logo';

export type AppTab='home'|'categories'|'cart'|'orders'|'profile';
export type AppMode='all'|'picked'|'reorder'|'wishlist'|'photo';
type Lang='en'|'hi'|'bn';

const CATEGORIES:[string,string][]=[['all','All products'],['kitchen','Kitchen'],['sports','Sports'],['industrial','Industrial'],['wholesale','Other wholesale'],['rajkot','UDECS B2B Wholesale']];
const LANGS:[Lang,string][]=[['en','English'],['hi','हिन्दी'],['bn','বাংলা']];

const SUPPORT='https://wa.me/919845485437?text=Hi%20UDECS%2C%20I%20need%20help%20with%20my%20UDECS%20for%20You%20order';

interface TopBarProps{
  tab:AppTab;
  wishCount:number;
  cartCount:number;
  query:string;
  onQuery:(v:string)=>void;
  category:string;
  onCategory:(id:string)=>void;
  onTab:(t:AppTab)=>void;
  onMode:(m:AppMode)=>void;
  language:string;
  onLanguage:(l:Lang)=>void;
  watermark?:string[];
}

/**
 * Flipkart-style shop chrome for the UDECS for You app: hamburger + drawer,
 * search with a category dropdown, account and cart. UDECS colours and logo only,
 * no third-party brand assets.
 */
export function AppTopBar(p:TopBarProps){
  const[open,setOpen]=useState(false);
  const[catOpen,setCatOpen]=useState(false);
  const panel=useRef<HTMLDivElement|null>(null);
  const menuBtn=useRef<HTMLButtonElement|null>(null);

  useEffect(()=>{
    if(!open)return;
    const onKey=(e:KeyboardEvent)=>{if(e.key==='Escape')setOpen(false)};
    document.addEventListener('keydown',onKey);
    const prev=document.body.style.overflow;document.body.style.overflow='hidden';
    const first=panel.current?.querySelector<HTMLElement>('button,a,select');
    first?.focus();
    return()=>{document.removeEventListener('keydown',onKey);document.body.style.overflow=prev;menuBtn.current?.focus()};
  },[open]);

  const go=(fn:()=>void)=>{setOpen(false);setCatOpen(false);fn()};
  const catLabel=CATEGORIES.find(c=>c[0]===p.category)?.[1]||'All categories';
  const onHome=p.tab==='home'||p.tab==='categories';

  return <>
    <header className="app-header fk-head">
      <div className="fk-row fk-row-top">
        <button ref={menuBtn} className="fk-icon fk-burger" aria-label="Open menu" aria-expanded={open} aria-controls="fk-drawer" onClick={()=>setOpen(true)}><Menu size={22}/></button>
        {!onHome&&<button className="fk-icon" aria-label="Back to shopping" onClick={()=>p.onTab('home')}><ArrowLeft size={20}/></button>}
        <button className="fk-brand" onClick={()=>go(()=>p.onTab('home'))} aria-label="UDECS for You home">
          <img src={APP_LOGO} alt="UDECS for You" className="app-logo"/>
          <span><b>UDECS</b><small>for You</small></span>
        </button>
        <div className="fk-actions">
          <button className="fk-icon" aria-label="My account" onClick={()=>go(()=>p.onTab('profile'))}><User size={21}/></button>
          <button className="fk-icon fk-cart" aria-label={`Open cart, ${p.cartCount} items`} onClick={()=>go(()=>p.onTab('cart'))}><ShoppingCart size={21}/>{p.cartCount>0&&<span>{p.cartCount}</span>}</button>
        </div>
      </div>
      <div className="fk-row fk-row-find">
        <label className="fk-search">
          <Search size={18} aria-hidden="true"/>
          <input value={p.query} onChange={e=>p.onQuery(e.target.value)} placeholder="Search for products, brands and more" aria-label="Search the full product catalog"/>
        </label>
        <div className="fk-cat">
          <button className="fk-cat-btn" aria-expanded={catOpen} aria-haspopup="listbox" onClick={()=>setCatOpen(v=>!v)}><span>{catLabel}</span><ChevronDown size={15}/></button>
          {catOpen&&<ul className="fk-cat-list" role="listbox" aria-label="Product categories">
            {CATEGORIES.map(([id,label])=><li key={id}><button role="option" aria-selected={p.category===id} className={p.category===id?'on':''} onClick={()=>go(()=>{p.onCategory(id);if(p.tab!=='home'&&p.tab!=='categories')p.onTab('categories')})}>{label}{p.category===id&&<Check size={14}/>}</button></li>)}
          </ul>}
        </div>
      </div>
    </header>

    {open&&<div className="fk-scrim" onClick={()=>setOpen(false)} aria-hidden="true"/>}
    <div id="fk-drawer" ref={panel} className={`fk-drawer${open?' on':''}`} role="dialog" aria-modal="true" aria-label="Shop menu" aria-hidden={!open}>
      {(p.watermark||[]).length>0&&<div className="fk-wm" aria-hidden="true">{(p.watermark||[]).slice(0,6).map((src,i)=><img key={i} src={src} alt="" loading="lazy" style={{filter:'grayscale(.55) contrast(1.05)',WebkitMaskImage:'radial-gradient(closest-side, #000 40%, transparent 76%)',maskImage:'radial-gradient(closest-side, #000 40%, transparent 76%)'}}/>)}</div>}
      <div className="fk-drawer-top">
        <span><b>UDECS</b><small>for You</small></span>
        <button className="fk-icon" aria-label="Close menu" onClick={()=>setOpen(false)}><X size={20}/></button>
      </div>
      <div className="fk-drawer-body">
        <section>
          <h4>Shop by category</h4>
          {CATEGORIES.map(([id,label])=><button key={id} className={`fk-item${p.category===id?' on':''}`} onClick={()=>go(()=>{p.onCategory(id);p.onMode('all');if(p.tab!=='home'&&p.tab!=='categories')p.onTab('categories')})}><LayoutGrid size={17}/>{label}</button>)}
        </section>
        <section>
          <h4>My UDECS</h4>
          <button className="fk-item" onClick={()=>go(()=>p.onTab('orders'))}><Package size={17}/>My orders</button>
          <button className="fk-item" onClick={()=>go(()=>{p.onTab('home');p.onMode('wishlist')})}><Heart size={17}/>Wishlist{p.wishCount>0&&<em>{p.wishCount}</em>}</button>
          <button className="fk-item" onClick={()=>go(()=>p.onTab('cart'))}><ShoppingCart size={17}/>Cart{p.cartCount>0&&<em>{p.cartCount}</em>}</button>
          <button className="fk-item" onClick={()=>go(()=>p.onTab('profile'))}><User size={17}/>Account and profile</button>
          <button className="fk-item" onClick={()=>go(()=>p.onTab('profile'))}><MapPin size={17}/>Saved addresses</button>
        </section>
        <section>
          <h4>Help and information</h4>
          <a className="fk-item" href={SUPPORT} target="_blank" rel="noopener noreferrer" onClick={()=>setOpen(false)}><MessageCircle size={17}/>Customer support</a>
          <a className="fk-item" href="/why-udecs.html" onClick={()=>setOpen(false)}><Info size={17}/>About UDECS</a>
          <a className="fk-item" href="/return-refund-policy.html" onClick={()=>setOpen(false)}><Undo2 size={17}/>Returns and refund policy</a>
        </section>
        <section>
          <h4>Language</h4>
          <div className="fk-langs" role="group" aria-label="App language">
            {LANGS.map(([code,label])=><button key={code} aria-pressed={p.language===code} className={p.language===code?'on':''} onClick={()=>go(()=>p.onLanguage(code))}>{label}</button>)}
          </div>
          <p className="fk-note">Product names show in the selected language.</p>
        </section>
      </div>
    </div>
  </>;
}

/** Sort and filter dropdowns, Flipkart style, for the product list. */
export function AppTools({sort,onSort,inStock,onInStock,count}:{sort:'rel'|'low'|'high';onSort:(s:'rel'|'low'|'high')=>void;inStock:boolean;onInStock:(v:boolean)=>void;count:number}){
  const[open,setOpen]=useState(false);
  const box=useRef<HTMLDivElement|null>(null);
  useEffect(()=>{
    if(!open)return;
    const away=(e:MouseEvent)=>{if(box.current&&!box.current.contains(e.target as Node))setOpen(false)};
    document.addEventListener('mousedown',away);
    return()=>document.removeEventListener('mousedown',away);
  },[open]);
  return <div className="fk-tools" ref={box}>
    <label className="fk-select"><span>Sort</span>
      <select value={sort} onChange={e=>onSort(e.target.value as 'rel'|'low'|'high')} aria-label="Sort products">
        <option value="rel">Relevance</option>
        <option value="low">Price: low to high</option>
        <option value="high">Price: high to low</option>
      </select>
      <ChevronDown size={14} aria-hidden="true"/>
    </label>
    <button className={`fk-filter${inStock?' on':''}`} aria-expanded={open} onClick={()=>setOpen(v=>!v)}><Filter size={15}/>Filter{inStock&&<em>1</em>}</button>
    <span className="fk-count">{count} products</span>
    {open&&<div className="fk-filter-panel" role="group" aria-label="Filters">
      <label><input type="checkbox" checked={inStock} onChange={e=>onInStock(e.target.checked)}/>In stock only</label>
      <button className="fk-clear" onClick={()=>{onInStock(false);setOpen(false)}}>Clear filters</button>
    </div>}
  </div>;
}
