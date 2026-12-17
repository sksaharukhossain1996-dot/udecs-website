import {CUSTOMER_SUPPORT_ENABLED} from './customer-stage/featureFlags';
import {PublicCustomerPortal} from './customer-stage/PublicCustomerPortal';
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { readSearchIndex, readProductsByIds } from './firebase/catalogIndex';
import './visual-redesign.css';
import './elite-classic.css';
import { StoreProvider, useStore } from './context/StoreContext';
import { Navbar } from './components/store/Navbar';
import { Hero } from './components/store/Hero';
import { PvHero } from './components/store/PvHero';
import { CategoryMosaic } from './components/store/CategoryMosaic';
import { ProductSection } from './components/store/ProductSection';
import { WholesaleSection } from './components/store/WholesaleSection';
import { Footer } from './components/store/Footer';
import { ProductDetailModal } from './components/store/ProductDetailModal';
import { CartDrawer } from './components/store/CartDrawer';
import { CheckoutModal } from './components/store/CheckoutModal';
import { OrderTrackingModal } from './components/store/OrderTrackingModal';
import { SearchModal } from './components/store/SearchModal';
// Boss 5:56 PM (speed): admin/ERP code ko storefront bundle se alag rakha - customer
// sirf store load karta hai, management code sirf tab aata hai jab admin khulta hai.
const AdminPortal = React.lazy(() =>
  import('./components/admin/AdminPortal').then((m) => ({ default: m.AdminPortal })),
);
import { WhatsAppAIChat } from './components/common/WhatsAppAIChat';
import { LiveVoiceModal } from './components/common/LiveVoiceModal';
import { Product, Order } from './types';
import { productPath, routeProductId, legacyProduct } from './lib/productSeo.mjs';
import { ProductRoute } from './components/store/ProductRoute';
import { ProductAdBand } from './components/store/ProductAdBand';
import { HomeProductGrid } from './components/store/HomeProductGrid';
import { ShopNowPage } from './components/store/ShopNowPage';

const StoreContent: React.FC = () => {
  const productRouteId = routeProductId(window.location.pathname);
  const isB2bPage = typeof window !== 'undefined' && window.location.pathname === '/b2b.html';
  const isShopNowPage = typeof window !== 'undefined' && window.location.pathname === '/shop-now.html';
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isTrackingOpen, setIsTrackingOpen] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isAdminOpen, setIsAdminOpen] = useState<boolean>(() => typeof window !== 'undefined' && ((window as any).__UDECS_STAFF_ENTRY__ === true || (window as any).__UDECS_EXPORT_ENTRY__ === true));
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [selectedProductModal, setSelectedProductModal] = useState<Product | null>(null);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [checkoutDirectItem, setCheckoutDirectItem] = useState<{
    product: Product;
    quantity: number;
    isWholesale: boolean;
  } | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<
    'all' | 'kitchen' | 'sports' | 'wholesale' | 'industrial' | 'rajkot'
  >(isB2bPage ? 'rajkot' : 'all');

  useEffect(() => {
    if (productRouteId) return;
    let live = true;
    async function openLinked() {
      if (!window.location.hash.includes('product=')) return;
      try {
        const hit = legacyProduct(await readSearchIndex(true), window.location.hash);
        if (!hit || !live) return;
        const path = productPath(hit.id);
        if (path) {
          const routes = await fetch('/product-routes.json').then(r => r.ok ? r.json() : null).catch(() => null);
          if (Array.isArray(routes) && routes.includes(hit.id) && live) {
            window.location.replace(path);
            return;
          }
        }
        // Newly added products retain the existing modal until Pages is rebuilt.
        const [product] = await readProductsByIds([hit.id]);
        if (live && product) setSelectedProductModal(product);
      } catch { /* keep the storefront usable if the catalog is offline */ }
    }
    void openLinked();
    window.addEventListener('hashchange', openLinked);
    return () => { live = false; window.removeEventListener('hashchange', openLinked); };
  }, [productRouteId]);
  useEffect(()=>{const route=()=>{const raw=new URLSearchParams(window.location.hash.split('?')[1]||'').get('category');const cat=raw==='b2b'?'rajkot':raw;if(cat&&['kitchen','sports','industrial','wholesale','rajkot','verification'].includes(cat)){setSelectedCategory(cat as 'kitchen'|'sports'|'industrial'|'wholesale'|'rajkot');document.getElementById('products')?.scrollIntoView({behavior:'smooth'});}};route();window.addEventListener('hashchange',route);return()=>window.removeEventListener('hashchange',route);},[]);

  const handleQuickCheckout = (
    product: Product,
    quantity: number,
    isWholesale: boolean
  ) => {
    setCheckoutDirectItem({ product, quantity, isWholesale });
    setIsCheckoutOpen(true);
  };

  const handleCartProceedCheckout = () => {
    setCheckoutDirectItem(null);
    setIsCheckoutOpen(true);
  };

  if(CUSTOMER_SUPPORT_ENABLED && new URLSearchParams(window.location.search).has('customer-portal'))return <PublicCustomerPortal/>;
  return (
    <div className="visual-store min-h-screen flex flex-col bg-[#EEF0E7] text-[#0F1913] font-sans selection:bg-[#CC9A2E] selection:text-white" id="top">
      {/* Top Navbar */}
      <Navbar
        onOpenCart={() => setIsCartOpen(true)}
        onOpenTracking={() => window.location.assign('/track.html')}
        onOpenSearch={() => setIsSearchOpen(true)}
        onOpenAdmin={() => setIsAdminOpen(true)}
        onOpenVoice={() => setIsVoiceOpen(true)}
      />

      {/* Main Storefront Body */}
      <main className="flex-1">
        {isShopNowPage ? <ShopNowPage /> : productRouteId ? <ProductRoute id={productRouteId} onBuyNow={(product, qty) => handleQuickCheckout(product, qty, false)} /> : <>
        {/* Premium preview (?premium=1): the hero slides instead of sitting still */}
        {!isB2bPage && document.documentElement.classList.contains('premium-store') && <PvHero/>}
        {/* Home product listing: premium store me hero ke turant baad, taaki products pehli screen par dikhein */}
        {!isB2bPage && document.documentElement.classList.contains('premium-store') && <HomeProductGrid
          onOpenProduct={(prod) => setSelectedProductModal(prod)}
          onBuy={(prod) => handleQuickCheckout(prod, 1, false)}
        />}
        {/* Architectural Hero */}
        {!isB2bPage && <Hero
          onOpenTracking={() => window.location.assign('/track.html')}
          onOpenVoice={() => setIsVoiceOpen(true)}
        />}
        {isB2bPage && <section className="store-b2b-hero p-6 sm:p-12 bg-[#101e34] text-white"><div className="max-w-[1240px] mx-auto"><a href="/" className="text-sm underline">Retail storefront</a><h1 className="text-3xl sm:text-5xl font-black mt-5">UDECS B2B Wholesale</h1><p className="mt-4 max-w-2xl">Wholesale products and quotations for shops, resellers and business buyers. Minimum 100 pieces per product, rounded up to full cartons. GST extra; shipping and availability confirmed before payment.</p><a href="#wholesale" className="inline-block mt-5 rounded-lg bg-[#CC9A2E] text-[#0F1913] px-5 py-3 font-bold">Request a quotation</a></div></section>}

        {/* Home product listing (non-premium layout): hero ke baad */}
        {!isB2bPage && !document.documentElement.classList.contains('premium-store') && <HomeProductGrid
          onOpenProduct={(prod) => setSelectedProductModal(prod)}
          onBuy={(prod) => handleQuickCheckout(prod, 1, false)}
        />}

        {/* Category Mosaic */}
        {!isB2bPage && <CategoryMosaic
          onSelectCategory={(cat) => {
            setSelectedCategory(cat);
            const el = document.getElementById('products');
            el?.scrollIntoView({ behavior: 'smooth' });
          }}
        />}

        {/* Advertisement band: every product in the catalog, each ad opens its own product page */}
        {!isB2bPage && <ProductAdBand />}

        {/* Product Catalog Section */}
        <ProductSection
          b2bOnly={isB2bPage}
          selectedCategory={isB2bPage ? 'rajkot' : selectedCategory}
          onSelectCategory={setSelectedCategory}
          onQuickBuy={(prod) => handleQuickCheckout(prod, 1, false)}
          onOpenProductModal={(prod) => setSelectedProductModal(prod)}
        />

        {/* Wholesale & B2B Sourcing Section */}
        <WholesaleSection standalone={isB2bPage} />
        {isB2bPage && <section className="max-w-[1240px] mx-auto p-6 sm:p-12 space-y-5"><h2 className="text-2xl font-bold">B2B order terms</h2><h3 className="font-bold">Payment and shipping</h3><p>Eligible payment options and shipping charges are confirmed with the final quotation before payment. COD, where offered at checkout, is confirmed by the seller before dispatch. Delivery is estimated within 5-7 days after dispatch, subject to PIN serviceability and availability.</p><h3 className="font-bold">Cancellation before dispatch</h3><p>Cancel before dispatch via Mysa WhatsApp +91 9845485437 with your order number. Paid orders cancelled before dispatch receive a refund in 5-7 days.</p><h3 className="font-bold">After dispatch: no voluntary return or refund</h3><p>The retail 7-day unused-product offer does not apply to B2B wholesale. Statutory rights and remedies that cannot lawfully be excluded remain unaffected. Contact UDECS if goods are wrong, defective, damaged or not as described.</p><p>Business support: Mysa WhatsApp +91 9845485437. Grievance designation: UDECS Business Product Manager. Complaints acknowledged within 48 hours and redressed within one month.</p><a href="/terms-and-conditions.html" className="underline">Terms and conditions</a></section>}
        </>}
      </main>

      {/* Storefront Footer */}
      <Footer
        onOpenTracking={() => window.location.assign('/track.html')}
        onOpenAdmin={() => setIsAdminOpen(true)}
      />

      {/* Interactive Modals & Drawers */}
      <ProductDetailModal
        product={selectedProductModal}
        onClose={() => setSelectedProductModal(null)}
        onQuickCheckout={handleQuickCheckout}
      />

      <CartDrawer
        isOpen={isCartOpen}
        onClose={() => setIsCartOpen(false)}
        onProceedCheckout={handleCartProceedCheckout}
      />

      <CheckoutModal
        isOpen={isCheckoutOpen}
        onClose={() => {
          setIsCheckoutOpen(false);
          setCheckoutDirectItem(null);
        }}
        directItem={checkoutDirectItem}
        onOrderSuccess={(order: Order) => {
          // Keep completed order screen open inside modal for invoice printing
        }}
      />

      <OrderTrackingModal
        isOpen={isTrackingOpen}
        onClose={() => setIsTrackingOpen(false)}
      />

      <SearchModal
        isOpen={isSearchOpen}
        onClose={() => setIsSearchOpen(false)}
        onSelectProduct={(product) => setSelectedProductModal(product)}
      />

      {/* Full Admin & ERP Suite - alag chunk me load hota hai, aur sirf admin khulne par.
          Pehle yeh hamesha mount hota tha, to har customer ko page load par full-screen
          "Loading management..." overlay dikhta tha. */}
      {isAdminOpen && (
        <React.Suspense
          fallback={
            <div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#f7f9fc', color: '#17385b', font: '600 14px system-ui,sans-serif', zIndex: 60 }}>
              Loading management...
            </div>
          }
        >
          <AdminPortal
            isOpen
            onClose={() => setIsAdminOpen(false)}
          />
        </React.Suspense>
      )}

      {/* WhatsApp AI Customer Support Widget with Voice Switcher */}
      {!productRouteId && <WhatsAppAIChat onOpenVoice={() => setIsVoiceOpen(true)} />}

      {/* Gemini Live Voice Assistant Modal */}
      <LiveVoiceModal
        isOpen={isVoiceOpen}
        onClose={() => setIsVoiceOpen(false)}
      />
    </div>
  );
};

export default function App() {
  return (
    <StoreProvider>
      <StoreContent />
    </StoreProvider>
  );
}
