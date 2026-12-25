import {isBundledAuditExample} from '../../lib/auditEvidence';
import {readCatalogCount} from '../../firebase/catalogIndex';
import {fetchInventoryCost, inr, type InventoryCostSummary} from '../../lib/inventoryCost';
import React,{useState} from 'react';
import {dashboardSummary,orderCreationMonth} from '../../lib/dashboardSummary';
import { useStore } from '../../context/StoreContext';
import { AdminTab } from './AdminSidebar';
import {
  TrendingUp,
  ShoppingBag,
  Boxes,
  AlertTriangle,
  FileSpreadsheet,
  Users,
  CreditCard,
  ArrowUpRight,
  ShieldCheck,
  Clock,
  Printer,
  PackagePlus,
  Activity,
  Zap,
} from 'lucide-react';

interface AdminOverviewProps {
  onNavigate: (tab: AdminTab) => void;
}

export const AdminOverview: React.FC<AdminOverviewProps> = ({ onNavigate }) => {
  const { orders, products, employees, auditLogs, formatPrice, company, language, loadProductsOnce } = useStore();
  // Dashboard numbers come from the KV-backed catalog cards: no collection listener.
  React.useEffect(() => { void loadProductsOnce(); }, [loadProductsOnce]);
  // Total SKUs in the inventory (hidden rows included) so the stock cards can say which
  // population they count. An aggregate count, cached, so it costs a couple of reads not a scan.
  const [inventorySkus,setInventorySkus]=useState(0);
  React.useEffect(()=>{let live=true;readCatalogCount(true).then(n=>{if(live&&Number.isFinite(Number(n)))setInventorySkus(Number(n));}).catch(()=>{});return()=>{live=false;};},[]);

  // Boss 25 Dec 4:12 PM: stock card also shows what the stock cost and what it can earn.
  // Cost price = supplier source rate (Wukusy sync); SKUs without a cost price are
  // counted separately and left out of the totals, never treated as zero.
  const [costSum,setCostSum]=useState<InventoryCostSummary|null>(null);
  React.useEffect(()=>{let live=true;fetchInventoryCost().then(v=>{if(live)setCostSum(v);}).catch(()=>{});return()=>{live=false;};},[]);
  const recordedAuditLogs=auditLogs.filter(log=>!isBundledAuditExample(log));
  const [month,setMonth]=useState(()=>orderCreationMonth(new Date().toISOString()));
  const summary=dashboardSummary(orders,month);
  const totalSales=summary.recordedValue,totalGstCollected=summary.paidValue,pendingOrders=summary.pending;
  const lowStockProducts=products.filter(p=>Number.isFinite(p.stock)&&p.stock<=p.minStockAlert);
  const totalInventoryValue=products.filter(p=>Number.isFinite(p.price)&&Number.isFinite(p.stock)&&p.stock>=0).reduce((n,p)=>n+p.price*p.stock,0);

  // Boss 3:34 PM: Overview = preview jaisa home, real data ke saath.
  const istDay=(iso:string)=>{const d=new Date(iso);if(isNaN(d.getTime()))return '';try{return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);}catch{return '';}};
  const dayKeys=Array.from({length:7},(_,i)=>istDay(new Date(Date.now()-(6-i)*86400000).toISOString()));
  const todayKey=dayKeys[6], yKey=dayKeys[5];
  const liveOrders=orders.filter(o=>o.orderStatus!=='cancelled');
  const todayOrders=liveOrders.filter(o=>istDay(o.createdAt)===todayKey);
  const yOrders=liveOrders.filter(o=>istDay(o.createdAt)===yKey);
  const sumOf=(list:typeof orders)=>list.reduce((n,o)=>n+(Number(o.totalAmount)||0),0);
  const revenueToday=sumOf(todayOrders), revenueY=sumOf(yOrders), gstToday=todayOrders.reduce((n,o)=>n+(Number(o.totalGst)||0),0);
  const pendingFulfilment=orders.filter(o=>['pending','processing','packed'].includes(o.orderStatus)).length;
  const lowStockSorted=[...lowStockProducts].sort((a,b)=>a.stock-b.stock);
  // Boss 25 Dec: the Overview counters must agree with the Inventory tab and with the
  // stock alert cards below them. Inventory counts every row at or below its alert level
  // (including 0 stock), so the same rule is used here instead of a second, narrower one.
  const stockNum=(v:any)=>{const n=Number(v);return Number.isFinite(n)?n:null;};
  const lowOnlyList=products.filter(p=>{const st=stockNum(p.stock),al=stockNum(p.minStockAlert);return st!==null&&al!==null&&st<=al;}).sort((a,b)=>Number(a.stock)-Number(b.stock));
  const outOfStockList=products.filter(p=>{const st=stockNum(p.stock);return st!==null&&st<=0;});
  const recentOrders=[...orders].sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||''))).slice(0,8);
  const week=dayKeys.map((k,i)=>{const list=liveOrders.filter(o=>istDay(o.createdAt)===k);return {key:k,label:['Sun','Mon','Tue','Wed','Thu','Fri','Sat'][new Date(k+'T12:00:00+05:30').getDay()],count:list.length,value:sumOf(list),isToday:i===6};});
  const maxWeek=Math.max(1,...week.map(w=>w.value));
  const payLabel=(m:string)=>({udecspay:'UDECS Pay',payu:'PayU',cod:'COD',upi:'UPI',card:'Card',netbanking:'Bank'}[m]||String(m||'—').toUpperCase());
  const statusLabel=(st:string)=>({pending:'AWAITING',processing:'PROCESSING',packed:'PACKED',shipped:'SHIPPED',delivered:'DELIVERED',cancelled:'CANCELLED'}[st]||String(st||'—').toUpperCase());
  const deltaPct=(now:number,prev:number)=>prev>0?Math.round(((now-prev)/prev)*100):(now>0?100:0);
  const ordersDelta=deltaPct(todayOrders.length,yOrders.length), revenueDelta=deltaPct(revenueToday,revenueY);
  const istTime=(iso:string)=>{const d=new Date(iso);if(isNaN(d.getTime()))return '—';try{return new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:false}).format(d);}catch{return '—';}};
  const latestActivity=[...recordedAuditLogs].sort((a,b)=>String(b.timestamp||'').localeCompare(String(a.timestamp||''))).slice(0,6);
  const liveCatalog=products.length;
  const totalSkus=inventorySkus>liveCatalog?inventorySkus:liveCatalog;
  const stockScope=(rule:string)=>totalSkus>liveCatalog
    ?`${rule} · live catalog ${liveCatalog.toLocaleString('en-IN')} of ${totalSkus.toLocaleString('en-IN')} SKUs`
    :`${rule} · ${liveCatalog.toLocaleString('en-IN')} live catalog SKUs`;
  const kpiTiles=[
    {label:'Orders today',value:String(todayOrders.length),note:`${ordersDelta>=0?'+':''}${ordersDelta}% vs yesterday (${yOrders.length})`,icon:ShoppingBag,tone:'#3C6656'},
    {label:'Revenue today (incl. GST)',value:formatPrice(revenueToday),note:`GST ${formatPrice(gstToday)} · ${revenueDelta>=0?'+':''}${revenueDelta}% vs yesterday`,icon:TrendingUp,tone:'#A87C1F'},
    {label:'Pending fulfilment',value:String(pendingFulfilment),note:'pending + processing + packed',icon:Boxes,tone:'#1E4E7E'},
    {label:'Low stock',value:String(lowOnlyList.length),note:stockScope('at or below its alert level'),icon:AlertTriangle,tone:'#B3261E'},
    {label:'Out of stock',value:String(outOfStockList.length),note:stockScope('at 0 stock'),icon:Boxes,tone:'#6B7280'},
  ];


  return (
    <div className="p-6 sm:p-8 space-y-6 max-w-7xl mx-auto">
      {/* Page Title & Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#CBCFB9]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black font-heading text-[#0F1913]">
            {language === 'bn' ? 'এক্সিকিউটিভ ড্যাশবোর্ড ও অ্যানালিটিক্স' : 'Business Performance & Executive Analytics'}
          </h1>
          <p className="text-xs text-[#565F52] mt-0.5">
            {company.legalName} · Live Node: <span className="font-mono font-bold text-[#3C6656]">{company.domain}</span> · GST: {company.gstin}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#FBFAF5] text-[#8A6A1E] border border-[#CBCFB9] text-xs font-semibold">
            <span className="w-2 h-2 rounded-full bg-[#C98A1E]"></span>
            Panel gateway not configured - store checkout uses UDECS Pay / PayU
          </span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#FBFAF5] text-[#8A6A1E] border border-[#CBCFB9] text-xs font-semibold">
            Courier sync not verified
          </span>
        </div>
      </div>

      {/* Boss 3:34 PM: preview jaisa Overview home - real data, sirf Management portal */}
      <div className="grid grid-cols-2 xl:grid-cols-5 gap-3 sm:gap-4">
        {kpiTiles.map(t=>(
          <div key={t.label} className="bg-white p-3 sm:p-4 rounded-lg border border-[#CBCFB9] shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#565F52]">{t.label}</span>
              <span className="p-1.5 rounded" style={{background:t.tone+'1a',color:t.tone}}><t.icon className="w-4 h-4"/></span>
            </div>
            <div className="text-xl sm:text-2xl font-black text-[#0F1913]">{t.value}</div>
            <div className="mt-1 text-[11px] text-[#565F52]">{t.note}</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white rounded-lg border border-[#CBCFB9] shadow-xs overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#CBCFB9]">
            <h3 className="font-heading font-bold text-sm text-[#0F1913] uppercase tracking-wider">Recent orders</h3>
            <button onClick={()=>onNavigate('orders')} className="btn btn-link">Open Orders →</button>
          </div>
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-[11px] table-fixed">
              <colgroup><col style={{width:'86px'}}/><col/><col style={{width:'38px'}}/><col style={{width:'74px'}}/><col style={{width:'74px'}}/><col style={{width:'88px'}}/></colgroup>
              <thead className="bg-[#F1F0E8] text-[#565F52]">
                <tr>
                  <th className="text-left px-3 py-2 font-bold">Order ID</th>
                  <th className="text-left px-3 py-2 font-bold">Customer</th>
                  <th className="text-center px-3 py-2 font-bold">Items</th>
                  <th className="text-right px-3 py-2 font-bold">Amount</th>
                  <th className="text-center px-3 py-2 font-bold">Payment</th>
                  <th className="text-center px-3 py-2 font-bold">Status</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.length===0&&<tr><td colSpan={6} className="px-3 py-6 text-center text-[#565F52]">Abhi koi order record nahi hai.</td></tr>}
                {recentOrders.map(o=>(
                  <tr key={o.id} className="border-t border-[#CBCFB9]/60">
                    <td className="px-2 py-2 font-mono text-[10px] text-[#0F1913] truncate">{o.invoiceNumber||o.id.slice(-8)}</td>
                    <td className="px-2 py-2 text-[#0F1913] truncate">{o.customerName||'—'}</td>
                    <td className="px-1 py-2 text-center text-[#565F52]">{o.items?.length||0}</td>
                    <td className="px-2 py-2 text-right font-bold text-[#0F1913] truncate">{formatPrice(Number(o.totalAmount)||0)}</td>
                    <td className="px-1 py-2 text-center"><span className="inline-block px-1.5 py-0.5 rounded-full bg-[#E4E8D9] text-[#3C6656] text-[10px] font-bold whitespace-nowrap">{payLabel(o.paymentMethod)}</span></td>
                    <td className="px-1 py-2 text-center"><span className={`inline-block px-1.5 py-0.5 rounded-full text-[9px] font-bold whitespace-nowrap ${o.paymentStatus==='paid'?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-900'}`}>{o.paymentStatus==='paid'?'PAID':statusLabel(o.orderStatus)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="sm:hidden divide-y divide-[#CBCFB9]/60">
            {recentOrders.length===0&&<p className="px-4 py-6 text-center text-xs text-[#565F52]">Abhi koi order record nahi hai.</p>}
            {recentOrders.map(o=>(
              <div key={'m-'+o.id} className="px-4 py-3 space-y-1">
                <p className="font-mono text-[11px] font-bold text-[#0F1913]">{o.invoiceNumber||o.id.slice(-8)}</p>
                <p className="text-xs text-[#0F1913]"><span className="text-[#565F52]">Customer: </span>{o.customerName||'—'}</p>
                <p className="text-xs text-[#0F1913]"><span className="text-[#565F52]">Amount: </span><strong>{formatPrice(Number(o.totalAmount)||0)}</strong> <span className="text-[#565F52]">· {o.items?.length||0} item(s)</span></p>
                <p className="text-xs"><span className="text-[#565F52]">Payment: </span><span className="inline-block px-1.5 py-0.5 rounded-full bg-[#E4E8D9] text-[#3C6656] text-[10px] font-bold">{payLabel(o.paymentMethod)}</span></p>
                <p className="text-xs"><span className="text-[#565F52]">Status: </span><span className={`inline-block px-1.5 py-0.5 rounded-full text-[10px] font-bold ${o.paymentStatus==='paid'?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-900'}`}>{o.paymentStatus==='paid'?'PAID':statusLabel(o.orderStatus)}</span></p>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-lg border border-[#CBCFB9] shadow-xs">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#CBCFB9]">
            <h3 className="font-heading font-bold text-sm text-[#0F1913] uppercase tracking-wider">Stock alerts</h3>
            <button onClick={()=>onNavigate('inventory')} className="btn btn-link">Inventory →</button>
          </div>
          <div className="p-3 space-y-2">
            {lowStockSorted.length===0&&<p className="text-xs text-[#565F52] px-1 py-3">Koi item alert level par nahi hai.</p>}
            {lowStockSorted.slice(0,5).map(p=>(
              <div key={p.id} className="flex items-center justify-between gap-2 p-2 rounded bg-[#FBFAF5] border border-[#CBCFB9]/70">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold text-[#0F1913] truncate">{p.name}</p>
                  <p className="text-[10px] text-[#565F52] font-mono truncate">{p.sku}</p>
                </div>
                <span className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${p.stock<=0?'bg-red-100 text-red-800':'bg-amber-100 text-amber-900'}`}>{p.stock<=0?'OUT OF STOCK':`${p.stock} LEFT`}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 bg-white rounded-lg border border-[#CBCFB9] shadow-xs">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[#CBCFB9]">
            <h3 className="font-heading font-bold text-sm text-[#0F1913] uppercase tracking-wider">This week</h3>
            <span className="text-[11px] text-[#565F52]">order value, day-wise (India time)</span>
          </div>
          <div className="p-4 flex items-end justify-between gap-2 h-44">
            {week.map(w=>(
              <div key={w.key} className="flex-1 flex flex-col items-center justify-end gap-1 h-full">
                <span className="text-[10px] font-bold text-[#0F1913]">{w.count}</span>
                <div className="w-full rounded-t" style={{height:`${Math.max(4,Math.round((w.value/maxWeek)*100))}%`,background:w.isToday?'#3C6656':'#B9BFAE'}} title={`${w.label}: ${formatPrice(w.value)}`}/>
                <span className={`text-[10px] font-semibold ${w.isToday?'text-[#0F1913]':'text-[#565F52]'}`}>{w.label}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-lg border border-[#CBCFB9] shadow-xs">
          <div className="px-4 py-3 border-b border-[#CBCFB9]"><h3 className="font-heading font-bold text-sm text-[#0F1913] uppercase tracking-wider">Quick actions</h3></div>
          <div className="p-3 space-y-2">
            <button onClick={()=>onNavigate('orders')} className="w-full flex items-center gap-2 px-3 py-2.5 rounded border border-[#CBCFB9] bg-[#FBFAF5] hover:bg-[#E4E8D9] text-left text-xs font-bold text-[#0F1913]"><Zap className="w-4 h-4 text-[#A87C1F]"/>Save order &amp; continue to UDECS Pay</button>
            <button onClick={()=>onNavigate('gst')} className="w-full flex items-center gap-2 px-3 py-2.5 rounded border border-[#CBCFB9] bg-[#FBFAF5] hover:bg-[#E4E8D9] text-left text-xs font-bold text-[#0F1913]"><Printer className="w-4 h-4 text-[#3C6656]"/>Print GST invoice</button>
            <button onClick={()=>onNavigate('inventory')} className="w-full flex items-center gap-2 px-3 py-2.5 rounded border border-[#CBCFB9] bg-[#FBFAF5] hover:bg-[#E4E8D9] text-left text-xs font-bold text-[#0F1913]"><PackagePlus className="w-4 h-4 text-[#B3261E]"/>Restock low item</button>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-lg border border-[#CBCFB9] shadow-xs">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#CBCFB9]">
          <h3 className="font-heading font-bold text-sm text-[#0F1913] uppercase tracking-wider">Latest activity</h3>
          <button onClick={()=>onNavigate('audit')} className="btn btn-link">Full audit trail →</button>
        </div>
        <div className="divide-y divide-[#CBCFB9]/60">
          {latestActivity.length===0&&<p className="px-4 py-5 text-xs text-[#565F52]">Is browser me abhi koi activity record nahi hui.</p>}
          {latestActivity.map(log=>(
            <div key={log.id} className="px-4 py-2.5 flex items-start gap-3 text-xs">
              <span className="font-mono text-[10px] text-[#565F52] shrink-0 pt-0.5">{istTime(log.timestamp)}</span>
              <Activity className="w-3.5 h-3.5 text-[#3C6656] shrink-0 mt-0.5"/>
              <div className="min-w-0">
                <p className="font-bold text-[#0F1913] truncate">{log.action}</p>
                <p className="text-[10px] text-[#565F52] truncate">{log.module||log.details||'—'} · {log.userName||log.user||'user not recorded'}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
      <p className="text-[11px] text-[#565F52] flex items-center gap-1"><Clock className="w-3 h-3"/>Recorded orders only (cancelled excluded). Not bank settlement, profit or GST liability.</p>

      <details className="rounded border bg-amber-50/60 p-3">
        <summary className="cursor-pointer text-xs font-bold text-[#0F1913]">Detailed month report (bookkeeping view)</summary>
        <div className="pt-3 space-y-6">
      <div className="rounded border bg-amber-50 p-4 text-sm space-y-2"><label>Order creation month (India time): <input type="month" className="border rounded p-2" value={month} onChange={e=>setMonth(e.target.value)}/></label><p>Loaded-view bookkeeping only. Not a full-period report, bank settlement, profit or final tax liability. Demo/test and cancelled orders excluded from the amounts below. Paid status is recorded in the order, not proof of bank credit. Refunds are not netted.</p>{summary.invalid>0&&<p role="alert">{summary.invalid} loaded records have invalid dates or amounts and are excluded.</p>}</div>
      {/* KPI Stat Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Sales */}
        <div className="bg-white p-5 rounded-lg border border-[#CBCFB9] shadow-xs">
          <div className="flex items-center justify-between text-[#565F52] mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Recorded order value</span>
            <div className="p-2 bg-[#3C6656]/10 text-[#3C6656] rounded-md">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-[#0F1913] font-sans">
            {formatPrice(totalSales)}
          </div>
          <div className="mt-2 text-[11px] text-[#3C6656] flex items-center gap-1 font-semibold">
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>{summary.active.length} active recorded orders · growth not calculated</span>
          </div>
        </div>

        {/* GST Tax Collected */}
        <div className="bg-white p-5 rounded-lg border border-[#CBCFB9] shadow-xs">
          <div className="flex items-center justify-between text-[#565F52] mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Recorded paid order value</span>
            <div className="p-2 bg-[#CC9A2E]/10 text-[#A87C1F] rounded-md">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-[#0F1913] font-sans">
            {formatPrice(totalGstCollected)}
          </div>
          <div className="mt-2 text-[11px] text-[#565F52] flex items-center justify-between">
            <span>Not settlement or GST liability</span>
            <button
              onClick={() => onNavigate('gst')}
              className="text-[#A87C1F] font-bold underline hover:text-[#0F1913]"
            >
              Draft tax summary
            </button>
          </div>
        </div>

        {/* Pending Shipments */}
        <div className="bg-white p-5 rounded-lg border border-[#CBCFB9] shadow-xs">
          <div className="flex items-center justify-between text-[#565F52] mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Pending Fulfillment</span>
            <div className="p-2 bg-[#E4E8D9] text-[#3C6656] rounded-md">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-[#0F1913]">
            {pendingOrders.length}
          </div>
          <div className="mt-2 text-[11px] text-[#565F52] flex items-center justify-between">
            <span>Manual fulfillment status, carrier not verified</span>
            <button
              onClick={() => onNavigate('orders')}
              className="text-[#3C6656] font-bold underline hover:text-[#0F1913]"
            >
              Review orders
            </button>
          </div>
        </div>

        {/* Inventory Retail-price stock estimate & Low Stock Alert */}
        <div className="bg-white p-5 rounded-lg border border-[#CBCFB9] shadow-xs">
          <div className="flex items-center justify-between text-[#565F52] mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider">Retail-price stock estimate</span>
            <div className="p-2 bg-amber-100 text-amber-800 rounded-md">
              <Boxes className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-[#0F1913]">
            {formatPrice(totalInventoryValue)}<span className="block text-xs font-normal mt-1">Retail list price, not purchase cost or audited asset value</span>
          </div>
          {costSum && (
            <div className="mt-2 space-y-0.5 text-[11px] text-[#565F52]">
              <div>Inventory cost: <strong className="text-[#0F1913]">{inr(costSum.totals.inventoryCost)}</strong> on {costSum.counts.costKnown} in-stock SKUs</div>
              <div>Potential profit: <strong className="text-[#3C6656]">{inr(costSum.totals.potentialProfit)}</strong> (selling value {inr(costSum.totals.sellingValueCostKnown)})</div>
              {costSum.counts.costUnknown > 0 && <div className="text-amber-800">{costSum.counts.costUnknown} in-stock SKUs have no cost price - not counted as zero</div>}
            </div>
          )}
          <div className="mt-2 text-[11px] flex items-center justify-between">
            {lowStockProducts.length > 0 ? (
              <span className="text-amber-700 font-bold flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5" />
                {lowStockProducts.length} low stock SKUs
              </span>
            ) : (
              <span className="text-[#3C6656] font-semibold">No low-stock flag in loaded view</span>
            )}
            <button
              onClick={() => onNavigate('inventory')}
              className="text-[#A87C1F] font-bold underline"
            >
              Restock
            </button>
          </div>
        </div>
      </div>

      {/* Quick Access Action Bar */}
      <div className="bg-[#EEF0E7] p-4 rounded-lg border border-[#CBCFB9] flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-bold text-[#0F1913] uppercase tracking-wider">
          Quick Management Actions:
        </span>
        <div className="flex flex-wrap gap-2 text-xs">
          <button
            onClick={() => onNavigate('website_control')}
            className="bg-[#CC9A2E] hover:bg-[#A87C1F] text-[#0F1913] px-3.5 py-1.5 rounded font-bold transition-colors shadow-xs flex items-center gap-1.5"
          >
            <span>🔗 Edit Website Texts & Sell via Link</span>
          </button>
          <button
            onClick={() => onNavigate('orders')}
            className="bg-[#182620] hover:bg-[#0F1913] text-white px-3 py-1.5 rounded font-semibold transition-colors"
          >
            Review orders & packing slip
          </button>
          <button
            onClick={() => onNavigate('gmail')}
            className="bg-red-50 hover:bg-red-100 text-red-800 border border-red-200 px-3 py-1.5 rounded font-semibold transition-colors flex items-center gap-1.5"
          >
            <span>✉️ Gmail Workspace Hub</span>
          </button>
          <button
            onClick={() => onNavigate('inventory')}
            className="bg-white hover:bg-[#E4E8D9] text-[#0F1913] border border-[#CBCFB9] px-3 py-1.5 rounded font-semibold transition-colors"
          >
            + Update Inventory Stock
          </button>
          <button
            onClick={() => onNavigate('gst')}
            className="bg-white hover:bg-[#E4E8D9] text-[#0F1913] border border-[#CBCFB9] px-3 py-1.5 rounded font-semibold transition-colors"
          >
            Review draft tax summary
          </button>
          <button
            onClick={() => onNavigate('hr')}
            className="bg-white hover:bg-[#E4E8D9] text-[#0F1913] border border-[#CBCFB9] px-3 py-1.5 rounded font-semibold transition-colors"
          >
            Cloud HR ({employees.length} Staff)
          </button>
        </div>
      </div>

      {/* Two Columns: Recent Orders and Real-time Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Orders */}
        <div className="lg:col-span-7 bg-white p-5 rounded-lg border border-[#CBCFB9] shadow-xs">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#CBCFB9]">
            <h3 className="font-heading font-bold text-sm text-[#0F1913] uppercase tracking-wider">
              Selected month orders
            </h3>
            <button
              onClick={() => onNavigate('orders')}
              className="btn btn-link"
            >
              View All Orders →
            </button>
          </div>

          <div className="divide-y divide-[#CBCFB9]/40 text-xs">
            {summary.selected.slice(0, 5).map((ord) => (
              <div key={ord.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-[#0F1913]">{ord.id}</span>
                    <span className="text-[10px] bg-[#E4E8D9] text-[#182620] px-1.5 py-0.5 rounded font-medium uppercase">
                      {ord.paymentMethod}
                    </span>
                  </div>
                  <p className="text-[11px] text-[#565F52] mt-0.5">
                    {ord.customerName} ({ord.city}) · {ord.items.length} items
                  </p>
                </div>

                <div className="text-right">
                  <span className="font-bold text-sm text-[#0F1913]">
                    {formatPrice(ord.totalAmount)}
                  </span>
                  <div className="mt-0.5">
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded uppercase ${
                        ord.orderStatus === 'delivered'
                          ? 'bg-green-100 text-green-800'
                          : ord.orderStatus === 'shipped'
                          ? 'bg-[#E4E8D9] text-[#3C6656]'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {ord.orderStatus}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Audit Log Stream */}
        <div className="lg:col-span-5 bg-white p-5 rounded-lg border border-[#CBCFB9] shadow-xs">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#CBCFB9]">
            <h3 className="font-heading font-bold text-sm text-[#0F1913] uppercase tracking-wider">
              System Audit Trail
            </h3>
            <button
              onClick={() => onNavigate('audit')}
              className="btn btn-link"
            >
              Loaded recorded log ({recordedAuditLogs.length}) →
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <p>Browser-recorded entries only, not a complete server audit. Bundled examples are hidden; retained in Audit.</p>
            {recordedAuditLogs.slice(0, 5).map((log) => (
              <div key={log.id} className="p-2.5 rounded bg-[#FBFAF5] border border-[#CBCFB9]/70">
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="font-bold text-[#0F1913]">{log.userName || log.user || 'User not recorded'} ({log.userRole || log.role || 'Role not recorded'})</span>
                  <span className="text-[#565F52] font-mono text-[10px]">
                    {log.timestamp.slice(11, 19)}
                  </span>
                </div>
                <p className="text-[#3C6656] font-semibold text-[11px]">{log.action}</p>
                <p className="text-[#565F52] text-[10px] truncate mt-0.5">{log.details}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
        </div>
      </details>
    </div>
  );
};
