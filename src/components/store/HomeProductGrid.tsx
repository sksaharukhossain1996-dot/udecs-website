import React from 'react';
import { ArrowRight, MessageCircle, RefreshCw, ShoppingBag } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { Product } from '../../types';
import { readProductsByIds } from '../../firebase/catalogIndex';
import { customerProductTitle } from '../../lib/wholesale';
import { ProductIcon } from '../common/ProductIcon';

interface HomeProductGridProps {
  onOpenProduct: (product: Product) => void;
  onBuy: (product: Product) => void;
}

const SUPPORT_WA = 'https://wa.me/919845485437';
const SHOWN = 10;
const FETCH = 12;

/**
 * Home page product listing (Boss: products pehli screen par dikhein, catalogue tab kholne ki zarurat na pade).
 * Ginti aur list live catalog index se aati hai, hardcode nahi. Colours sirf navy + orange.
 */
export const HomeProductGrid: React.FC<HomeProductGridProps> = ({ onOpenProduct, onBuy }) => {
  const { catalogIndex, catalogStatus, formatPrice, language } = useStore();
  const [cards, setCards] = React.useState<Product[]>([]);
  const [busy, setBusy] = React.useState(true);
  const [failed, setFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);

  const retailEntries = React.useMemo(
    () => (catalogIndex || []).filter((e) => e.supplier !== 'rajkot'),
    [catalogIndex],
  );
  const total = retailEntries.length;
  const ids = React.useMemo(
    () => retailEntries.slice(0, FETCH).map((e) => e.id),
    [retailEntries],
  );
  const idsKey = ids.join('|');

  React.useEffect(() => {
    if (!ids.length) {
      setBusy(catalogStatus === 'loading');
      return;
    }
    let active = true;
    setBusy(true);
    setFailed(false);
    readProductsByIds(ids)
      .then((list) => {
        if (!active) return;
        const usable = list.filter(
          (p) => (p as any).hidden !== true && (p as any).gatewayVerification !== true,
        );
        // Photo wale pehle, taaki pehli screen par grid saaf dikhe.
        const ordered = [
          ...usable.filter((p) => !!p.imageUrl),
          ...usable.filter((p) => !p.imageUrl),
        ];
        setCards(ordered.slice(0, SHOWN));
        setBusy(false);
      })
      .catch(() => {
        if (!active) return;
        setFailed(true);
        setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [idsKey, attempt]);

  return (
    <section id="storefront-products" className="w-full" style={{ background: '#f5f7fa' }}>
      <div className="mx-auto max-w-[1240px] px-4 py-7 sm:px-6 sm:py-11">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2 sm:mb-7">
          <div>
            <h2
              className="text-[21px] font-black leading-tight sm:text-[30px]"
              style={{ color: 'var(--store-ink,#12233f)' }}
            >
              Shop the store
            </h2>
            <p className="mt-1 text-[12.5px] sm:text-[15px]" style={{ color: '#4a5a72' }}>
              {total > 0
                ? `${total} products in stock. GST bill with every order, COD available.`
                : 'GST bill with every order, COD available.'}
            </p>
          </div>
          <a
            href="/shop-now.html"
            className="inline-flex items-center gap-1.5 text-[12.5px] font-bold sm:text-[15px]"
            style={{ color: 'var(--store-orange-text,#a44b05)' }}
          >
            View all products <ArrowRight className="h-4 w-4" />
          </a>
        </div>

        {failed ? (
          <div
            className="rounded-xl bg-white px-4 py-6 text-center"
            style={{ border: '1px solid var(--store-line,#e3e7ed)' }}
          >
            <p className="text-[13px] sm:text-[15px]" style={{ color: '#4a5a72' }}>
              Products could not be loaded just now.
            </p>
            <button
              type="button"
              onClick={() => setAttempt((n) => n + 1)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-bold text-white"
              style={{ background: 'var(--store-orange,#f08b30)' }}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        ) : busy && cards.length === 0 ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: SHOWN }).map((_, i) => (
              <div
                key={i}
                className="overflow-hidden rounded-xl bg-white"
                style={{ border: '1px solid var(--store-line,#e3e7ed)' }}
              >
                <div className="aspect-square animate-pulse" style={{ background: '#eef1f6' }} />
                <div className="space-y-2 p-3">
                  <div className="h-3 animate-pulse rounded" style={{ background: '#eef1f6' }} />
                  <div className="h-3 w-2/3 animate-pulse rounded" style={{ background: '#eef1f6' }} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-4 xl:grid-cols-5">
            {cards.map((product) => {
              const title = customerProductTitle(product, language);
              const waHref = `${SUPPORT_WA}?text=${encodeURIComponent(
                `Hi UDECS, I want to buy ${title} (SKU ${product.sku}).`,
              )}`;
              return (
                <div
                  key={product.id}
                  className="group flex flex-col overflow-hidden rounded-xl bg-white transition-shadow hover:shadow-md"
                  style={{ border: '1px solid var(--store-line,#e3e7ed)' }}
                >
                  <button
                    type="button"
                    onClick={() => onOpenProduct(product)}
                    className="block w-full text-left"
                    aria-label={title}
                  >
                    <div
                      className="relative flex aspect-square items-center justify-center overflow-hidden"
                      style={{ background: '#f4f6fa' }}
                    >
                      {product.imageUrl ? (
                        <img
                          src={product.imageUrl}
                          alt={title}
                          loading="lazy"
                          className="h-full w-full object-contain p-2 transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <ProductIcon name={product.imageIcon} className="h-14 w-14" />
                      )}
                    </div>
                  </button>
                  <div className="flex flex-1 flex-col p-2.5 sm:p-3">
                    <h3
                      className="line-clamp-2 min-h-[2.6em] text-[12px] font-semibold leading-[1.35] sm:text-[13.5px]"
                      style={{ color: 'var(--store-ink,#12233f)' }}
                    >
                      {title}
                    </h3>
                    <div className="mt-1.5 flex items-baseline gap-1.5">
                      <span
                        className="text-[15px] font-black sm:text-[17px]"
                        style={{ color: 'var(--store-ink,#12233f)' }}
                      >
                        {formatPrice(product.price)}
                      </span>
                      {product.originalPrice && product.originalPrice > product.price && (
                        <span className="text-[11px] line-through" style={{ color: '#8b97a8' }}>
                          {formatPrice(product.originalPrice)}
                        </span>
                      )}
                    </div>
                    <div className="mt-2.5 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onBuy(product)}
                        className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[12px] font-bold text-white transition-all hover:brightness-95 sm:text-[13px]"
                        style={{ background: 'var(--store-orange,#f08b30)' }}
                      >
                        <ShoppingBag className="h-3.5 w-3.5" /> Buy
                      </button>
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Ask about ${title} on WhatsApp`}
                        title="Ask on WhatsApp"
                        className="inline-flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-lg transition-colors"
                        style={{
                          border: '1px solid var(--store-ink,#12233f)',
                          color: 'var(--store-ink,#12233f)',
                        }}
                      >
                        <MessageCircle className="h-4 w-4" />
                      </a>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
