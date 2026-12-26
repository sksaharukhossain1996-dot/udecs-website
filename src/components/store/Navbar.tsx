import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useStore, CURRENCY_INFO } from '../../context/StoreContext';
import { Language, Currency } from '../../types';
import { LANGUAGES } from '../../i18n/languages';
import { BrandLogo } from '../common/BrandLogo';
import {
  Search,
  ShoppingBag,
  Menu,
  X,
  Truck,
  Globe,
  User,
  Phone,
  ShieldCheck,
  Mic,
  Sparkles,
} from 'lucide-react';

interface NavbarProps {
  onOpenCart: () => void;
  onOpenTracking: () => void;
  onOpenSearch: () => void;
  onOpenAdmin: () => void;
  onOpenVoice: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenCart,
  onOpenTracking,
  onOpenSearch,
  onOpenAdmin,
  onOpenVoice,
}) => {
  const {
    company,
    siteContent,
    cartCount,
    language,
    setLanguage,
    currency,
    setCurrency,
    t,
    isOffline,
  } = useStore();

  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileMenuOpen]);

  type MenuItem = { label: string; href?: string; action?: () => void; external?: boolean };
  // In-page anchors only work on the storefront home; other pages (Shop Now,
  // product pages) send the same links back to the home page section.
  const onHome = typeof window !== 'undefined' && (window.location.pathname === '/' || window.location.pathname === '/index.html');
  const homeLink = (hash: string) => (onHome ? hash : `/${hash}`);
  const menuGroups: { title: string; items: MenuItem[] }[] = [
    {
      title: t('menuShop'),
      items: [
        { label: t('menuHome'), href: '/' },
        { label: 'Shop Now', href: '/customer-app.html' },
        { label: t('kitchenNav'), href: homeLink('#products?category=kitchen') },
        { label: t('sportsNav'), href: homeLink('#products?category=sports') },
        { label: t('wholesaleNav'), href: homeLink('#products?category=b2b') },
        { label: t('industrialNav'), href: homeLink('#products?category=industrial') },
        { label: t('menuCatalog'), href: homeLink('#products') },
        { label: t('menuPallets'), href: homeLink('#wholesale') },
      ],
    },
    {
      title: t('menuAccount'),
      items: [
        { label: t('customerLogin'), href: '/?customer-portal=1' },
        { label: t('myOrders'), href: '/?customer-portal=1' },
        { label: t('myCart'), action: onOpenCart },
        { label: t('trackNav'), action: onOpenTracking },
      ],
    },
    {
      title: t('menuMore'),
      items: [
        { label: t('menuWhy'), href: '/why-udecs.html' },
        { label: t('menuB2b'), href: '/b2b.html' },
        { label: t('menuApp'), href: '/customer-app.html' },
        { label: t('menuPartner'), href: '/partner-store-setup.html' },
        { label: t('menuInvestors'), href: '/invest.html' },
        { label: 'Fit-Smart app', href: '/fit-smart' },
      ],
    },
    {
      title: t('menuPolicies'),
      items: [
        { label: t('menuPayment'), href: '/payment-policy.html' },
        { label: t('menuReturn'), href: '/return-refund-policy.html' },
        { label: t('menuShipping'), href: '/shipping-policy.html' },
        { label: t('menuTerms'), href: '/terms-and-conditions.html' },
      ],
    },
    {
      title: t('menuContact'),
      items: [
        { label: 'Orders WhatsApp +91 86605 80564', href: 'https://wa.me/918660580564', external: true },
        { label: t('menuWhatsApp'), href: 'https://wa.me/919845485437?text=Hi%20UDECS%2C%20I%20need%20support', external: true },
        { label: `${t('menuCall')} +91 9845485437`, href: 'tel:+919845485437' },
        { label: `Call support +91 80 6558 8424`, href: 'tel:+918065588424' },
        { label: t('menuEmail'), href: 'mailto:udecs.store@gmail.com' },
        { label: 'Instagram', href: 'https://www.instagram.com/udecs.store', external: true },
        { label: 'Facebook', href: 'https://www.facebook.com/people/Udecscom/61592413603341/', external: true },
      ],
    },
  ];

  return (
    <>
      {language !== 'en' && (
        <div className="bg-[#E4E8D9] text-[#182620] text-[11px] py-1 px-4 text-center">{LANGUAGES.find((l) => l.code === language)?.beta ? 'Beta translation · ' : ''}{t('englishBinding')}</div>
      )}
      {/* Premium preview strip - only facts the live policy pages confirm */}
      <div className="pv-claimbar">
        <span>Cash on Delivery on eligible orders</span>
        <span>India-wide delivery · est. 5–7 days after dispatch</span>
        <span>GST-registered business · GSTIN 19AODPH1519N1ZS</span>
      </div>
      {/* Top Announcement Bar */}
      {siteContent?.announcement && (
        <div className="store-announcement bg-[#182620] text-[#FBFAF5] text-[11px] sm:text-xs py-1.5 px-4 text-center border-b border-black/20 flex items-center justify-center gap-2 font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] animate-pulse"></span>
          <span>GST-registered · Online payment options at checkout</span>
        </div>
      )}

      {/* Offline Alert Banner if network goes down */}
      {isOffline && (
        <div className="bg-[#182620] text-[#CC9A2E] text-xs py-1.5 px-4 text-center font-medium flex items-center justify-center gap-2 border-b border-[#CC9A2E]/30">
          <span className="w-2 h-2 rounded-full bg-[#CC9A2E] animate-pulse"></span>
          <span>
            Offline Mode Active: Local cache enabled. Changes will automatically sync once connection restores.
          </span>
        </div>
      )}

      <header
        className={`store-header sticky top-0 z-40 bg-[#EEF0E7]/95 backdrop-blur-md border-b border-[#CBCFB9] transition-all duration-200 ${
          isScrolled ? 'py-2 shadow-xs' : 'py-3'
        }`}
      >
        <div className="max-w-[1240px] mx-auto px-4 sm:px-6 flex items-center justify-between gap-3">
          {/* Logo with User's Transparent Logo Emblem */}
          <div className="flex items-center gap-3">
            <a href={onHome ? '#top' : '/'} className="flex items-center gap-2 group">
              <BrandLogo size="md" />
            </a>
          </div>

          {/* Desktop Nav */}
          {/* Desktop Nav: only where there is room for every link on one line. */}
          <nav className="store-desktop-nav hidden min-[1700px]:flex items-center gap-3 text-[12px] font-medium text-[#565F52]">
            <a
              href={homeLink('#products?category=kitchen')}
              className="whitespace-nowrap hover:text-[#0F1913] hover:border-b-2 hover:border-[#CC9A2E] py-1 transition-colors"
            >
              {t('kitchenNav')}
            </a>
            <a
              href={homeLink('#products?category=sports')}
              className="whitespace-nowrap hover:text-[#0F1913] hover:border-b-2 hover:border-[#CC9A2E] py-1 transition-colors"
            >
              {t('sportsNav')}
            </a>
            <a
              href={homeLink('#products?category=b2b')}
              className="whitespace-nowrap hover:text-[#0F1913] hover:border-b-2 hover:border-[#CC9A2E] py-1 transition-colors flex items-center gap-1 text-[#3C6656] font-semibold"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-[#A87C1F]"></span>
              {t('wholesaleNav')}
            </a>
            <a
              href={homeLink('#products?category=industrial')}
              className="whitespace-nowrap hover:text-[#0F1913] hover:border-b-2 hover:border-[#CC9A2E] py-1 transition-colors"
            >
              {t('industrialNav')}
            </a>
            <a href="/?customer-portal=1" className="whitespace-nowrap hover:text-[#0F1913] py-1 text-xs font-semibold">{t('myOrders')}</a>
          </nav>

          {/* Header Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Cart — always reachable, the nav hides below 2xl */}
            <button
              onClick={onOpenCart}
              aria-label={`Open cart, ${cartCount} items`}
              className="relative p-2 text-[#182620] hover:bg-[#E4E8D9] rounded transition-colors"
              title="My cart"
            >
              <ShoppingBag className="w-4.5 h-4.5" />
              {cartCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#E8730A] text-white text-[10px] font-bold flex items-center justify-center">{cartCount}</span>
              )}
            </button>

            {/* Search Trigger */}
            <button
              onClick={onOpenSearch}
              aria-label="Search products"
              className="p-2 text-[#182620] hover:bg-[#E4E8D9] rounded transition-colors"
              title="Search catalog"
            >
              <Search className="w-4.5 h-4.5" />
            </button>

            {/* Currency Selector (Clean dropdown without clutter) */}
            <div className="relative">
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="text-xs font-semibold bg-[#FBFAF5] border border-[#CBCFB9] rounded px-2 py-1 text-[#182620] focus:outline-none focus:border-[#A87C1F] cursor-pointer"
                title="Change currency"
              >
                {Object.keys(CURRENCY_INFO).map((curr) => (
                  <option key={curr} value={curr}>
                    {curr} ({CURRENCY_INFO[curr].symbol.trim()})
                  </option>
                ))}
              </select>
            </div>

            {/* Language Selector */}
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as Language)}
              aria-label="Language"
              title="Language"
              className="text-xs font-semibold bg-[#FBFAF5] border border-[#CBCFB9] rounded px-2 py-1 text-[#182620] focus:outline-none focus:border-[#A87C1F] cursor-pointer max-w-[110px]"
            >
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>


            {/* Shop Now — opens the UDECS for You shopping app */}
            <a
              href="/customer-app.html"
              className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-bold bg-[#E8730A] hover:bg-[#C55E06] text-white px-3 py-1.5 rounded transition-all shadow-xs"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Shop Now</span>
            </a>

            {/* Customer Login / Sign up (management access lives in the footer) */}
            <a
              href="/?customer-portal=1"
              className="store-login hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold bg-[#182620] hover:bg-[#0F1913] text-white px-3 py-1.5 rounded transition-all shadow-xs"
            >
              <User className="w-3.5 h-3.5 text-[#CC9A2E]" />
              <span>{t('customerLogin')}</span>
            </a>

            {/* Mobile Menu Toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="p-2 text-[#182620] hover:bg-[#E4E8D9] rounded"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="store-mobile-menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

      </header>
      {mobileMenuOpen && createPortal(
        <div className="fixed inset-0 z-[70]">
          <div
            className="absolute inset-0 bg-[#050B16]/35 backdrop-blur-[3px]"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside
            id="store-mobile-menu"
            role="navigation"
            aria-label="Site menu"
            className="absolute top-0 right-0 h-full w-[min(88vw,350px)] flex flex-col text-white border-l-2 border-[#E5A249]/70 shadow-[-24px_0_60px_rgba(0,0,0,0.45),inset_1px_0_0_rgba(255,224,160,0.35)] backdrop-blur-2xl backdrop-saturate-150 overflow-hidden"
            style={{
              background:
                'radial-gradient(420px 260px at 105% -5%, rgba(229,162,73,0.32), transparent 62%), radial-gradient(380px 300px at -10% 105%, rgba(209,129,70,0.26), transparent 62%), linear-gradient(165deg, rgba(16,40,78,0.80), rgba(7,18,42,0.78) 55%, rgba(3,9,24,0.88))',
            }}
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0"
              style={{
                backgroundImage:
                  "radial-gradient(360px 240px at 100% 0%, rgba(246,217,143,0.20), transparent 70%), radial-gradient(320px 260px at 0% 100%, rgba(229,162,73,0.16), transparent 70%), linear-gradient(115deg, transparent 35%, rgba(255,226,160,0.07) 50%, transparent 65%)",
              }}
            />
            <div aria-hidden="true" className="pointer-events-none absolute inset-2 rounded-xl border border-[#E5A249]/35" />
            <div aria-hidden="true" className="pointer-events-none absolute left-0 right-0 top-0 h-[3px]" style={{background:'linear-gradient(90deg, transparent, #F6D98F, #E5A249, #F6D98F, transparent)'}} />
            <div className="relative flex items-center justify-between px-6 py-4 border-b border-[#E5A249]/45">
              <span className="flex items-center gap-3">
                <img src="/UDECS_Logo_Premium_Transparent-v2.png" alt="UDECS™ logo" className="h-9 w-auto bg-white/95 rounded-md p-1" />
                <span className="font-semibold text-[15px] tracking-[0.18em] uppercase text-white">{t('menuTitle')}</span>
              </span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-white/90 hover:text-white hover:bg-white/10 rounded-full transition-colors"
                aria-label={t('menuClose')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="relative flex-1 overflow-y-auto overscroll-contain px-6 pb-10 text-[15px]">
              {menuGroups.map((g) => (
                <div key={g.title} className="pt-5">
                  <p className="text-[11px] uppercase tracking-[0.2em] text-[#E5A249] font-semibold mb-1.5">{g.title}</p>
                  {g.items.map((it) =>
                    it.action ? (
                      <button
                        key={it.label}
                        onClick={() => { setMobileMenuOpen(false); it.action!(); }}
                        className="w-full text-left py-2.5 border-b border-white/10 text-white/90 hover:text-white hover:pl-1.5 transition-all font-medium"
                      >
                        {it.label}
                      </button>
                    ) : (
                      <a
                        key={it.label}
                        href={it.href}
                        target={it.external ? '_blank' : undefined}
                        rel={it.external ? 'noopener noreferrer' : undefined}
                        onClick={() => setMobileMenuOpen(false)}
                        className="block py-2.5 border-b border-white/10 text-white/90 hover:text-white hover:pl-1.5 transition-all font-medium"
                      >
                        {it.label}
                      </a>
                    )
                  )}
                </div>
              ))}
            </div>
          </aside>
        </div>,
        document.body
      )}
    </>
  );
};
