import React, { useMemo, useRef } from 'react';
import { useStore } from '../../context/StoreContext';
import { productPath } from '../../lib/productSeo.mjs';
import { usePagedCatalog } from './catalogPaging';
import { ArrowRight, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';

/**
 * Home page advertisement band: every retail product in the catalog as a
 * promo card that opens its own product page. Cards load in pages of 24 as the
 * rail is scrolled, so the whole catalog is reachable without one heavy render.
 */
export const ProductAdBand: React.FC = () => {
  const { catalogIndex, formatPrice, language } = useStore();
  const entries = useMemo(() => catalogIndex.filter((e) => e.supplier !== 'rajkot'), [catalogIndex]);
  const { items, total, hasMore, busy, error, loadMore } = usePagedCatalog(entries);
  const railRef = useRef<HTMLDivElement>(null);

  const onScroll = () => {
    const el = railRef.current;
    if (!el || !hasMore || busy) return;
    if (el.scrollLeft + el.clientWidth > el.scrollWidth - 640) loadMore();
  };
  const nudge = (dir: number) => {
    const el = railRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(300, Math.round(el.clientWidth * 0.8)), behavior: 'smooth' });
  };

  return (
    <section className="adx-band" id="advertisements" aria-labelledby="adx-title">
      <div className="adx-inner">
        <div className="adx-head">
          <div className="adx-copy">
            <span className="adx-eyebrow"><Sparkles aria-hidden="true" /> Advertisement</span>
            <h2 id="adx-title" className="adx-title">
              {language === 'bn' ? 'আমাদের সব পণ্য এক জায়গায়' : 'Every product in the store, on one shelf'}
            </h2>
            <p className="adx-sub">
              {total > 0 ? `${total} products` : 'Our products'} from kitchen, home, sports and tools. Tap any ad to open that product.
            </p>
          </div>
          <div className="adx-actions">
            <div className="adx-nav">
              <button type="button" className="adx-arrow" aria-label="Scroll advertisements left" onClick={() => nudge(-1)}>
                <ChevronLeft aria-hidden="true" />
              </button>
              <button type="button" className="adx-arrow" aria-label="Scroll advertisements right" onClick={() => nudge(1)}>
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
            <a className="adx-shopnow" href="/customer-app.html">
              Shop Now <ArrowRight aria-hidden="true" />
            </a>
            <a className="adx-all" href="/shop-now.html">
              See all{total > 0 ? ` ${total}` : ''} products
            </a>
          </div>
        </div>

        <div className="adx-railwrap">
          <div className="adx-rail" ref={railRef} onScroll={onScroll} role="list" aria-label="Product advertisements">
            {items.map((p) => (
              <a className="adx-card" role="listitem" key={p.id} href={productPath(p.id)}>
                <span className="adx-tag">Ad</span>
                <span className="adx-photo">
                  {p.imageUrl ? (
                    <img src={p.imageUrl} alt={p.name} loading="lazy" decoding="async" />
                  ) : (
                    <span className="adx-noimg">UDECS</span>
                  )}
                </span>
                <span className="adx-name">{p.name}</span>
                <span className="adx-foot">
                  <b>{formatPrice(p.price)}</b>
                  <span className="adx-cta">Shop now <ArrowRight aria-hidden="true" /></span>
                </span>
              </a>
            ))}
            {hasMore && (
              <button type="button" className="adx-more" onClick={loadMore} disabled={busy}>
                {busy ? 'Loading…' : 'More ads'}
              </button>
            )}
          </div>
        </div>
        {error && <p className="adx-error" role="alert">{error}</p>}
      </div>
    </section>
  );
};
