import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../../context/StoreContext';
import { productPath } from '../../lib/productSeo.mjs';
import { usePagedCatalog } from './catalogPaging';
import { ArrowRight, Search, ShoppingBag, Store } from 'lucide-react';

const CATEGORIES: { id: string; label: string }[] = [
  { id: 'all', label: 'All products' },
  { id: 'kitchen', label: 'Kitchen & Home' },
  { id: 'sports', label: 'Sports & Fitness' },
  { id: 'industrial', label: 'Tools & Hardware' },
  { id: 'wholesale', label: 'Other wholesale' },
];

/**
 * /shop-now.html — the Shop Now front page. Lists every retail product as a
 * link to its own product page, with the UDECS for You app one tap away.
 */
export const ShopNowPage: React.FC = () => {
  const { catalogIndex, catalogStatus, catalogError, formatPrice } = useStore();
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();

  const entries = useMemo(
    () =>
      catalogIndex.filter(
        (e) =>
          e.supplier !== 'rajkot' &&
          (category === 'all' || e.category === category) &&
          (!q || `${e.name} ${e.sku}`.toLowerCase().includes(q)),
      ),
    [catalogIndex, category, q],
  );
  const { items, total, hasMore, busy, error, loadMore } = usePagedCatalog(entries);
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinel.current;
    if (!el || !hasMore || busy) return;
    const io = new IntersectionObserver(
      (rows) => {
        if (rows.some((r) => r.isIntersecting)) loadMore();
      },
      { rootMargin: '300px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, busy, loadMore, items.length]);

  return (
    <div className="sn-page">
      <section className="sn-hero">
        <div className="sn-inner">
          <span className="sn-eyebrow"><ShoppingBag aria-hidden="true" /> Shop Now</span>
          <h1>Shop every product in UDECS STORE</h1>
          <p>
            {catalogIndex.filter((e) => e.supplier !== 'rajkot').length} products with GST bill, COD on eligible orders and 7-day
            returns on unused items. Pick a product below, or shop inside the UDECS for You app.
          </p>
          <div className="sn-hero-actions">
            <a className="sn-btn primary" href="/customer-app.html">
              <ShoppingBag aria-hidden="true" /> Open the UDECS for You app
            </a>
            <a className="sn-btn ghost" href="/b2b.html">
              <Store aria-hidden="true" /> Wholesale &amp; B2B
            </a>
          </div>
        </div>
      </section>

      <div className="sn-toolbar">
        <div className="sn-inner sn-toolbar-inner">
          <label className="sn-search">
            <Search aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search product or SKU"
              aria-label="Search products by name or SKU"
            />
          </label>
          <div className="sn-chips" role="group" aria-label="Filter by category">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                aria-pressed={category === c.id}
                className={category === c.id ? 'on' : ''}
                onClick={() => setCategory(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="sn-catalog">
        <div className="sn-inner">
          <div className="sn-count">
            {catalogStatus === 'loading' && !items.length
              ? 'Loading products…'
              : `${items.length} of ${total} products shown${hasMore ? '' : ' — that is the whole list'}`}
          </div>

          {catalogStatus === 'error' && (
            <p className="sn-alert" role="alert">{catalogError || 'Products could not be loaded. Please try again.'}</p>
          )}
          {error && <p className="sn-alert" role="alert">{error}</p>}

          <div className="sn-grid">
            {items.map((p) => (
              <a className="sn-card" key={p.id} href={productPath(p.id)}>
                <span className="sn-photo">
                  {p.imageUrl ? (
                    <img src={p.imageUrl} alt={p.name} loading="lazy" decoding="async" />
                  ) : (
                    <span className="sn-noimg">UDECS</span>
                  )}
                </span>
                <span className="sn-sku">{p.sku}</span>
                <span className="sn-name">{p.name}</span>
                <span className="sn-meta">GST {p.gstRate}%</span>
                <span className="sn-foot">
                  <b>{formatPrice(p.price)}</b>
                  <span className="sn-cta">Shop now <ArrowRight aria-hidden="true" /></span>
                </span>
              </a>
            ))}
          </div>

          {!items.length && catalogStatus === 'ready' && !busy && (
            <div className="sn-empty">
              <p>No products match that search.</p>
              <button type="button" onClick={() => { setQuery(''); setCategory('all'); }}>Show all products</button>
            </div>
          )}

          <div ref={sentinel} className="sn-sentinel" aria-hidden="true" />
          {hasMore && (
            <div className="sn-more-wrap">
              <button type="button" className="sn-btn outline" onClick={loadMore} disabled={busy}>
                {busy ? 'Loading…' : 'Load more products'}
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="sn-app">
        <div className="sn-inner sn-app-inner">
          <div>
            <h2>Shop faster in the UDECS for You app</h2>
            <p>Saved addresses, wishlist, order tracking and the full catalog on your phone.</p>
          </div>
          <a className="sn-btn primary" href="/customer-app.html">Shop Now <ArrowRight aria-hidden="true" /></a>
        </div>
      </section>
    </div>
  );
};
