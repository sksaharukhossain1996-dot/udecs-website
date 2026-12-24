import React from 'react';
import { useStore } from '../../context/StoreContext';
import { ArrowRight, Box, Truck, Award, Sparkles, Mic } from 'lucide-react';

interface HeroProps {
  onOpenTracking: () => void;
  onOpenVoice?: () => void;
}

export const Hero: React.FC<HeroProps> = ({ onOpenTracking, onOpenVoice }) => {
  const { t, language, siteContent, catalogIndex } = useStore();
  // Boss ka rule: figures inflate nahi. Ye ginti live catalog se aati hai, hardcode nahi,
  // taaki hero aur catalog tab ka number hamesha match kare.
  const catalog = catalogIndex || [];
  const retailCount = catalog.filter((e) => e.supplier !== 'rajkot').length;
  const totalCount = catalog.length;
  const productLine = retailCount > 0
    ? `${retailCount} retail products${totalCount > retailCount ? ` (${totalCount.toLocaleString('en-IN')} SKUs in the full catalogue)` : ''}. GST bill with every order, COD available, 7-day return on unused items.`
    : 'GST bill with every order, COD available, 7-day return on unused items.';

  return (
    <section className="pv-old-hero relative overflow-hidden pt-8 sm:pt-14 pb-12 sm:pb-16 border-b border-[#CBCFB9]/70">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
        <div className="glossy-hero-layout grid grid-cols-1 gap-10 items-center">
          {/* Text Content */}
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded bg-[#E4E8D9] border border-[#CBCFB9] text-xs font-semibold text-[#3C6656] mb-4">
              <Award className="w-3.5 h-3.5 text-[#A87C1F]" />
              <span>{siteContent?.heroBadge || t('heroKicker')}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[48px] font-black text-[#0F1913] leading-[1.15] mb-5 tracking-tight font-heading">
              {language === 'en' ? 'Home & kitchen,' : (siteContent?.heroHeadline || t('heroTitle1'))}
              <br />
              <span className="text-[#3C6656]">{language === 'en' ? 'delivered across India.' : (siteContent?.heroHeadlineHighlight || t('heroTitle2'))}</span>
            </h1>

            <p className="text-base sm:text-lg text-[#565F52] max-w-2xl leading-relaxed mb-8">
              {language === 'en' ? productLine : (siteContent?.heroSubtext || t('heroDesc'))}
            </p>

            {/* CTAs */}
            <div className="flex flex-wrap items-center gap-3.5 mb-10">
              <a
                href="/customer-app.html"
                className="inline-flex items-center gap-2 bg-[#E8730A] hover:bg-[#C55E06] text-white px-6 py-3.5 rounded text-sm font-semibold transition-all shadow-sm hover:translate-y-[-1px] active:scale-[0.98]"
              >
                <span>Shop Now</span>
                <ArrowRight className="w-4 h-4" />
              </a>

              <a
                href="#products"
                className="inline-flex items-center gap-2 bg-[#0F1913] hover:bg-[#182620] text-white px-6 py-3.5 rounded text-sm font-semibold transition-all shadow-sm hover:translate-y-[-1px] active:scale-[0.98]"
              >
                <span>{siteContent?.heroCtaButton || t('viewCollection')}</span>
                <ArrowRight className="w-4 h-4 text-[#CC9A2E]" />
              </a>


              <a
                href="#wholesale"
                className="inline-flex items-center gap-2 bg-[#FBFAF5] hover:bg-[#E4E8D9] text-[#0F1913] border border-[#9CA48A] hover:border-[#A87C1F] px-6 py-3.5 rounded text-sm font-semibold transition-all active:scale-[0.98]"
              >
                <Box className="w-4 h-4 text-[#3C6656]" />
                <span>{siteContent?.heroSecondaryButton || t('orderWholesale')}</span>
              </a>

              <button
                onClick={onOpenTracking}
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#565F52] hover:text-[#0F1913] px-3 py-3 underline decoration-[#A87C1F] decoration-2 underline-offset-4"
              >
                <Truck className="w-3.5 h-3.5 text-[#A87C1F]" />
                <span>{t('quickTrack')}</span>
              </button>

              <a
                href="/partner-store-setup.html"
                className="inline-flex items-center gap-2 text-xs font-semibold text-[#565F52] hover:text-[#0F1913] px-3 py-3 underline decoration-[#A87C1F] decoration-2 underline-offset-4"
              >
                <span>Partner Store</span>
              </a>
            </div>

            <div className="udecs-app-dl" role="region" aria-label="Download the UDECS for You app">
              <img src="/udecs-app-icon-2026.jpg" alt="" width="56" height="56" className="udecs-app-dl-icon" onError={(e)=>{const el=e.currentTarget;if(el.dataset.fallback!=="1"){el.dataset.fallback="1";el.src="/UDECS_Logo_Premium_Transparent-v2.png";}}} />
              <div className="udecs-app-dl-text">
                <strong>Get the UDECS for You app</strong>
                <span>Shop faster, track orders and keep your saved details on your phone.</span>
              </div>
              <div className="udecs-app-dl-actions">
                <a className="udecs-app-dl-btn" href="/downloads/1-UDECS-for-You-1.1.0.apk" download>Download for Android</a>
                <a className="udecs-app-dl-link" href="/customer-app.html">Open web app (iPhone and others)</a>
              </div>
            </div>


          </div>
          <div className="glossy-brand-feature"><a href="/customer-app.html" aria-label="Open the UDECS for You shopping app" title="Open UDECS for You app" style={{display:'block'}}><img src="/udecs-app-icon-2026.jpg" alt="UDECS for You app icon" width="320" height="320" onError={(e)=>{const el=e.currentTarget;if(el.dataset.fallback!=="1"){el.dataset.fallback="1";el.src="/UDECS_Logo_Premium_Transparent-v2.png";}}} /></a></div>
        </div>
        <div className="sky-trust" role="list">
          <div role="listitem"><b>GST bill</b><span>with every order</span></div>
          <div role="listitem"><b>7-day return</b><span>return courier on us</span></div>
          <div role="listitem"><b>COD</b><span>across India</span></div>
          <div role="listitem"><b>WhatsApp support</b><span>a person replies</span></div>
        </div>
      </div>
    </section>
  );
};
