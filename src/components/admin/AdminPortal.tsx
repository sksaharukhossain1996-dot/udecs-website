import {PageExport,PAGE_EXPORT_TABS} from '../../lib/PageExport';
import {ListImport} from '../../import-stage/ListImport';
import "../../import-stage/import.css";
import "./classic-elite.css";

/* Classic Elite Ultra (Boss picked Variant A on 12 Dec): menu bar shortcuts and
   the title-bar label. These only open tabs that already exist and are visible. */
const CLASSIC_MENU: { tab: AdminTab; label: string }[] = [
  { tab: 'overview', label: 'Overview' },
  { tab: 'orders', label: 'Orders' },
  { tab: 'calls', label: 'Calls' },
  { tab: 'product_listing', label: 'Product Listing' },
  { tab: 'inventory', label: 'Inventory' },
  { tab: 'gst', label: 'GST Reports' },
  { tab: 'expenses', label: 'Expenses' },
  { tab: 'suppliers', label: 'Suppliers' },
  { tab: 'accounts', label: 'Bank & Accounts' },
  { tab: 'customers', label: 'Customers' },
  { tab: 'settings', label: 'Settings' },
];
// Classic (A reference) top menu: File / Edit / View / Orders / Reports / Tools / Help.
// Each item simply opens a tab that already exists - no new behaviour, no fake action.
const CLASSIC_MENUBAR: { tab: AdminTab; label: string }[] = [
  { tab: 'overview', label: 'File' },
  { tab: 'product_listing', label: 'Edit' },
  { tab: 'inventory', label: 'View' },
  { tab: 'orders', label: 'Orders' },
  { tab: 'gst', label: 'Reports' },
  { tab: 'settings', label: 'Tools' },
  { tab: 'software_health', label: 'Help' },
];
const CLASSIC_TAB_LABEL: Record<string, string> = {
  overview: 'Overview', orders: 'Orders', product_listing: 'Product Listing', inventory: 'Inventory',
  gst: 'GST Reports', expenses: 'Expenses', suppliers: 'Suppliers', accounts: 'Bank & Accounts', customers: 'Customers', settings: 'Settings', website_control: 'Website Settings',
  whatsapp_automation: 'WhatsApp Hub', erp: 'ERP — Inventory & Finance', crm: 'CRM — Customers',
  hr: 'HR & Payroll', rfq: 'RFQ Inbox', b2b_quotation: 'B2B Quotation', stock_update: 'Stock Update',
  investors: 'Investors', service_leads: 'Service Leads', collaboration: 'Collaboration', gmail: 'Gmail',
  notifications: 'Notifications', control_panel: 'Control Panel', software_health: 'Software Health', audit: 'Audit', ai_agent_hub: 'AI Agent Hub', meeting_room: 'Meeting Room', leads: 'Leads (UNICK)', export_desk: 'Export Desk', work_desk: 'Work Desk',
};
import {ManagementBackContext, BackButton, type LocalBack} from '../../navigation/ManagementBack';
import {visit,previous} from '../../navigation/backHistory';
import {DesktopOwnerLogin} from './DesktopOwnerLogin';
import { googleSignInHelp, requiresExternalGoogleBrowser, STAFF_SIGN_IN_URL } from '../../firebase/googleSignInEnvironment';
import {CUSTOMER_SUPPORT_ENABLED} from '../../customer-stage/featureFlags';
import '../../business/business.css';
import React, { useState, useCallback, useRef, useEffect } from 'react';
import { installRefreshPulse } from '../../lib/refreshPulse';
import { useStore } from '../../context/StoreContext';
import { AdminSidebar, AdminTab } from './AdminSidebar';
// Boss 6:57 PM: har management tab apna chunk - pehla load halka, tab switch par sirf us tab ka code.
const AdminOverview = React.lazy(() => import('./AdminOverview').then((m) => ({ default: (m as any).AdminOverview }))),
  AdminQuotation = React.lazy(() => import('../../quotation/AdminQuotation').then((m) => ({ default: (m as any).AdminQuotation }))),
  AdminRfqInbox = React.lazy(() => import('./AdminRfqInbox').then((m) => ({ default: (m as any).AdminRfqInbox }))),
  AdminOrders = React.lazy(() => import('./AdminOrders').then((m) => ({ default: (m as any).AdminOrders }))),
  AdminCalls = React.lazy(() => import('./AdminCalls').then((m) => ({ default: (m as any).AdminCalls }))),
  AdminProductListings = React.lazy(() => import('./AdminProductListings').then((m) => ({ default: (m as any).AdminProductListings }))),
  StockUpdate = React.lazy(() => import('../../stock-stage/StockUpdate').then((m) => ({ default: (m as any).StockUpdate }))),
  AdminInventory = React.lazy(() => import('./AdminInventory').then((m) => ({ default: (m as any).AdminInventory }))),
  AdminGstReports = React.lazy(() => import('./AdminGstReports').then((m) => ({ default: (m as any).AdminGstReports }))),
  AdminExpenses = React.lazy(() => import('./AdminExpenses').then((m) => ({ default: (m as any).AdminExpenses }))),
  AdminAmazonSales = React.lazy(() => import('./AdminAmazonSales').then((m) => ({ default: (m as any).AdminAmazonSales }))),
  AdminSuppliers = React.lazy(() => import('./AdminSuppliers').then((m) => ({ default: (m as any).AdminSuppliers }))),
  AdminAccounts = React.lazy(() => import('./AdminAccounts').then((m) => ({ default: (m as any).AdminAccounts }))),
  AdminExportDesk = React.lazy(() => import('./AdminExportDesk').then((m) => ({ default: (m as any).AdminExportDesk }))),
  AdminPayments = React.lazy(() => import('./AdminPayments').then((m) => ({ default: (m as any).AdminPayments }))),
  AdminWorkDesk = React.lazy(() => import('./AdminWorkDesk').then((m) => ({ default: (m as any).AdminWorkDesk }))),
  AdminInvestors = React.lazy(() => import('./AdminInvestors').then((m) => ({ default: (m as any).AdminInvestors }))),
  AdminHR = React.lazy(() => import('./AdminHR').then((m) => ({ default: (m as any).AdminHR }))),
  AdminCollaboration = React.lazy(() => import('./AdminCollaboration').then((m) => ({ default: (m as any).AdminCollaboration }))),
  AdminNotifications = React.lazy(() => import('./AdminNotifications').then((m) => ({ default: (m as any).AdminNotifications }))),
  AdminAudit = React.lazy(() => import('./AdminAudit').then((m) => ({ default: (m as any).AdminAudit }))),
  AdminSettings = React.lazy(() => import('./AdminSettings').then((m) => ({ default: (m as any).AdminSettings }))),
  AdminControlPanel = React.lazy(() => import('./AdminControlPanel').then((m) => ({ default: (m as any).AdminControlPanel }))),
  AdminWebsiteControl = React.lazy(() => import('./AdminWebsiteControl').then((m) => ({ default: (m as any).AdminWebsiteControl }))),
  AdminWhatsAppAutomation = React.lazy(() => import('./AdminWhatsAppAutomation').then((m) => ({ default: (m as any).AdminWhatsAppAutomation }))),
  AdminGmailHub = React.lazy(() => import('./AdminGmailHub').then((m) => ({ default: (m as any).AdminGmailHub }))),
  AdminSoftwareHealth = React.lazy(() => import('./AdminSoftwareHealth').then((m) => ({ default: (m as any).AdminSoftwareHealth }))),
  AdminERP = React.lazy(() => import('../../business/AdminERP').then((m) => ({ default: (m as any).AdminERP }))),
  AdminCRM = React.lazy(() => import('../../business/AdminCRM').then((m) => ({ default: (m as any).AdminCRM }))),
  CustomerPortalTab = React.lazy(() => import('../../customer-stage/CustomerPortalTab').then((m) => ({ default: (m as any).CustomerPortalTab }))),
  ServiceLeads = React.lazy(() => import('../../service-leads/ServiceLeads').then((m) => ({ default: (m as any).ServiceLeads }))),
  MeetingRoom = React.lazy(() => import('./MeetingRoom').then((m) => ({ default: (m as any).MeetingRoom }))),
  Leads = React.lazy(() => import('../../leads/Leads').then((m) => ({ default: (m as any).Leads })));

import {OwnerLoginFlow} from './OwnerLoginFlow';
import { isManagementTabHidden } from '../../admin/managementTabs';
import {
  Lock,
  Shield,
  ArrowLeft,
  UserCheck,
  Globe,
  MessageSquare,
  ExternalLink,
  CheckCircle2,
  X,
} from 'lucide-react';

interface AdminPortalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({ isOpen, onClose }) => {
  const {
    currentUser,
    company,
    products,
    language,
    isFirebaseConnected,
    firebaseUser,
    signInWithGoogleAuth,
    signOutFirebaseAuth,
    requestFullProducts,
  } = useStore();
  // Dedicated Export Import app (export.html): opens straight on the export
  // desk and shows only that section. Same login, same data, same rules.
  const exportOnly = typeof window !== 'undefined' && (window as any).__UDECS_EXPORT_ENTRY__ === true;
  // Tabs that genuinely need every product document (editing, stock, pricing).
  // Everywhere else - the dashboard and the export app - reads the KV catalog,
  // so opening a page no longer costs one Firestore read per product.
  const FULL_PRODUCT_TABS: AdminTab[] = ['product_listing', 'stock_update', 'inventory', 'website_control', 'b2b_quotation', 'rfq'];
  const [navigation, setNavigation] = useState({current: (exportOnly ? 'export_desk' : 'overview') as AdminTab, history: [] as AdminTab[]});
  const currentTab = navigation.current;
  // Declared after currentTab: the dependency array is read during render, so
  // referencing it above this line threw "Cannot access 'currentTab' before initialization".
  useEffect(() => {
    if (FULL_PRODUCT_TABS.includes(currentTab)) requestFullProducts();
  }, [currentTab]);
  // A hidden tab (deep link, restored history) lands on the dashboard instead.
  const showTab = (tab: AdminTab) => currentTab === tab && !isManagementTabHidden(tab);
  useEffect(() => { installRefreshPulse(); }, []);
  useEffect(() => { if (isManagementTabHidden(currentTab)) setNavigation({ current: exportOnly ? 'export_desk' : 'overview', history: [] }); }, [currentTab]);
  const [legacyOverviewOpen,setLegacyOverviewOpen]=useState(false);
  const [quotationSeed,setQuotationSeed]=useState<any>(null);
  const [localBack, setLocalBack] = useState<LocalBack[]>([]);
  // classic window buttons: minimise collapses the sidebar, full screen uses the browser API
  const [winMin, setWinMin] = useState(false);
  const [isFull, setIsFull] = useState(false);
  // Boss 12:55: Back never drops to the storefront - it asks "Log out?" first.
  const [logoutAsk, setLogoutAsk] = useState(false);
  useEffect(() => {
    const onFs = () => setIsFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);
  const toggleFull = () => {
    try {
      if (!document.fullscreenElement) void document.documentElement.requestFullscreen?.();
      else void document.exitFullscreen?.();
    } catch { /* browser refused full screen, nothing else changes */ }
  };
  const dirty = useRef(false);
  const registerBack = useCallback((entry: LocalBack) => { setLocalBack(x => [...x, entry]); return () => setLocalBack(x => x.filter(y => y !== entry)); }, []);
  const allowLeave = () => !dirty.current || window.confirm('Leave this page? Unsaved changes will not be saved.');
  const requestExit = () => { if(!allowLeave()) return; dirty.current=false; setLogoutAsk(true); };
  const doLogout = () => { setLogoutAsk(false); dirty.current=false; try { void signOutFirebaseAuth?.(); } catch { /* stay signed in if the store refused */ } };
  const setCurrentTab = (tab: AdminTab) => { if(tab === currentTab || !allowLeave()) return; dirty.current = false; setNavigation(x => visit(x,tab)); };
  const goBack = () => { if(localBack.length) { localBack.at(-1)!.run(); return; } if(!allowLeave()) return; dirty.current=false; if(!navigation.history.length && currentTab==='overview'){ requestExit(); return; } setNavigation(x => previous(x,'overview')); };
  // X closes the current view: back to the Dashboard, or out to the storefront when already there.
  const closeView = () => { if(localBack.length) { localBack.at(-1)!.run(); return; } if(!allowLeave()) return; dirty.current=false; if(currentTab==='overview'){ requestExit(); return; } setNavigation(x => visit({current:x.current,history:[]},'overview')); };
  const goBackRef = useRef(goBack); goBackRef.current = goBack;
  // Export buttons stay disabled until their list has loaded; say so instead of looking broken.
  useEffect(() => { if(!isOpen) return; const hint='Loading data. Export works as soon as the list has loaded.'; const mark=()=>document.querySelectorAll<HTMLButtonElement>('.premium-admin button').forEach(b=>{ if(/^Export/i.test((b.textContent||'').trim())){ if(b.disabled){ if(!b.title) b.title=hint; } else if(b.title===hint) b.removeAttribute('title'); } }); mark(); const mo=new MutationObserver(mark); mo.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['disabled']}); return ()=>mo.disconnect(); }, [isOpen]);
  // Every pop-up dialog gets an X. It presses the dialog's own Cancel/Close button, or Escape, or the backdrop.
  useEffect(() => { if(!isOpen) return;
    const addX=()=>document.querySelectorAll<HTMLElement>('.premium-admin .fixed.inset-0').forEach(ov=>{
      if(ov.classList.contains('premium-admin')||ov.querySelector(':scope [data-udecs-x]')||!ov.offsetParent&&getComputedStyle(ov).position!=='fixed')return;
      const card=(ov.firstElementChild as HTMLElement)||ov; if(!card||ov.clientHeight<120)return;
      const x=document.createElement('button'); x.type='button'; x.setAttribute('data-udecs-x','1'); x.setAttribute('aria-label','Close dialog'); x.title='Close'; x.textContent='\u2715';
      x.style.cssText='position:absolute;top:8px;right:8px;z-index:90;width:34px;height:34px;border-radius:50%;border:1.5px solid #BFD8EE;background:#fff;color:#10305A;font:700 15px Arial;cursor:pointer;display:flex;align-items:center;justify-content:center';
      x.onclick=(e)=>{e.preventDefault();e.stopPropagation();const own=Array.from(ov.querySelectorAll<HTMLButtonElement>('button')).find(b=>b!==x&&/^(cancel|close|back|dismiss|done|no)\b/i.test((b.textContent||'').trim()));if(own){own.click();return;}ov.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));ov.click();};
      if(getComputedStyle(card).position==='static')card.style.position='relative'; card.appendChild(x);
    });
    addX(); const mo=new MutationObserver(addX); mo.observe(document.body,{subtree:true,childList:true}); return ()=>mo.disconnect(); }, [isOpen]);
  // Phone/tablet system Back button and browser Back use the same in-app history.
  useEffect(() => { if(!isOpen) return; history.pushState({udecsAdmin:1}, ''); const onPop = () => { history.pushState({udecsAdmin:1}, ''); goBackRef.current(); }; window.addEventListener('popstate', onPop); return () => window.removeEventListener('popstate', onPop); }, [isOpen]);


  const [loginError, setLoginError] = useState('');
  const [loginGateOk, setLoginGateOk] = useState(false);
  const [isGoogleSigningIn, setIsGoogleSigningIn] = useState(false);
  const needsBrowser = requiresExternalGoogleBrowser(navigator.userAgent, location.protocol, location.hostname);

  if (!isOpen) return null;

  useEffect(() => { setLoginGateOk(false); }, [currentUser?.email]);
  const handleGoogleSignIn = async () => {
    setIsGoogleSigningIn(true);
    setLoginError('');
    try {
      await signInWithGoogleAuth();
    } catch (err: any) {
      setLoginError(googleSignInHelp(err));
    } finally {
      setIsGoogleSigningIn(false);
    }
  };

  if (!currentUser && (window as any).__UDECS_DESKTOP_ENTRY__) return <DesktopOwnerLogin onBack={onClose}/>;

  // Boss 4:55 PM: sirf User ID + password. Koi PIN, koi email code, koi step 2 nahi.
  if (!currentUser || !loginGateOk) return <OwnerLoginFlow user={currentUser?{uid:currentUser.email,email:currentUser.email}:null} onPass={()=>setLoginGateOk(true)} onClose={onClose} onGoogle={handleGoogleSignIn} googleBusy={isGoogleSigningIn} googleError={loginError}/>;

  // If not logged in, render Login Portal
  if (!currentUser) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0F1913]/70 backdrop-blur-sm animate-fadeIn">
        <div className="bg-[#FBFAF5] border border-[#CBCFB9] rounded-xl max-w-md w-full p-6 sm:p-8 shadow-2xl relative">
          <button
            onClick={onClose}
            className="btn btn-secondary absolute top-4 right-4 p-1.5 rounded-full hover:bg-[#E4E8D9] text-[#565F52]"
            aria-label="Close login portal"
          >
            ✕
          </button>

          <BackButton onClick={onClose} label="Back to storefront"/>
          <div className="text-center mb-6">
            <div className="w-12 h-12 rounded-full bg-[#182620] text-[#CC9A2E] flex items-center justify-center mx-auto mb-3 shadow-md border border-[#CC9A2E]/30">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold font-heading text-[#0F1913]">
              {exportOnly ? 'UDECS Export Import' : 'UNICK DIGITAL ERP Portal'}
            </h2>
            <p className="text-xs text-[#565F52] mt-1 font-mono">
              {company.domain} · GST: {company.gstin}
            </p>
          </div>

          <div className="space-y-3.5 text-xs">
            {needsBrowser && <div role="status" className="p-3 rounded bg-amber-50 text-amber-900 text-sm">Google login ke liye Chrome ya apna normal browser kholo. WhatsApp mein menu se "Open in browser" chuno. <a className="underline block mt-2 break-all" href={STAFF_SIGN_IN_URL} target="_blank" rel="noopener noreferrer">{STAFF_SIGN_IN_URL}</a><p className="mt-2">Agar link yahin khule, address copy karke Chrome mein paste karo.</p></div>}
            {loginError && (
              <div className="p-2.5 rounded bg-red-100 text-red-800 text-xs font-semibold">
                {loginError}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={isGoogleSigningIn || needsBrowser}
              className="w-full bg-white hover:bg-[#EEF0E7] text-[#0F1913] border border-[#CBCFB9] py-2.5 rounded font-bold text-xs flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-sm disabled:opacity-60"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                />
              </svg>
              <span>{needsBrowser ? 'Open in your browser for Google sign-in' : isGoogleSigningIn ? 'Connecting to Google...' : 'Sign in with Google (Firebase)'}</span>
            </button>
          </div>

          <div className="mt-4 border-t border-[#CBCFB9] pt-3 text-center text-[11px] text-[#565F52]">
            Use an authorized Google account. Passwords are never embedded in the website.
          </div>

          {/* Firebase Live Cloud Status */}
          <div className="mt-4 pt-3 border-t border-[#CBCFB9] flex items-center justify-between text-[10px] text-[#565F52]">
            <div className="flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${isFirebaseConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
              <span className="font-medium">
                {isFirebaseConnected ? 'Firestore Connected (asia-south1)' : 'Offline Local Fallback Active'}
              </span>
            </div>
            <span className="font-mono text-[9px] text-[#8C9385]">udecs-store</span>
          </div>
        </div>
      </div>
    );
  }

  // Logged-in full ERP View
  return (
    <ManagementBackContext.Provider value={registerBack}><div className={`premium-admin fixed inset-0 z-50 flex overflow-hidden animate-fadeIn${winMin ? ' admin-min' : ''}${exportOnly ? ' export-only' : ''}`}>
      <div className="classic-win">
      {/* Classic Elite Ultra title bar */}
      <div className="classic-titlebar">
        <div className="ct"><img src="/app-logo.png" alt="" />{exportOnly ? 'UDECS Export Import' : ('UDECS Management — ' + (CLASSIC_TAB_LABEL[currentTab] || 'Dashboard'))}</div>
        <div className="cb">
          <button type="button" title="Minimise sidebar" aria-label="Minimise sidebar" onClick={() => setWinMin(v => !v)}>—</button>
          <button type="button" title={isFull ? 'Exit full screen' : 'Full screen'} aria-label={isFull ? 'Exit full screen' : 'Full screen'} onClick={toggleFull}>{isFull ? '❐' : '□'}</button>
          <button type="button" title="Close this view" aria-label="Close this view" onClick={closeView}>✕</button>
        </div>
      </div>
      {/* Classic menu bar - File / Edit / View / Orders / Reports / Tools / Help */}
      <div className="classic-menubar" role="menubar" aria-label="Management menu">
        {CLASSIC_MENUBAR.map(item => (
          <button key={item.label} type="button" role="menuitem" onClick={() => setCurrentTab(isManagementTabHidden(item.tab) ? 'settings' : item.tab)}>{item.label}</button>
        ))}
        <span className="cm-right">{new Date().toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</span>
      </div>
      {/* Classic toolbar row - each button opens the tab that owns that work */}
      <div className="classic-toolbar" role="toolbar" aria-label="Quick tools">
        <button type="button" className="btn btn-secondary tb-primary" onClick={() => setCurrentTab('orders')}><span className="tb-plus" aria-hidden="true">+</span> New order</button>
        <button type="button" onClick={() => setCurrentTab('product_listing')}>Add product</button>
        <button type="button" onClick={() => setCurrentTab('gst')}>GST report</button>
        <button type="button" onClick={() => setCurrentTab('gst')}>Export CSV</button>
        <div className="tb-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            aria-label="Search orders, SKU or customer"
            placeholder="Search orders, SKU, customer..."
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              const q = e.currentTarget.value.trim();
              if (!q) return;
              const box = document.querySelector<HTMLInputElement>('.premium-admin .workspace-search input');
              if (!box) return;
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
              setter?.call(box, q);
              box.dispatchEvent(new Event('input', { bubbles: true }));
              box.focus();
            }}
          />
        </div>
      </div>
      {/* Classic beveled tab strip */}
      <div className="classic-tabs" role="tablist" aria-label="Sections">
        {CLASSIC_MENU.filter(item => (exportOnly ? item.tab === 'export_desk' : !isManagementTabHidden(item.tab))).map(item => (
          <button key={item.tab} type="button" role="tab" aria-selected={currentTab === item.tab} className={currentTab === item.tab ? 'on' : ''} onClick={() => setCurrentTab(item.tab)}>{item.label}</button>
        ))}
      </div>
      <div className="classic-shell">
      {/* Sidebar */}
      {!exportOnly && <AdminSidebar
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        onExitAdmin={() => requestExit()}
      />}

      {/* Main Content Area with Executive Top Bar */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Executive Top Navigation Bar */}
        <header className="admin-topbar bg-white border-b border-[#CBCFB9] px-4 sm:px-6 py-2.5 flex items-center justify-between shrink-0 shadow-xs gap-3">
          {/* Left: Domain Indicator & Tab Shortcuts */}
          <div className="flex items-center gap-2.5 min-w-0"><BackButton onClick={goBack} label={localBack.at(-1)?.label || (navigation.history.length ? 'Back to previous page' : currentTab==='overview' ? 'Back to storefront' : 'Back to Dashboard')}/>
            <button
              onClick={() => setCurrentTab('website_control')}
              className="flex items-center gap-1.5 bg-[#E4E8D9] hover:bg-[#d8dcce] px-2.5 py-1 rounded border border-[#CBCFB9] text-xs transition-colors cursor-pointer group"
              title="Click to view Live Domain Activation & DNS Status"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="font-mono font-bold text-[#0F1913] group-hover:text-[#A87C1F]">udecs.store</span>
              <span className="text-[10px] text-emerald-800 font-semibold bg-emerald-100 px-1 py-0.2 rounded hidden sm:inline">
                Live Production
              </span>
            </button>

            <button
              onClick={() => setCurrentTab('website_control')}
              className={`text-xs px-2.5 py-1 rounded font-medium flex items-center gap-1.5 transition-colors ${
                currentTab === 'website_control'
                  ? 'bg-[#182620] text-white font-bold'
                  : 'bg-[#FBFAF5] hover:bg-[#E4E8D9] text-[#565F52] border border-[#CBCFB9]'
              }`}
              title="Open Website Settings & Control Tab"
            >
              <Globe className="w-3.5 h-3.5 text-[#CC9A2E]" />
              <span className="hidden md:inline">Website Settings</span>
            </button>

            <button
              onClick={() => setCurrentTab('whatsapp_automation')}
              className={`text-xs px-2.5 py-1 rounded font-medium flex items-center gap-1.5 transition-colors ${
                currentTab === 'whatsapp_automation'
                  ? 'bg-[#182620] text-white font-bold'
                  : 'bg-[#FBFAF5] hover:bg-[#E4E8D9] text-[#565F52] border border-[#CBCFB9]'
              }`}
              title="Open WhatsApp Automation Hub"
            >
              <MessageSquare className="w-3.5 h-3.5 text-[#25D366]" />
              <span className="hidden md:inline">WhatsApp Hub</span>
            </button>
          </div>

          {/* Right: Active Admin & Fast 1-Click Switcher */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Active Admin Indicator */}
            <div className="flex items-center gap-2 bg-[#FBFAF5] border border-[#CBCFB9] px-2.5 py-1 rounded text-xs">
              <span className="w-2 h-2 rounded-full bg-[#25D366]" />
              <span className="font-bold text-[#0F1913] truncate max-w-[130px] sm:max-w-none">
                {currentUser?.email === 'sksaharukhossain1996@gmail.com'
                  ? '👑 Admin 1 (SK Saharuk Hossain)'
                  : currentUser?.email === 'ecommerceunickdigital@gmail.com'
                  ? '⚡ Admin 2 (UNICK DIGITAL)'
                  : currentUser?.name || 'Staff User'}
              </span>
              <span className="text-[10px] font-mono text-[#565F52] hidden lg:inline">
                ({currentUser?.email})
              </span>
            </div>

            <button
              onClick={() => requestExit()}
              className="text-xs text-[#565F52] hover:text-[#0F1913] p-1.5 rounded hover:bg-[#E4E8D9] flex items-center gap-1"
              title="Return to Storefront"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Storefront</span>
            </button>
            <button
              onClick={closeView}
              className="btn btn-secondary text-[#565F52] hover:text-[#0F1913] p-1.5 rounded hover:bg-[#E4E8D9] flex items-center"
              title="Close this view" aria-label="Close"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Content Area */}
        <main className="admin-content flex-1 overflow-y-auto relative"><style>{`.portal-watermark{position:sticky;top:0;height:0;width:100%;z-index:20;pointer-events:none;user-select:none}.portal-watermark img{position:absolute;top:18vh;right:8%;width:min(54vw,520px);height:auto;opacity:.055;pointer-events:none}@media(max-width:640px){.portal-watermark img{top:24vh;right:5%;width:90%;opacity:.045}}@media print{.portal-watermark{display:none}}`}</style><div aria-hidden="true" className="portal-watermark"><img src="/UDECS_Logo_Premium_Transparent-v2.png" alt="" draggable={false}/></div><div className="admin-module" data-tab={currentTab} onChangeCapture={e => { const target = e.target as HTMLElement; if(currentTab !== 'b2b_quotation' && target.closest('form')) dirty.current=true; }}>
          {PAGE_EXPORT_TABS.includes(currentTab)&&<PageExport key={'x'+currentTab} tab={currentTab}/>}<React.Suspense fallback={<div className="p-6 text-sm text-[#565F52]">Loading this tab...</div>}><ListImport key={currentTab} tab={currentTab}/>{currentTab === 'overview' && (
            <div className="hub"><AdminOverview onNavigate={(tab) => setCurrentTab(tab)} /></div>
          )}
          {currentTab === 'website_control' && <AdminWebsiteControl />}
          {currentTab === 'whatsapp_automation' && <AdminWhatsAppAutomation />}
          {currentTab === 'orders' && <AdminOrders />}
          {currentTab === 'calls' && <AdminCalls />}
          {currentTab === 'b2b_quotation' && <AdminQuotation onDirtyChange={value=>{dirty.current=value}} seed={quotationSeed} onSeedUsed={()=>setQuotationSeed(null)}/>}
          {currentTab === 'rfq' && <AdminRfqInbox onCreateQuotation={row=>{if(!allowLeave())return;setQuotationSeed(row);setCurrentTab('b2b_quotation')}} />}
          {CUSTOMER_SUPPORT_ENABLED && currentTab === 'customers' && <CustomerPortalTab enabled/>}
          {currentTab === 'product_listing' && <AdminProductListings />}
          {currentTab === 'stock_update' && <StockUpdate products={products} company={company}/> }
          {currentTab === 'inventory' && <AdminInventory />}
          {currentTab === 'gst' && <AdminGstReports />}
          {currentTab === 'expenses' && <AdminExpenses />}
          {currentTab === 'amazon_sales' && <AdminAmazonSales />}
          {currentTab === 'suppliers' && <AdminSuppliers />}
          {currentTab === 'accounts' && <AdminAccounts />}
          {currentTab === 'export_desk' && <AdminExportDesk />}
          {currentTab === 'work_desk' && <AdminWorkDesk />}
          {currentTab === 'payments' && <AdminPayments />}
          {currentTab === 'investors' && <AdminInvestors />}
          {currentTab === 'service_leads' && <ServiceLeads />}
          {currentTab==='erp' && <AdminERP/>}
            {currentTab === 'crm' && <AdminCRM />}
          {currentTab === 'hr' && <AdminHR />}
          {showTab('meeting_room') && <MeetingRoom />}
          {currentTab === 'leads' && <Leads />}
          {showTab('collaboration') && <AdminCollaboration />}
          {currentTab === 'gmail' && <AdminGmailHub />}
          {currentTab === 'notifications' && <AdminNotifications />}
          {showTab('software_health') && <AdminSoftwareHealth />}
          {currentTab === 'audit' && <AdminAudit />}
          {currentTab === 'settings' && <AdminSettings />}
          {currentTab === 'control_panel' && <AdminControlPanel onOpenTab={(tab) => setCurrentTab(tab as AdminTab)} />}
          </React.Suspense>
        </div></main>
      </div>
      </div>
      {logoutAsk && (
        <div className="classic-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="logout-title">
          <div className="classic-modal">
            <div className="classic-modal-title" id="logout-title">Log out?</div>
            <div className="classic-modal-body">Aap Management software se bahar ja rahe hain. Log out karne par dobara sign in karna hoga.</div>
            <div className="classic-modal-actions">
              <button type="button" className="btn btn-danger cm-primary" onClick={doLogout}>Log out</button>
              <button type="button" onClick={() => setLogoutAsk(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      {/* Classic status bar */}
      <div className="classic-statusbar">
        <span>Ready</span>
        <span>{products.length} products live</span>
        <span>{CLASSIC_TAB_LABEL[currentTab] || 'Management'}</span>
        <span className="cs-r"><span>UDECS ERP</span><span>{new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} IST</span></span>
      </div>
      </div>
    </div></ManagementBackContext.Provider>
  );
};
