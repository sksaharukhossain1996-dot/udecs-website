import React from 'react';
import { ArrowRight, MessageCircle, RefreshCw, ShoppingBag } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { Product } from '../../types';
import { readProductsByIds } from '../../firebase/catalogIndex';
import { customerProductTitle, wholesaleAvailability } from '../../lib/wholesale';
import { ProductIcon } from '../common/ProductIcon';

interface HomeProductGridProps {
  onOpenProduct: (product: Product) => void;
  onBuy: (product: Product) => void;
}

// Photo missing or dead link: show the neutral product icon instead of a broken-image frame.
function SafeThumb({ src, icon }: { src?: string; icon?: string }) {
  const [bad, setBad] = React.useState(false);
  if (!src || bad) return <ProductIcon name={icon} className="h-6 w-6" />;
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      crossOrigin="anonymous"
      className="h-full w-full object-contain p-1"
      onError={() => setBad(true)}
    />
  );
}

const SUPPORT_WA = 'https://wa.me/919845485437';
const SHOWN = 12;
const FETCH = 16;

const INK = 'var(--store-ink,#12233f)';
const LINE = 'var(--store-line,#e3e7ed)';
const ORANGE = 'var(--store-orange,#f08b30)';
const ORANGE_TEXT = 'var(--store-orange-text,#a44b05)';
const MUTED = '#4a5a72';

/**
 * Home page product listing - ERP-style rows (Boss: "aisa list chahiye").
 * Desktop par table (Product | SKU | Price | Stock | Buy), mobile par har product ek row card.
 * Ginti aur list live catalog index se, hardcode nahi. Colours sirf navy + orange.
 */
export const HomeProductGrid: React.FC<HomeProductGridProps> = ({ onOpenProduct, onBuy }) => {
  const { catalogIndex, catalogStatus, formatPrice, language } = useStore();
  const [rows, setRows] = React.useState<Product[]>([]);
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
        // Orderable + photo wale pehle, taaki list ki pehli rows par dead stock na dikhe.
        const canBuy = (p: Product) => wholesaleAvailability(p);
        const ordered = [
          ...usable.filter((p) => canBuy(p) && !!p.imageUrl),
          ...usable.filter((p) => canBuy(p) && !p.imageUrl),
          ...usable.filter((p) => !canBuy(p) && !!p.imageUrl),
          ...usable.filter((p) => !canBuy(p) && !p.imageUrl),
        ];
        setRows(ordered.slice(0, SHOWN));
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

  const stockLabel = (p: Product) => {
    const stock = Number(p.stock ?? 0);
    const alertAt = Number(p.minStockAlert ?? 0);
    if ((p as any).browseOnly === true) return { text: 'Ask for price', tone: 'muted' as const };
    if (!wholesaleAvailability(p)) return { text: 'Out of stock', tone: 'muted' as const };
    // Supplier-managed rows carry no local stock number: a 0 there is not a sold-out shelf,
    // so the card says availability is confirmed on the order instead of inventing stock.
    if ((p as any).stockManaged === false) return { text: 'Availability on order', tone: 'muted' as const };
    if (stock <= 0) return { text: 'Out of stock', tone: 'muted' as const };
    if (alertAt > 0 && stock <= alertAt) return { text: `Only ${stock} left`, tone: 'orange' as const };
    return { text: 'In stock', tone: 'ink' as const };
  };

  const thumb = (p: Product, size: string) => (
    <div
      className={`${size} flex shrink-0 items-center justify-center overflow-hidden rounded-lg`}
      style={{ background: '#f4f6fa', border: `1px solid ${LINE}` }}
    >
      <SafeThumb src={p.imageUrl} icon={(p as any).imageIcon} />
    </div>
  );

  const buyButton = (p: Product, compact = false) => {
    const disabled = !wholesaleAvailability(p);
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onBuy(p)}
          disabled={disabled}
          className={`inline-flex items-center justify-center gap-1.5 rounded-lg font-bold text-white transition-all hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-45 ${
            compact ? 'h-9 px-3 text-[12px]' : 'h-9 px-3.5 text-[12.5px]'
          }`}
          style={{ background: ORANGE }}
        >
          <ShoppingBag className="h-3.5 w-3.5" /> Buy
        </button>
        <a
          href={`${SUPPORT_WA}?text=${encodeURIComponent(
            `Hi UDECS, I want to buy ${customerProductTitle(p, language)} (SKU ${p.sku}).`,
          )}`}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Ask about ${customerProductTitle(p, language)} on WhatsApp`}
          title="Ask on WhatsApp"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors"
          style={{ border: `1px solid ${INK}`, color: INK }}
        >
          <MessageCircle className="h-4 w-4" />
        </a>
      </div>
    );
  };

  return (
    <section id="storefront-products" className="w-full" style={{ background: '#f5f7fa' }}>
      <div className="mx-auto max-w-[1240px] px-4 py-7 sm:px-6 sm:py-10">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-2 sm:mb-6">
          <div>
            <h2
              className="text-[21px] font-black leading-tight sm:text-[29px]"
              style={{ color: INK }}
            >
              Shop the store
            </h2>
            <p className="mt-1 text-[12.5px] sm:text-[14.5px]" style={{ color: MUTED }}>
              {total > 0
                ? `${total} products listed. GST bill with every order, COD available.`
                : 'GST bill with every order, COD available.'}
            </p>
          </div>
          <a
            href="/shop-now.html"
            className="ml-auto inline-flex items-center gap-1.5 text-[12.5px] font-bold sm:text-[14.5px]"
            style={{ color: ORANGE_TEXT }}
          >
            View all products <ArrowRight className="h-4 w-4" />
          </a>
        </div>

        {failed ? (
          <div
            className="rounded-xl bg-white px-4 py-6 text-center"
            style={{ border: `1px solid ${LINE}` }}
          >
            <p className="text-[13px] sm:text-[15px]" style={{ color: MUTED }}>
              Products could not be loaded just now.
            </p>
            <button
              type="button"
              onClick={() => setAttempt((n) => n + 1)}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-bold text-white"
              style={{ background: ORANGE }}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Retry
            </button>
          </div>
        ) : busy && rows.length === 0 ? (
          <div className="overflow-hidden rounded-xl bg-white" style={{ border: `1px solid ${LINE}` }}>
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="flex items-center gap-4 px-3 py-3 sm:px-4"
                style={{ borderTop: i === 0 ? 'none' : `1px solid ${LINE}` }}
              >
                <div className="h-11 w-11 animate-pulse rounded-lg" style={{ background: '#eef1f6' }} />
                <div className="flex-1 space-y-2">
                  <div className="h-3 w-2/3 animate-pulse rounded" style={{ background: '#eef1f6' }} />
                  <div className="h-3 w-1/3 animate-pulse rounded" style={{ background: '#eef1f6' }} />
                </div>
                <div className="h-9 w-24 animate-pulse rounded-lg" style={{ background: '#eef1f6' }} />
              </div>
            ))}
          </div>
        ) : (
          <>
            {/* Desktop: ERP-style table */}
            <div
              className="hidden overflow-hidden rounded-xl bg-white md:block"
              style={{ border: `1px solid ${LINE}` }}
            >
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr style={{ background: '#f9fafc' }}>
                    {['Product', 'SKU', 'Price', 'Stock', 'Buy'].map((h) => (
                      <th
                        key={h}
                        className="px-4 py-2.5 text-[10.5px] font-bold uppercase tracking-[0.08em]"
                        style={{
                          color: MUTED,
                          borderBottom: `1px solid ${LINE}`,
                          textAlign: h === 'Buy' ? 'right' : 'left',
                          width: h === 'Product' ? '46%' : h === 'SKU' ? '16%' : h === 'Price' ? '12%' : h === 'Stock' ? '12%' : '14%',
                        }}
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((product, i) => {
                    const title = customerProductTitle(product, language);
                    const st = stockLabel(product);
                    return (
                      <tr
                        key={product.id}
                        className="store-row transition-colors hover:bg-[#f7f9fc]"
                        style={{ borderTop: i === 0 ? 'none' : `1px solid ${LINE}` }}
                      >
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-3">
                            {thumb(product, 'h-11 w-11')}
                            <button
                              type="button"
                              onClick={() => onOpenProduct(product)}
                              className="line-clamp-2 text-left text-[13px] font-semibold leading-[1.35] hover:underline"
                              style={{ color: INK }}
                            >
                              {title}
                            </button>
                          </div>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-[11.5px]" style={{ color: MUTED }}>
                          {product.sku}
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="text-[14px] font-black" style={{ color: INK }}>
                            {formatPrice(product.price)}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold"
                            style={{
                              color: st.tone === 'orange' ? ORANGE_TEXT : st.tone === 'muted' ? '#8b97a8' : INK,
                            }}
                          >
                            <span
                              className="inline-block h-1.5 w-1.5 rounded-full"
                              style={{
                                background: st.tone === 'orange' ? ORANGE : st.tone === 'muted' ? '#c3cad6' : '#12233f',
                              }}
                            />
                            {st.text}
                          </span>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex justify-end">{buyButton(product)}</div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile: har product ek row card */}
            <div className="space-y-2 md:hidden">
              {rows.map((product) => {
                const title = customerProductTitle(product, language);
                const st = stockLabel(product);
                return (
                  <div
                    key={product.id}
                    className="flex items-center gap-2.5 rounded-xl bg-white p-2.5"
                    style={{ border: `1px solid ${LINE}` }}
                  >
                    <button type="button" onClick={() => onOpenProduct(product)} aria-label={title} className="shrink-0">
                      {thumb(product, 'h-14 w-14')}
                    </button>
                    <div className="min-w-0 flex-1 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onOpenProduct(product)}
                        className="line-clamp-2 w-full text-left text-[12.5px] font-semibold leading-[1.35]"
                        style={{ color: INK }}
                      >
                        {title}
                      </button>
                      <div className="mt-0.5 flex min-w-0 items-center gap-1.5">
                        <span className="min-w-0 truncate font-mono text-[9.5px] uppercase" style={{ color: '#8b97a8' }}>
                          {product.sku}
                        </span>
                        <span
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap text-[10.5px] font-semibold"
                          style={{
                            color: st.tone === 'orange' ? ORANGE_TEXT : st.tone === 'muted' ? '#8b97a8' : MUTED,
                          }}
                        >
                          <span
                            className="inline-block h-1.5 w-1.5 rounded-full"
                            style={{
                              background: st.tone === 'orange' ? ORANGE : st.tone === 'muted' ? '#c3cad6' : '#12233f',
                            }}
                          />
                          {st.text}
                        </span>
                      </div>
                      <div className="mt-1 text-[13.5px] font-black" style={{ color: INK }}>
                        {formatPrice(product.price)}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onBuy(product)}
                        disabled={!wholesaleAvailability(product) || Number(product.stock ?? 0) <= 0}
                        className="inline-flex h-9 items-center justify-center rounded-lg px-2.5 text-[12px] font-bold text-white disabled:cursor-not-allowed disabled:opacity-45"
                        style={{ background: ORANGE }}
                      >
                        Buy
                      </button>
                      <a
                        href={`${SUPPORT_WA}?text=${encodeURIComponent(
                          `Hi UDECS, I want to buy ${title} (SKU ${product.sku}).`,
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Ask about ${title} on WhatsApp`}
                        className="inline-flex h-9 w-8 items-center justify-center rounded-lg"
                        style={{ border: `1px solid ${INK}`, color: INK }}
                      >
                        <MessageCircle className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    </section>
  );
};
