import React, { useState } from 'react';
import {
  Home, Image as ImageIcon, FileText, Rows3, Search, Building2,
  CreditCard, Truck, BadgeIndianRupee, ReceiptText,
  Library, Languages, Users, Bell, MessageSquare,
  DatabaseBackup, Globe, ArrowRightLeft, Settings, ChevronRight, Hammer, ExternalLink,
} from 'lucide-react';
import { AdminWebsiteControl } from './AdminWebsiteControl';
import { AdminNotifications } from './AdminNotifications';
import { AdminExportDesk } from './AdminExportDesk';
import { AdminSettings } from './AdminSettings';

/**
 * Control Panel - Boss 20 Dec 2026: "sab kuj ek jagha".
 * One page that hosts every setting the owner changes himself: the website
 * sections that already existed (texts, banners, policy, SEO, contacts, domain)
 * plus the settings that used to sit in separate tabs (order alerts, export /
 * import, system & gateway). Sections that still need building are listed in the
 * same place and say which phase they arrive in - nothing is hidden and nothing
 * pretends to work.
 */
type SectionId =
  | 'home_text' | 'banner' | 'pages' | 'menu_footer' | 'seo' | 'contacts'
  | 'payment' | 'delivery' | 'cod' | 'invoice'
  | 'policy' | 'media' | 'languages'
  | 'users' | 'alerts' | 'whatsapp_email'
  | 'backup' | 'domain' | 'export_import' | 'settings';

type Tag = 'live' | 'P2' | 'P3' | 'P4' | 'P5' | 'tab';

interface Section {
  id: SectionId;
  label: string;
  tag: Tag;
  icon: any;
  note: string;
}

const GROUPS: { label: string; items: Section[] }[] = [
  {
    label: 'Website',
    items: [
      { id: 'home_text', label: 'Home & text', tag: 'live', icon: Home, note: 'Hero, announcement, stats and footer text.' },
      { id: 'banner', label: 'Banner photos', tag: 'live', icon: ImageIcon, note: 'The three home hero photos.' },
      { id: 'pages', label: 'Pages', tag: 'P3', icon: FileText, note: 'Edit and create site pages (Hot Pots, Why UDECS, B2B, offers) without code.' },
      { id: 'menu_footer', label: 'Menu & footer', tag: 'P3', icon: Rows3, note: 'The 3-line menu and footer links.' },
      { id: 'seo', label: 'SEO', tag: 'live', icon: Search, note: 'Title and description per page, product template included.' },
      { id: 'contacts', label: 'Contacts', tag: 'live', icon: Building2, note: 'WhatsApp, email, GSTIN, address, socials.' },
    ],
  },
  {
    label: 'Store rules',
    items: [
      { id: 'payment', label: 'Payment', tag: 'P2', icon: CreditCard, note: 'UDECS Pay, UPI, PayU and COD switches at checkout.' },
      { id: 'delivery', label: 'Delivery', tag: 'P2', icon: Truck, note: 'Delivery charge, free-delivery limit, small-order fee.' },
      { id: 'cod', label: 'COD rules', tag: 'P2', icon: BadgeIndianRupee, note: 'COD limit, pincode rules, order pause.' },
      { id: 'invoice', label: 'Invoice & tax', tag: 'P2', icon: ReceiptText, note: 'Invoice number series, terms, letterhead.' },
    ],
  },
  {
    label: 'Content',
    items: [
      { id: 'policy', label: 'Policy pages', tag: 'live', icon: FileText, note: 'Shipping, returns, terms, payment.' },
      { id: 'media', label: 'Media library', tag: 'P4', icon: Library, note: 'Every uploaded photo in one place.' },
      { id: 'languages', label: 'Languages', tag: 'P5', icon: Languages, note: 'Which languages the storefront offers.' },
    ],
  },
  {
    label: 'People & alerts',
    items: [
      { id: 'users', label: 'Users & roles', tag: 'P4', icon: Users, note: 'Add a staff login and choose the tabs they can open.' },
      { id: 'alerts', label: 'Order alerts', tag: 'live', icon: Bell, note: 'What the system sends and to whom.' },
      { id: 'whatsapp_email', label: 'WhatsApp', tag: 'tab', icon: MessageSquare, note: 'Message templates and customer mail live in the WhatsApp Hub tab.' },
    ],
  },
  {
    label: 'System',
    items: [
      { id: 'backup', label: 'Backup', tag: 'P4', icon: DatabaseBackup, note: 'Download and restore a full data backup.' },
      { id: 'domain', label: 'Domain & SSL', tag: 'live', icon: Globe, note: 'Domain, admin setup and live storefront check.' },
      { id: 'export_import', label: 'Export / Import', tag: 'live', icon: ArrowRightLeft, note: 'The Export Desk: sheets in and out.' },
      { id: 'payments', label: 'Payments (UDECS Pay)', tag: 'tab', icon: CreditCard, note: 'Read-only list of UDECS Pay transactions.' },
      { id: 'settings', label: 'System', tag: 'live', icon: Settings, note: 'Company metadata, storage limits, gateway status.' },
    ],
  },
];

const TAG_STYLE: Record<Tag, string> = {
  live: 'bg-[#E8F3E6] text-[#2C5A34] border-[#B9D0BB]',
  tab: 'bg-[#EDF1F7] text-[#3B5166] border-[#C9D5E2]',
  P2: 'bg-[#FBF3DC] text-[#6A5117] border-[#D9C48A]',
  P3: 'bg-[#FBF3DC] text-[#6A5117] border-[#D9C48A]',
  P4: 'bg-[#F6EFE7] text-[#7A5326] border-[#DFC7AE]',
  P5: 'bg-[#F6EFE7] text-[#7A5326] border-[#DFC7AE]',
};
const TAG_TEXT: Record<Tag, string> = { live: 'LIVE', tab: 'TAB', P2: 'P2', P3: 'P3', P4: 'P4', P5: 'P5' };

const PHASE_NOTE: Record<string, string> = {
  P2: 'Being built in phase 2 - payment, delivery and invoice rules.',
  P3: 'Being built in phase 3 - pages, menu and footer.',
  P4: 'Being built in phase 4 - media library, users, backup.',
  P5: 'Being built in phase 5 - languages and the last polish.',
};

export const AdminControlPanel: React.FC<{ onOpenTab?: (tab: any) => void }> = ({ onOpenTab }) => {
  const [active, setActive] = useState<SectionId>('home_text');
  const all = GROUPS.flatMap((g) => g.items);
  const section = all.find((s) => s.id === active) || all[0];

  const render = () => {
    switch (active) {
      case 'home_text': return <AdminWebsiteControl initialSection="texts" embedded />;
      case 'banner': return <AdminWebsiteControl initialSection="banners" embedded />;
      case 'seo': return <AdminWebsiteControl initialSection="seo" embedded />;
      case 'contacts': return <AdminWebsiteControl initialSection="contacts" embedded />;
      case 'policy': return <AdminWebsiteControl initialSection="policies" embedded />;
      case 'domain': return <AdminWebsiteControl initialSection="domain_admin" embedded />;
      case 'alerts': return <AdminNotifications />;
      case 'export_import': return <AdminExportDesk />;
      case 'payments': return (
        <NotHere
          title="Payments (UDECS Pay)"
          text="Read-only UDECS Pay transaction list lives in the Payments tab. Nothing there creates or refunds a payment."
          button="Open Payments"
          onOpen={() => onOpenTab?.('payments')}
        />
      );
      case 'settings': return <AdminSettings />;
      case 'whatsapp_email': return (
        <NotHere
          title="WhatsApp & email"
          text="Message templates, reply language and customer mail already work in the WhatsApp Automation Hub. They move here in phase 5."
          button="Open WhatsApp Hub"
          onOpen={() => onOpenTab?.('whatsapp_automation')}
        />
      );
      default: return <NotHere title={section.label} text={`${section.note} ${PHASE_NOTE[section.tag] || ''}`.trim()} />;
    }
  };

  return (
    <div className="cp-glass relative min-h-full overflow-hidden p-4 sm:p-6 animate-fadeIn text-[#0F1913]">
      <style>{CP_CSS}</style>
      <img src="/UDECS_Logo_Premium_Transparent-v2.png" alt="" aria-hidden="true" className="cp-wm" draggable={false} />
      <div className="relative z-10 max-w-[1400px] mx-auto">
      <div className="cp-head flex flex-col md:flex-row md:items-end justify-between gap-3 mb-4">
        <div>
          <h1 className="cp-title text-2xl sm:text-3xl font-black font-heading tracking-tight">Control Panel</h1>
          <p className="text-xs text-[#565F52] mt-1">
            Website, store rules, content, people and system settings - all in one place. Orders, products, stock, GST, HR and leads stay in their own tabs.
          </p>
        </div>
        <span className="cp-chip text-[10px] font-mono font-bold px-2.5 py-1 rounded self-start md:self-auto">
          {all.filter((s) => s.tag === 'live').length} live · {all.filter((s) => s.tag !== 'live' && s.tag !== 'tab').length} coming
        </span>
      </div>

      <div className="flex flex-col lg:flex-row gap-4 mt-4 items-start">
        <nav aria-label="Control Panel sections" className="cp-nav w-full lg:w-[252px] shrink-0 rounded-xl p-1.5">
          {GROUPS.map((group) => (
            <div key={group.label} className="mb-1">
              <p className="text-[9.5px] tracking-[0.08em] uppercase text-[#8A8F7C] font-bold px-2 pt-2 pb-1">{group.label}</p>
              {group.items.map((item) => {
                const Icon = item.icon;
                const on = item.id === active;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActive(item.id)}
                    aria-current={on ? 'page' : undefined}
                    className={`cp-item w-full flex items-center gap-2 px-2 py-2 rounded-lg text-left text-[12px] transition-all ${
                      on ? 'cp-item-on text-[#F6F1DC] font-bold' : 'text-[#2A352C] hover:bg-white/60'
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 shrink-0 ${on ? 'text-[#E8C87A]' : 'text-[#6B7263]'}`} />
                    <span className="flex-1 min-w-0 truncate">{item.label}</span>
                    <span className={`text-[8.5px] font-bold px-1.5 py-0.5 rounded border ${on ? 'border-[#4C5A4E] text-[#D8D2B4] bg-transparent' : TAG_STYLE[item.tag]}`}>
                      {TAG_TEXT[item.tag]}
                    </span>
                    <ChevronRight className={`w-3 h-3 ${on ? 'text-[#D8D2B4]' : 'text-[#B9BEA9]'}`} />
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <section className="cp-pane flex-1 min-w-0 w-full">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <h2 className="text-sm font-black font-heading whitespace-nowrap">{section.label}</h2>
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded border ${TAG_STYLE[section.tag]}`}>{TAG_TEXT[section.tag]}</span>
            <span className="text-[11px] text-[#565F52] truncate">{section.note}</span>
          </div>
          {render()}
        </section>
      </div>
      </div>
    </div>
  );
};

const NotHere: React.FC<{ title: string; text: string; button?: string; onOpen?: () => void }> = ({ title, text, button, onOpen }) => (
  <div className="bg-[#FBFAF5] border border-[#CBCFB9] rounded-lg p-5">
    <div className="flex items-start gap-3">
      <span className="w-9 h-9 rounded-lg bg-[#FBF3DC] border border-[#D9C48A] grid place-items-center shrink-0">
        <Hammer className="w-4 h-4 text-[#A87C1F]" />
      </span>
      <div className="min-w-0">
        <h3 className="text-sm font-bold">{title}</h3>
        <p className="text-xs text-[#565F52] mt-1 leading-relaxed">{text}</p>
        <p className="text-[10.5px] text-[#8A8F7C] mt-2">
          Nothing is hidden: this section appears here the day it works, and until then the old route keeps working exactly as now.
        </p>
        {button && (
          <button type="button" onClick={onOpen} className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold bg-[#182620] hover:bg-[#0F1913] text-white px-3 py-2 rounded">
            {button} <ExternalLink className="w-3 h-3" />
          </button>
        )}
      </div>
    </div>
  </div>
);

/* Control Panel finish - Boss 20 Dec 2026: transparent glass, logo watermark,
   ultra premium. Scoped to .cp-glass so no other tab changes. */
const CP_CSS = `
.cp-glass{background:
  radial-gradient(900px 420px at 8% -10%, rgba(255,255,255,.22), rgba(255,255,255,0) 60%),
  radial-gradient(700px 380px at 100% 0%, rgba(232,200,122,.18), rgba(232,200,122,0) 58%);}
.cp-wm{position:absolute;top:52px;right:4%;width:min(40vw,460px);opacity:.22;pointer-events:none;user-select:none;filter:saturate(.85);z-index:0}
.cp-head{background:rgba(255,255,255,.44);border:1px solid rgba(255,255,255,.78);border-radius:14px;padding:14px 16px;backdrop-filter:blur(18px) saturate(140%);box-shadow:0 18px 40px rgba(11,42,74,.20), inset 0 -2px 0 rgba(168,124,31,.42), inset 0 1px 0 rgba(255,255,255,.95)}
.cp-title{background:linear-gradient(92deg,#182620 0%,#2C5A34 55%,#A87C1F 100%);-webkit-background-clip:text;background-clip:text;color:transparent;letter-spacing:-.01em}
.cp-chip{background:rgba(255,255,255,.55);border:1px solid rgba(255,255,255,.85);color:#2C3A2E;backdrop-filter:blur(10px);box-shadow:0 6px 16px rgba(24,38,32,.08), inset 0 1px 0 rgba(255,255,255,.9)}
.cp-nav{box-shadow:inset 0 2px 0 rgba(232,200,122,.55),0 16px 36px rgba(24,38,32,.10),inset 0 1px 0 rgba(255,255,255,.95);background:rgba(255,255,255,.40);border:1px solid rgba(255,255,255,.78);backdrop-filter:blur(16px) saturate(135%);box-shadow:0 16px 36px rgba(24,38,32,.10), inset 0 1px 0 rgba(255,255,255,.95)}
.cp-item{border:1px solid transparent}
.cp-item-on{background:linear-gradient(135deg,rgba(24,38,32,.96),rgba(44,90,52,.94));border-color:rgba(232,200,122,.55);box-shadow:0 8px 20px rgba(24,38,32,.22), inset 0 1px 0 rgba(255,255,255,.14)}
.cp-pane{box-shadow:inset 0 2px 0 rgba(232,200,122,.55),0 20px 44px rgba(24,38,32,.10),inset 0 1px 0 rgba(255,255,255,.9);background:rgba(255,255,255,.34);border:1px solid rgba(255,255,255,.72);border-radius:14px;padding:12px;backdrop-filter:blur(16px) saturate(135%);box-shadow:0 20px 44px rgba(24,38,32,.10), inset 0 1px 0 rgba(255,255,255,.9)}
.cp-glass [class*="bg-[#FBFAF5]"],.cp-glass [class*="bg-white"]{background-color:rgba(255,255,255,.52)!important;backdrop-filter:blur(10px) saturate(120%)}
.cp-glass input,.cp-glass textarea,.cp-glass select{background-color:rgba(255,255,255,.88)!important}
.cp-glass [class*="border-[#CBCFB9]"]{border-color:rgba(203,207,185,.5)!important}
@media(max-width:760px){.cp-wm{top:74px;right:-6%;width:52vw;opacity:.10}}
`;
