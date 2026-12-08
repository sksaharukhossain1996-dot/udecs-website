import {COMPANY_DETAILS} from '../../data/mockData';
import React from 'react';
import { useStore } from '../../context/StoreContext';
import {
  Phone,
  Mail,
  MapPin,
  ShieldCheck,
  CreditCard,
  Truck,
  Facebook,
  Instagram,
  Lock,
  ExternalLink,
} from 'lucide-react';

interface FooterProps {
  onOpenTracking: () => void;
  onOpenAdmin: () => void;
}

export const Footer: React.FC<FooterProps> = ({ onOpenTracking, onOpenAdmin }) => {
  const { company, siteContent, language } = useStore();

  return (
    <>
    <div className="udecs-pay-band-wrap" dangerouslySetInnerHTML={{ __html: "<section id=\"udecs-pay-band\" style=\"margin:22px auto;max-width:1100px;padding:0 14px\"><div style=\"display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;background:linear-gradient(135deg,#0b1f4d,#13307a);border:1px solid rgba(247,130,31,.55);border-radius:16px;padding:18px 20px;color:#fff;font-family:inherit;box-shadow:0 8px 24px rgba(0,0,0,.25)\"><div style=\"display:flex;gap:14px;align-items:center;min-width:240px;flex:1 1 300px\"><svg width=\"46\" height=\"46\" style=\"flex:none\" viewBox=\"0 0 100 100\" xmlns=\"http://www.w3.org/2000/svg\"><defs>\n<linearGradient id=\"nvTL40l\" x1=\"15\" y1=\"5\" x2=\"75\" y2=\"95\" gradientUnits=\"userSpaceOnUse\"><stop stop-color=\"#4468D8\"></stop><stop offset=\".45\" stop-color=\"#1B3585\"></stop><stop offset=\"1\" stop-color=\"#06122E\"></stop></linearGradient>\n<linearGradient id=\"orTL40l\" x1=\"30\" y1=\"20\" x2=\"95\" y2=\"100\" gradientUnits=\"userSpaceOnUse\"><stop stop-color=\"#FFC565\"></stop><stop offset=\".5\" stop-color=\"#F7821F\"></stop><stop offset=\"1\" stop-color=\"#D9530A\"></stop></linearGradient>\n<linearGradient id=\"gdTL40l\" x1=\"0\" y1=\"0\" x2=\"100\" y2=\"100\" gradientUnits=\"userSpaceOnUse\"><stop stop-color=\"#FFF3C2\"></stop><stop offset=\".4\" stop-color=\"#F2B94B\"></stop><stop offset=\"1\" stop-color=\"#B8730F\"></stop></linearGradient>\n<linearGradient id=\"wuTL40l\" x1=\"0\" y1=\"20\" x2=\"0\" y2=\"70\" gradientUnits=\"userSpaceOnUse\"><stop stop-color=\"#fff\"></stop><stop offset=\"1\" stop-color=\"#D5DEF5\"></stop></linearGradient>\n<radialGradient id=\"spTL40l\" cx=\".35\" cy=\".18\" r=\".6\"><stop stop-color=\"#fff\" stop-opacity=\".75\"></stop><stop offset=\".5\" stop-color=\"#fff\" stop-opacity=\".12\"></stop><stop offset=\"1\" stop-color=\"#fff\" stop-opacity=\"0\"></stop></radialGradient>\n<radialGradient id=\"vgTL40l\" cx=\".5\" cy=\".5\" r=\".5\"><stop offset=\".78\" stop-color=\"#000\" stop-opacity=\"0\"></stop><stop offset=\"1\" stop-color=\"#000\" stop-opacity=\".35\"></stop></radialGradient>\n<clipPath id=\"cpTL40l\"><circle cx=\"50\" cy=\"50\" r=\"44\"></circle></clipPath>\n<filter id=\"shTL40l\" x=\"-20%\" y=\"-20%\" width=\"140%\" height=\"150%\"><feDropShadow dx=\"0\" dy=\"3\" stdDeviation=\"3\" flood-color=\"#04102c\" flood-opacity=\".5\"></feDropShadow></filter>\n<filter id=\"usTL40l\" x=\"-30%\" y=\"-30%\" width=\"160%\" height=\"170%\"><feDropShadow dx=\"0\" dy=\"2.2\" stdDeviation=\"1.6\" flood-color=\"#000\" flood-opacity=\".4\"></feDropShadow></filter><clipPath id=\"tcTL40l\"><path d=\"M28 2H72A26 26 0 0 1 98 28V72A26 26 0 0 1 72 98H28A26 26 0 0 1 2 72V28A26 26 0 0 1 28 2Z\"></path></clipPath></defs>\n<g filter=\"url(#shTL40l)\"><g clip-path=\"url(#tcTL40l)\"><rect width=\"100\" height=\"100\" fill=\"url(#nvTL40l)\"></rect><path d=\"M100 0V100H0Z\" fill=\"url(#orTL40l)\"></path><path d=\"M100 0L0 100\" stroke=\"#fff\" stroke-opacity=\".5\" stroke-width=\".8\"></path></g>\n<g filter=\"url(#usTL40l)\"><path d=\"M32 27V52a18 18 0 0 0 36 0V27\" stroke=\"url(#wuTL40l)\" stroke-width=\"11\" stroke-linecap=\"round\" fill=\"none\"></path></g>\n<path d=\"M30.2 28V50\" stroke=\"#fff\" stroke-width=\"1.8\" stroke-linecap=\"round\" opacity=\".7\"></path>\n<circle cx=\"50\" cy=\"33\" r=\"7.6\" fill=\"url(#gdTL40l)\" filter=\"url(#usTL40l)\"></circle><circle cx=\"50\" cy=\"33\" r=\"5.9\" fill=\"url(#orTL40l)\"></circle><ellipse cx=\"48.2\" cy=\"30.5\" rx=\"2.7\" ry=\"1.6\" fill=\"#fff\" opacity=\".75\"></ellipse><path d=\"M2 28A26 26 0 0 1 28 2H72A26 26 0 0 1 98 28V44C70 52 30 52 2 44Z\" fill=\"url(#spTL40l)\" opacity=\".9\"></path>\n<rect x=\"2.8\" y=\"2.8\" width=\"94.4\" height=\"94.4\" rx=\"25.5\" fill=\"none\" stroke=\"#fff\" stroke-opacity=\".38\" stroke-width=\"1.2\"></rect></g></svg><div><div style=\"font-weight:800;font-size:18px;letter-spacing:.2px\">Pay with <span style=\"color:#fff\">udecs</span><span style=\"color:#F7821F\">pay</span></div><div style=\"font-size:13px;opacity:.9;margin-top:3px\">Our own branded payment page for UDECS Store orders. UPI, cards and net banking via PayU, with an instant receipt.</div></div></div><div style=\"display:flex;flex-wrap:wrap;gap:8px;flex:1 1 260px;justify-content:flex-start\"><span style=\"background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:5px 11px;font-size:12px\">UPI</span><span style=\"background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:5px 11px;font-size:12px\">Cards</span><span style=\"background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:5px 11px;font-size:12px\">Net Banking</span><span style=\"background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:5px 11px;font-size:12px\">Secure HTTPS</span><span style=\"background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:5px 11px;font-size:12px\">Instant receipt</span></div><a href=\"https://pay.udecs.store\" style=\"background:#F7821F;color:#fff;font-weight:700;font-size:13px;padding:10px 16px;border-radius:10px;text-decoration:none;white-space:nowrap\">Know about UDECS Pay</a></div></section>" }} />
    <footer className="bg-[#0F1913] text-[#B9BFAE] border-t border-[#CBCFB9]/30 pt-16 pb-12 text-xs">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
        <style>{`.visual-store .udecs-invest-entry h3 { color: #fff !important; } .visual-store .udecs-invest-entry a, .visual-store .udecs-invest-entry a svg { color: #17385b !important; }`}</style>
        <section aria-labelledby="invest-in-udecs" className="udecs-invest-entry mb-10 rounded-xl border border-white/30 bg-white/10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div><h3 id="invest-in-udecs" className="text-xl font-bold text-white">Invest in UDECS</h3><p className="mt-2 text-sm text-white/90">Interested in investing or partnering with UDECS? Send an investment inquiry. Open to all visitors, no login needed.</p></div>
          <a href="/invest.html" className="shrink-0 inline-flex items-center justify-center rounded-lg bg-[#F7941D] px-5 py-3 text-sm font-bold text-[#17385B] hover:bg-[#FFAD49]">Apply as an investor <ExternalLink className="ml-2 h-4 w-4" /></a>
        </section>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-white/10">
          {/* Brand Col */}
          <div className="md:col-span-4 space-y-4">
            <div className="flex items-center gap-3">
              <div className="shrink-0 rounded-2xl border border-white/80 bg-white p-3 shadow-lg">
                <img
                  src="/UDECS_Logo_Premium_Transparent.png"
                  alt="UDECS Commerce Solutions"
                  width={997}
                  height={958}
                  className="block h-auto w-[148px] sm:w-[168px] max-w-full object-contain"
                  loading="eager"
                  decoding="async"
                />
              </div>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/10 text-[#CC9A2E] border border-white/15">
                {company.domain}
              </span>
            </div>

            <p className="text-xs text-[#B9BFAE] leading-relaxed">
              {COMPANY_DETAILS.name} — {siteContent?.footerAbout || company.description}
            </p>

            <div className="pt-2 text-[11px] space-y-1.5">
              <p className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[#3C6656] shrink-0" />
                <span>{COMPANY_DETAILS.address}</span>
              </p>
            </div>

            {/* Social Media Links: Facebook & Instagram as requested */}
            <div className="pt-3">
              <span className="text-[11px] uppercase tracking-wider font-semibold text-white/80 block mb-2">
                Connect With Us
              </span>
              <div className="flex items-center gap-3">
                <a
                  href={company.socialLinks?.facebook || company.socials?.facebook || 'https://facebook.com'}
                  target="_blank"
                  rel="noreferrer"
                  className="w-8 h-8 rounded bg-white/10 hover:bg-[#1877F2] text-white flex items-center justify-center transition-colors"
                  title="Facebook - UNICK DIGITAL"
                >
                  <Facebook className="w-4 h-4" />
                </a>
                <a
                  href="https://www.instagram.com/udecs.store"
                  target="_blank"
                  rel="noreferrer"
                  className="w-8 h-8 rounded bg-white/10 hover:bg-gradient-to-tr hover:from-[#F58529] hover:via-[#DD2A7B] hover:to-[#8134AF] text-white flex items-center justify-center transition-colors"
                  title="Instagram - @udecs.store"
                >
                  <Instagram className="w-4 h-4" /><span className="sr-only">Instagram @udecs.store</span>
                </a>
                <a
                  href={`https://wa.me/${company.whatsapp.replace(/[^0-9]/g, '')}`}
                  target="_blank"
                  rel="noreferrer"
                  className="w-8 h-8 rounded bg-white/10 hover:bg-[#25D366] text-white flex items-center justify-center transition-colors"
                  title="WhatsApp Business Hotline"
                >
                  <Phone className="w-4 h-4" />
                </a>
              </div>
            </div>
          </div>

          {/* Quick Links */}
          <div className="md:col-span-3 space-y-3">
            <h4 className="font-heading font-bold text-white text-sm uppercase tracking-wider">
              Catalogs & Sourcing
            </h4>
            <ul className="space-y-2 text-xs">
              <li><a href="/?customer-portal" className="hover:text-white">Customer sign up / log in</a></li>
              <li>
                <a href="#products?category=kitchen" className="hover:text-white transition-colors">
                  Kitchenware & Home Cookware
                </a>
              </li>
              <li>
                <a href="#products?category=sports" className="hover:text-white transition-colors">
                  Sports, Weights & Fitness Gear
                </a>
              </li>
              <li>
                <a href="#wholesale" className="hover:text-[#CC9A2E] text-[#CC9A2E] font-medium transition-colors flex items-center gap-1">
                  <span>Wholesale B2B Cartons & Pallets</span>
                </a>
              </li>
              <li>
                <a href="#products?category=industrial" className="hover:text-white transition-colors">
                  Industrial Tools & Maintenance
                </a>
              </li>
              <li>
                <button
                  onClick={onOpenTracking}
                  className="hover:text-white transition-colors flex items-center gap-1.5"
                >
                  <Truck className="w-3.5 h-3.5 text-[#3C6656]" />
                  <span>Order status support</span>
                </button>
              </li>
            </ul>
          </div>

          {/* Logistics & Payment */}
          <div className="md:col-span-3 space-y-3">
            <h4 className="font-heading font-bold text-white text-sm uppercase tracking-wider">
              Payments & Logistics
            </h4>
            <ul className="space-y-2 text-xs">
              <li className="flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-[#CC9A2E]" />
                <span>UPI payment details shared with order confirmation</span>
              </li>
              <li className="flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-[#3C6656]" />
                <span>Shipping availability and charges confirmed before dispatch</span>
              </li>
              <li className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#CC9A2E]" />
                <span>GSTIN: 19AODPH1519N1ZS · Invoice details confirmed with your order</span>
              </li>
              <li className="flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[#3C6656]" />
                <span>Secure HTTPS connection</span>
              </li>
            </ul>

            <div className="pt-2 flex flex-wrap items-center gap-[5mm]">
              <button
                onClick={onOpenAdmin}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-[#CC9A2E] hover:text-[#0F1913] text-white font-semibold transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Staff & Management Portal</span>
              </button>
              <a
                href="https://udecs-investor-demo.sksaharukhossain1996.workers.dev/"
                target="_blank"
                rel="noopener noreferrer"
                className="investor-login-button inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-white/10 hover:bg-[#CC9A2E] hover:text-[#0F1913] text-white font-semibold transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Investor Login</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Contact Details */}
          <div className="md:col-span-2 space-y-3">
            <h4 className="font-heading font-bold text-white text-sm uppercase tracking-wider">
              Official Contact
            </h4>
            <div className="space-y-2 text-xs">
              <a
                href={`https://wa.me/${company.whatsapp.replace(/[^0-9]/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <Phone className="w-3.5 h-3.5 text-[#25D366]" />
                <span>{company.whatsapp}</span>
              </a>

              <a
                href={`mailto:${company.emailGmail}`}
                className="flex items-center gap-1.5 hover:text-white transition-colors break-all"
              >
                <Mail className="w-3.5 h-3.5 text-[#CC9A2E]" />
                <span>{company.emailGmail}</span>
              </a>

              <a
                href={`mailto:${company.emailOutlook}`}
                className="flex items-center gap-1.5 hover:text-white transition-colors break-all"
              >
                <Mail className="w-3.5 h-3.5 text-[#3C6656]" />
                <span>{company.emailOutlook}</span>
              </a>

              <a
                href="mailto:udecs.store@gmail.com"
                className="flex items-center gap-1.5 hover:text-white transition-colors break-all"
              >
                <Mail className="w-3.5 h-3.5 text-[#CC9A2E]" />
                <span>Customer Support: udecs.store@gmail.com</span>
              </a>

              <div className="pt-1 text-[11px] text-[#B9BFAE]">
                Domain: <b className="text-white font-mono">{company.domain}</b>
              </div>
            </div>
          </div>
        </div>

        <nav aria-label="Website policies" className="pt-8 flex flex-wrap gap-x-6 gap-y-3 text-sm text-white">
          <a href="/b2b.html" className="text-xs underline">B2B wholesale</a>
<a className="hover:underline" href="/payment-policy.html">Payment policy</a>
          <a className="hover:underline" href="/return-refund-policy.html">Return and refund policy</a>
          <a className="hover:underline" href="/shipping-policy.html">Shipping policy</a>
          <a className="hover:underline" href="/terms-and-conditions.html">Terms and conditions</a>
          <a className="hover:underline" href="/partner-store-setup.html">Partner Store</a>
        </nav>

        {/* Bottom Bar */}
        <div className="pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-white/60">
          <p>
            © {new Date().getFullYear()} {COMPANY_DETAILS.name}. All rights reserved. Registered under Indian GST Act.
          </p>
          <div className="flex items-center gap-4">
            <span className="font-mono">udecs.store</span>
            <span>·</span>
            <span>UPI & online payments · Cash on Delivery available</span>
            <span>·</span>
            <span>WhatsApp customer support</span>
          </div>
        </div>
      </div>
    </footer>
    </>
  );
};
