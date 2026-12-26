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
  // Section anchors live on the storefront home; other pages send them there.
  const onHome = typeof window !== 'undefined' && (window.location.pathname === '/' || window.location.pathname === '/index.html');
  const link = (hash: string) => (onHome ? hash : `/${hash}`);

  return (
    <>
    <div className="udecs-pay-band-wrap" dangerouslySetInnerHTML={{ __html: "<section id=\"udecs-pay-band\" style=\"margin:22px auto;max-width:1100px;padding:0 14px\"><div style=\"display:flex;flex-wrap:wrap;gap:16px;align-items:center;justify-content:space-between;background:#233F66;border:1px solid rgba(201,162,39,.45);border-top:3px solid #C9A227;border-radius:14px;padding:16px 20px;color:#fff;font-family:inherit\"><div style=\"display:flex;gap:14px;align-items:center;min-width:240px;flex:1 1 300px\"><img src=\"data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgdmlld0JveD0iMCAwIDEwMCAxMDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyI+PGRlZnM+CjxsaW5lYXJHcmFkaWVudCBpZD0ibnZUTDQwbCIgeDE9IjE1IiB5MT0iNSIgeDI9Ijc1IiB5Mj0iOTUiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj48c3RvcCBzdG9wLWNvbG9yPSIjNDQ2OEQ4Ii8+PHN0b3Agb2Zmc2V0PSIuNDUiIHN0b3AtY29sb3I9IiMxQjM1ODUiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMwNjEyMkUiLz48L2xpbmVhckdyYWRpZW50Pgo8bGluZWFyR3JhZGllbnQgaWQ9Im9yVEw0MGwiIHgxPSIzMCIgeTE9IjIwIiB4Mj0iOTUiIHkyPSIxMDAiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj48c3RvcCBzdG9wLWNvbG9yPSIjRkZDNTY1Ii8+PHN0b3Agb2Zmc2V0PSIuNSIgc3RvcC1jb2xvcj0iI0Y3ODIxRiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iI0Q5NTMwQSIvPjwvbGluZWFyR3JhZGllbnQ+CjxsaW5lYXJHcmFkaWVudCBpZD0iZ2RUTDQwbCIgeDE9IjAiIHkxPSIwIiB4Mj0iMTAwIiB5Mj0iMTAwIiBncmFkaWVudFVuaXRzPSJ1c2VyU3BhY2VPblVzZSI+PHN0b3Agc3RvcC1jb2xvcj0iI0ZGRjNDMiIvPjxzdG9wIG9mZnNldD0iLjQiIHN0b3AtY29sb3I9IiNGMkI5NEIiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiNCODczMEYiLz48L2xpbmVhckdyYWRpZW50Pgo8bGluZWFyR3JhZGllbnQgaWQ9Ind1VEw0MGwiIHgxPSIwIiB5MT0iMjAiIHgyPSIwIiB5Mj0iNzAiIGdyYWRpZW50VW5pdHM9InVzZXJTcGFjZU9uVXNlIj48c3RvcCBzdG9wLWNvbG9yPSIjZmZmIi8+PHN0b3Agb2Zmc2V0PSIxIiBzdG9wLWNvbG9yPSIjRDVERUY1Ii8+PC9saW5lYXJHcmFkaWVudD4KPHJhZGlhbEdyYWRpZW50IGlkPSJzcFRMNDBsIiBjeD0iLjM1IiBjeT0iLjE4IiByPSIuNiI+PHN0b3Agc3RvcC1jb2xvcj0iI2ZmZiIgc3RvcC1vcGFjaXR5PSIuNzUiLz48c3RvcCBvZmZzZXQ9Ii41IiBzdG9wLWNvbG9yPSIjZmZmIiBzdG9wLW9wYWNpdHk9Ii4xMiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iI2ZmZiIgc3RvcC1vcGFjaXR5PSIwIi8+PC9yYWRpYWxHcmFkaWVudD4KPHJhZGlhbEdyYWRpZW50IGlkPSJ2Z1RMNDBsIiBjeD0iLjUiIGN5PSIuNSIgcj0iLjUiPjxzdG9wIG9mZnNldD0iLjc4IiBzdG9wLWNvbG9yPSIjMDAwIiBzdG9wLW9wYWNpdHk9IjAiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMwMDAiIHN0b3Atb3BhY2l0eT0iLjM1Ii8+PC9yYWRpYWxHcmFkaWVudD4KPGNsaXBQYXRoIGlkPSJjcFRMNDBsIj48Y2lyY2xlIGN4PSI1MCIgY3k9IjUwIiByPSI0NCIvPjwvY2xpcFBhdGg+CjxmaWx0ZXIgaWQ9InNoVEw0MGwiIHg9Ii0yMCUiIHk9Ii0yMCUiIHdpZHRoPSIxNDAlIiBoZWlnaHQ9IjE1MCUiPjxmZURyb3BTaGFkb3cgZHg9IjAiIGR5PSIzIiBzdGREZXZpYXRpb249IjMiIGZsb29kLWNvbG9yPSIjMDQxMDJjIiBmbG9vZC1vcGFjaXR5PSIuNSIvPjwvZmlsdGVyPgo8ZmlsdGVyIGlkPSJ1c1RMNDBsIiB4PSItMzAlIiB5PSItMzAlIiB3aWR0aD0iMTYwJSIgaGVpZ2h0PSIxNzAlIj48ZmVEcm9wU2hhZG93IGR4PSIwIiBkeT0iMi4yIiBzdGREZXZpYXRpb249IjEuNiIgZmxvb2QtY29sb3I9IiMwMDAiIGZsb29kLW9wYWNpdHk9Ii40Ii8+PC9maWx0ZXI+PGNsaXBQYXRoIGlkPSJ0Y1RMNDBsIj48cGF0aCBkPSJNMjggMkg3MkEyNiAyNiAwIDAgMSA5OCAyOFY3MkEyNiAyNiAwIDAgMSA3MiA5OEgyOEEyNiAyNiAwIDAgMSAyIDcyVjI4QTI2IDI2IDAgMCAxIDI4IDJaIi8+PC9jbGlwUGF0aD48L2RlZnM+CjxnIGZpbHRlcj0idXJsKCNzaFRMNDBsKSI+PGcgY2xpcC1wYXRoPSJ1cmwoI3RjVEw0MGwpIj48cmVjdCB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgZmlsbD0idXJsKCNudlRMNDBsKSIvPjxwYXRoIGQ9Ik0xMDAgMFYxMDBIMFoiIGZpbGw9InVybCgjb3JUTDQwbCkiLz48cGF0aCBkPSJNMTAwIDBMMCAxMDAiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLW9wYWNpdHk9Ii41IiBzdHJva2Utd2lkdGg9Ii44Ii8+PC9nPgo8ZyBmaWx0ZXI9InVybCgjdXNUTDQwbCkiPjxwYXRoIGQ9Ik0zMiAyN1Y1MmExOCAxOCAwIDAgMCAzNiAwVjI3IiBzdHJva2U9InVybCgjd3VUTDQwbCkiIHN0cm9rZS13aWR0aD0iMTEiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgZmlsbD0ibm9uZSIvPjwvZz4KPHBhdGggZD0iTTMwLjIgMjhWNTAiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIxLjgiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCIgb3BhY2l0eT0iLjciLz4KPGNpcmNsZSBjeD0iNTAiIGN5PSIzMyIgcj0iNy42IiBmaWxsPSJ1cmwoI2dkVEw0MGwpIiBmaWx0ZXI9InVybCgjdXNUTDQwbCkiLz48Y2lyY2xlIGN4PSI1MCIgY3k9IjMzIiByPSI1LjkiIGZpbGw9InVybCgjb3JUTDQwbCkiLz48ZWxsaXBzZSBjeD0iNDguMiIgY3k9IjMwLjUiIHJ4PSIyLjciIHJ5PSIxLjYiIGZpbGw9IiNmZmYiIG9wYWNpdHk9Ii43NSIvPjxwYXRoIGQ9Ik0yIDI4QTI2IDI2IDAgMCAxIDI4IDJINzJBMjYgMjYgMCAwIDEgOTggMjhWNDRDNzAgNTIgMzAgNTIgMiA0NFoiIGZpbGw9InVybCgjc3BUTDQwbCkiIG9wYWNpdHk9Ii45Ii8+CjxyZWN0IHg9IjIuOCIgeT0iMi44IiB3aWR0aD0iOTQuNCIgaGVpZ2h0PSI5NC40IiByeD0iMjUuNSIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmIiBzdHJva2Utb3BhY2l0eT0iLjM4IiBzdHJva2Utd2lkdGg9IjEuMiIvPjwvZz48L3N2Zz4=\" alt=\"UDECS Pay\" width=\"40\" height=\"40\" style=\"flex:none;background:#fff;border-radius:10px;padding:3px\" /><div><div style=\"font-weight:800;font-size:17px;letter-spacing:.2px\">UDECS Pay<sup style=\"font-size:9px;opacity:.7\">&#8482;</sup></div><div style=\"font-size:13px;opacity:.9;margin-top:3px\">Pay on UDECS Pay. Your receipt comes from UDECS Pay too.</div><div style=\"font-size:11px;opacity:.65;margin-top:3px\">Cards and net banking are processed by PayU, our payment partner.</div></div></div><div style=\"display:flex;flex-wrap:wrap;gap:8px;flex:1 1 220px;justify-content:flex-start\"><span style=\"background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:5px 11px;font-size:12px\">UPI</span><span style=\"background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:5px 11px;font-size:12px\">Cards</span><span style=\"background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:5px 11px;font-size:12px\">Net banking</span><span style=\"background:rgba(255,255,255,.10);border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:5px 11px;font-size:12px\">Instant receipt</span></div><a href=\"https://pay.udecs.store\" style=\"color:#E9A03C;font-weight:800;font-size:12px;letter-spacing:.12em;text-transform:uppercase;text-decoration:none;white-space:nowrap\">How payment works &rarr;</a></div></section>" }} />
    <footer className="bg-[#0F1913] text-[#B9BFAE] border-t border-[#CBCFB9]/30 pt-16 pb-12 text-xs">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-6">
        <style>{`.visual-store .udecs-invest-entry h3 { color: #fff !important; } .visual-store .udecs-invest-entry a, .visual-store .udecs-invest-entry a svg { color: #17385b !important; }`}</style>
        <section aria-labelledby="invest-in-udecs" className="udecs-invest-entry mb-10 rounded-xl border border-white/30 bg-white/10 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div><h3 id="invest-in-udecs" className="text-xl font-bold text-white">Invest in UDECS™</h3><p className="mt-2 text-sm text-white/90">Interested in investing or partnering with UDECS™? Send an investment inquiry. Open to all visitors, no login needed.</p></div>
          <a href="/invest.html" className="shrink-0 inline-flex items-center justify-center rounded-lg bg-[#F7941D] px-5 py-3 text-sm font-bold text-[#17385B] hover:bg-[#FFAD49]">Apply as an investor <ExternalLink className="ml-2 h-4 w-4" /></a>
        </section>
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-white/10">
          {/* Brand Col */}
          <div className="md:col-span-4 space-y-4">
            <div className="flex items-center gap-3">
              <div className="shrink-0 rounded-2xl border border-white/80 bg-white p-3 shadow-lg">
                <img
                  src="/UDECS_Logo_Premium_Transparent-v2.png"
                  alt="UDECS™ logo"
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
              <li><a href="/shop-now.html" className="hover:text-white font-semibold">Shop Now — all products</a></li>
              <li><a href="/customer-app.html" className="hover:text-white">UDECS for You shopping app</a></li>
              <li><a href="/fit-smart" className="hover:text-white">Fit-Smart fitness app</a></li>
              <li><a href="/?customer-portal" className="hover:text-white">Customer sign up / log in</a></li>
              <li>
                <a href={link('#products?category=kitchen')} className="hover:text-white transition-colors">
                  Kitchenware & Home Cookware
                </a>
              </li>
              <li>
                <a href={link('#products?category=sports')} className="hover:text-white transition-colors">
                  Sports, Weights & Fitness Gear
                </a>
              </li>
              <li>
                <a href={link('#wholesale')} className="hover:text-[#CC9A2E] text-[#CC9A2E] font-medium transition-colors flex items-center gap-1">
                  <span>Wholesale B2B Cartons & Pallets</span>
                </a>
              </li>
              <li>
                <a href={link('#products?category=industrial')} className="hover:text-white transition-colors">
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
                <ShieldCheck className="w-3.5 h-3.5 text-[#CC9A2E]" />
                <span>IEC: AODPH1519N · Merchant Exporter</span>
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
          <div className="store-footer-contact md:col-span-2 space-y-3">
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
                <span>Support WhatsApp: {company.whatsapp}</span>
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
                href="https://wa.me/918660580564"
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <Phone className="w-3.5 h-3.5 text-[#25D366]" />
                <span>Orders WhatsApp: +91 86605 80564</span>
              </a>

              <a
                href="mailto:udecs.store@gmail.com"
                className="flex items-center gap-1.5 hover:text-white transition-colors break-all"
              >
                <Mail className="w-3.5 h-3.5 text-[#CC9A2E]" />
                <span>Customer Support: udecs.store@gmail.com</span>
              </a>

              <a
                href="tel:+918065588424"
                className="flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <Phone className="w-3.5 h-3.5 text-[#CC9A2E]" />
                <span>Call support: +91 80 6558 8424</span>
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
        <div className="store-copyright pt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-white/60">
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
