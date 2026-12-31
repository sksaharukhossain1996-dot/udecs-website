import {ORDER_WHATSAPP_DISPLAY,CALL_SUPPORT_DISPLAY,orderWaLink} from '../../lib/whatsappNumbers';
import { loadProductVideoManifest, productVideoUrl } from '../../lib/productVideos';
import { applySeo } from '../../firebase/seoService';
import React, { useMemo, useState } from 'react';
import { publicCatalogEnabled, fetchPublicProduct } from '../../firebase/publicCatalog';
import { ChevronRight, Minus, Plus, ShieldCheck, Truck, RotateCcw, FileText, Check } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { Product } from '../../types';
import { clampOrderQty, customerProductTitle, maxOrderQty, wholesaleAvailability } from '../../lib/wholesale';
import './product-page.css';

const CATEGORY_LABEL: Record<string, string> = {
  kitchen: 'Kitchen & Home',
  sports: 'Sports & Fitness',
  wholesale: 'Wholesale & B2B',
  industrial: 'Tools & Hardware',
};

interface ProductPageProps {
  product: Product;
  /** Set true only when the rating/count come from real, verified reviews. */
  reviewsVerified?: boolean;
  onBuyNow?: (product: Product, qty: number) => void;
  onClose?: () => void;
  listingRoute?: boolean;
}

export const ProductPage: React.FC<ProductPageProps> = ({ product: productProp, reviewsVerified, onBuyNow, onClose, listingRoute }) => {
  // Worker catalog ke lean card me description/photos nahi hote - detail view par ek hi
  // request se poora product le aate hain (Firestore read ke bina).
  const [rich, setRich] = React.useState<Product | null>(null);
  React.useEffect(() => {
    setRich(null);
    if (!publicCatalogEnabled() || !productProp?.id) return;
    if ((productProp as any).description) return;
    let alive = true;
    fetchPublicProduct(productProp.id).then((full) => { if (alive) setRich(full); }).catch(() => {});
    return () => { alive = false; };
  }, [productProp?.id]);
  const product = rich && rich.id === productProp?.id ? rich : productProp;
  const { addToCart, formatPrice } = useStore();
  const displayPrice = listingRoute ? (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n) : formatPrice;
  const available = wholesaleAvailability(product);
  // Boss 13:18: a product with no stock must not be orderable. Supplier-managed
  // rows (stockManaged === false) keep their own availability rule.
  // Availability must be one rule for the label and the buttons. Unknown stock is not
  // "out of stock": these rows are supplier-shipped, so they read as availability on order.
  const heldStock = Number(product.stock) || 0;
  const stockManagedFlag = product.stockManaged === true;
  const supplierOut = product.supplierInStock === false;
  const inStock = supplierOut ? false : stockManagedFlag ? heldStock > 0 : heldStock > 0 || product.supplierInStock === true;
  const qtyCap = maxOrderQty(product);
  const capped = Number.isFinite(qtyCap);
  const showActions = available && inStock && (!listingRoute || product.shippingMode !== 'quote');
  const minQty = Math.max(1, Number((product as any).minimumOrderQty) || 1);
  const step = Math.max(1, Number((product as any).quantityStep) || 1);
  const [qty, setQty] = useState(minQty);
  const [added, setAdded] = useState(false);
  const [imgIndex, setImgIndex] = useState(0);
  // Boss ka purana feature wapas: product ka short video, sirf click par load hota hai
  // (autoplay nahi), taaki page slow na ho. Manifest se product ka video milta hai.
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [videoOpen, setVideoOpen] = useState(false);
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const [videoPlaying, setVideoPlaying] = useState(true);
  const [videoTime, setVideoTime] = useState(0);
  const [videoDur, setVideoDur] = useState(0);
  React.useEffect(() => {
    let alive = true;
    loadProductVideoManifest()
      .then((map) => {
        const entry = map.get(product.id);
        if (alive && entry) setVideoUrl(productVideoUrl(entry));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [product.id]);

  const images = useMemo(() => {
    const list = [product.imageUrl, ...((product.photos as string[] | undefined) || [])].filter(Boolean) as string[];
    return list.filter((v, i) => list.indexOf(v) === i);
  }, [product]);

  const price = Number(product.price) || 0;
  const mrp = Number((product as any).originalPrice) || 0;
  const wholesale = Number(product.wholesalePrice) || 0;
  const gst = Number(product.gstRate) || 0;
  const weight = Number((product as any).weightKg) || 0;
  // There is no review system wired to the catalogue yet, so the seeded rating
  // values must never reach a customer. Only show the line when the caller can
  // vouch that the numbers are real reviews.
  const hasReviews = reviewsVerified === true && Number(product.reviewsCount) > 0;

  const about = useMemo(() => {
    const raw = (product.description || '').trim();
    const cleaned = raw.replace(/^\d{3,5}\s+/, '').trim();
    const out: string[] = [];
    if (cleaned) out.push(cleaned);
    return out;
  }, [product.description]);

  // The short line under the price. Kept to two facts so it never wraps mid-value
  // on a 390px screen; the SKU gets its own line.
  const metaParts: string[] = [];
  if (gst > 0) metaParts.push('GST ' + gst + '% included');
  if (product.hsn) metaParts.push('HSN ' + product.hsn);

  // Only rows with a real value. A missing value drops the row and its label -
  // never print "not recorded" at a customer.
  const specRows: [string, string][] = [];
  if (product.sku) specRows.push(['SKU', product.sku]);
  if (product.hsn) specRows.push(['HSN code', product.hsn]);
  if (gst > 0) specRows.push(['GST', gst + '% included in the price']);
  if (CATEGORY_LABEL[product.category]) specRows.push(['Category', CATEGORY_LABEL[product.category]]);
  if (weight > 0) specRows.push(['Unit weight', weight + ' kg']);
  if (minQty > 1) specRows.push(['Minimum order', minQty + ' pieces']);
  if (step > 1) specRows.push(['Pack step', step + ' pieces']);

  // Product page SEO comes from the dashboard template when the owner has saved one.
  React.useEffect(() => { void applySeo(window.location.pathname, { name: product.name, price: product.price }); }, [product.id, product.name, product.price]);

  const stockLine = !inStock
    ? 'Out of stock'
    : stockManagedFlag
      ? 'In stock · ' + heldStock + ' available'
      : 'Availability confirmed on order';

  const add = (buyNow: boolean) => {
    if (!showActions) return;
    addToCart(product, clampOrderQty(product, qty));
    setAdded(true);
    if (buyNow) onBuyNow?.(product, qty);
    window.setTimeout(() => setAdded(false), 2200);
  };

  return (
    <div className="pdp">
      <div className="pdp-wrap">
        <nav className="pdp-crumbs" aria-label="Breadcrumb">
          <a href="/">Home</a>
          <ChevronRight aria-hidden="true" />
          <a href="/#products">{CATEGORY_LABEL[product.category] || 'Catalog'}</a>
          <ChevronRight aria-hidden="true" />
          <span>{product.name.length > 46 ? product.name.slice(0, 46) + '…' : product.name}</span>
        </nav>

        <div className="pdp-grid">
          {/* Gallery */}
          <div className="pdp-gallery">
            <div className="pdp-thumbs" role="group" aria-label="Product images">
              {images.map((src, i) => (
                <button
                  key={src + i}
                  type="button"
                  className={i === imgIndex ? 'pdp-thumb pdp-thumb-on' : 'pdp-thumb'}
                  onClick={() => setImgIndex(i)}
                  aria-label={'Image ' + (i + 1)}
                  aria-pressed={i === imgIndex}
                >
                  <img src={src} alt="" loading="lazy" />
                </button>
              ))}
              {images.length === 0 && <div className="pdp-thumb pdp-thumb-on" aria-hidden="true" />}
            </div>
            <div className="pdp-stage-col">
              <div className="pdp-stage">
                {images.length > 0 ? (
                  <img src={images[imgIndex]} alt={product.name} />
                ) : (
                  <span className="pdp-stage-empty">No photo uploaded</span>
                )}
              </div>
              {videoUrl && (
                <button type="button" className="pdp-video-btn" onClick={() => setVideoOpen(true)}>
                  <span aria-hidden="true">▶</span> Watch video
                </button>
              )}
            </div>
          </div>

          {/* Head: brand, title, rating, price */}
          <div className="pdp-head">
            <p className="pdp-brand">
              <span className="pdp-brand-name">{listingRoute ? "Sold by UDECS Store" : "UDECS"}</span>
              <span className="pdp-brand-sep">·</span>
              <span className="pdp-brand-cat">{CATEGORY_LABEL[product.category] || 'Catalog'}</span>
            </p>
            <h1 className="pdp-title">{customerProductTitle(product)}</h1>

            <div className="pdp-rate">
              {hasReviews ? (
                <span className="pdp-rate-real">{Number(product.rating).toFixed(1)} out of 5 · {product.reviewsCount} rating{Number(product.reviewsCount) === 1 ? '' : 's'}</span>
              ) : (
                <span className="pdp-rate-empty">No reviews yet</span>
              )}
            </div>

            <div className="pdp-price">
              <span className="pdp-amt">{displayPrice(price)}</span>
              {mrp > price && (
                <>
                  <span className="pdp-mrp">M.R.P. {displayPrice(mrp)}</span>
                  <span className="pdp-off">{Math.round(((mrp - price) / mrp) * 100)}% off</span>
                </>
              )}
              <span className="pdp-incl">Inclusive of all taxes</span>
            </div>
            {metaParts.length > 0 && <p className="pdp-taxline">{metaParts.join(' · ')}</p>}
            {product.sku && <p className="pdp-sku">SKU {product.sku}</p>}
            {!listingRoute && wholesale > 0 && wholesale < price && (
              <p className="pdp-wholesale">
                Wholesale price {formatPrice(wholesale)} per piece from {product.minWholesaleQty} pieces
              </p>
            )}
          </div>

          {/* Buy box */}
          <aside className="pdp-buy" aria-label="Buy this product">
            <div className="pdp-buy-price">{displayPrice(price)}</div>
            <p className="pdp-buy-stock">{listingRoute ? (!inStock ? 'Out of stock' : stockManagedFlag ? 'In stock' : 'Availability confirmed on order') : stockLine}</p>
            <p className="pdp-buy-deliv">{product.shippingMode === 'quote' ? 'Delivery cost is confirmed before ordering.' : 'Delivery options and charges depend on your PIN.'}</p>

            <div className="pdp-qty">
              <span className="pdp-qty-label">Quantity</span>
              <div className="pdp-qty-ctl">
                <button type="button" onClick={() => setQty((q) => Math.max(minQty, q - step))} aria-label="Decrease quantity">
                  <Minus aria-hidden="true" />
                </button>
                <span aria-live="polite">{qty}</span>
                <button type="button" disabled={capped && qty >= qtyCap} onClick={() => setQty((q) => (capped ? Math.min(qtyCap, q + step) : q + step))} aria-label="Increase quantity">
                  <Plus aria-hidden="true" />
                </button>
              </div>
              {minQty > 1 && <span className="pdp-qty-min">Minimum {minQty}</span>}
              {capped && qtyCap > 0 && qty >= qtyCap && <span className="pdp-qty-min">Only {qtyCap} available</span>}
            </div>

            <button type="button" className="pdp-add" disabled={!showActions} onClick={() => add(false)}>
              {!inStock ? 'Out of stock' : added ? (<><Check aria-hidden="true" /> Added to cart</>) : 'Add to Cart'}
            </button>
            <button type="button" className="pdp-buynow" disabled={!showActions} onClick={() => add(true)}>{inStock ? 'Buy Now' : 'Out of stock'}</button>
            <a className="pdp-wa-order" href={orderWaLink(`Namaste UDECS, mujhe ye product order karna hai: ${product.name} (SKU ${product.sku}) - Rs ${product.price}. Please details bhejiye.`)} target="_blank" rel="noopener noreferrer" aria-label="Order on WhatsApp">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.2-1.8-.9-2-1-.3-.1-.5-.2-.7.1-.2.3-.7 1-.9 1.2-.2.2-.3.2-.6.1-.3-.2-1.3-.5-2.4-1.5-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.5.1-.6l.5-.6c.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5 0-.2-.7-1.6-.9-2.2-.2-.6-.5-.5-.7-.5h-.6c-.2 0-.6.1-.9.4-.3.3-1.1 1-1.1 2.5s1.1 2.9 1.3 3.1c.1.2 1.9 3 4.6 4.1 2.3.9 2.7.8 3.2.7.5-.1 1.6-.7 1.8-1.3.2-.6.2-1.2.2-1.3-.1-.2-.2-.2-.5-.4z"/><path d="M12 2C6.5 2 2 6.5 2 12c0 1.8.5 3.5 1.4 5L2 22l5.2-1.4C8.6 21.5 10.2 22 12 22c5.5 0 10-4.5 10-10S17.5 2 12 2zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3.1.8.8-3-.2-.3C3.9 15 3.5 13.5 3.5 12 3.5 7.3 7.3 3.5 12 3.5S20.5 7.3 20.5 12 16.7 20.2 12 20.2z"/></svg>
              Order on WhatsApp
            </a>

            {listingRoute && product.shippingMode === 'quote' && <p>Contact store support for a delivery quote before buying.</p>}
            <div className="sky-payline"><a href="/payment-policy.html">Payment policy</a></div>

            <ul className="pdp-facts">
              <li><RotateCcw aria-hidden="true" />7-day returns on eligible unused retail products</li>
              <li><FileText aria-hidden="true" />GST bill with every order</li>
              <li><Truck aria-hidden="true" /><a href="/shipping-policy.html">Shipping policy</a></li>
              <li><ShieldCheck aria-hidden="true" />Sold by UDECS · GSTIN 19AODPH1519N1ZS</li>
            </ul>
          </aside>

          {/* Body: about, specs, order info */}
          <div className="pdp-body">
            <section className="pdp-card">
              <h2>About this item</h2>
              {about.length > 0 ? (
                <ul className="pdp-bullets">
                  {about.map((b) => (
                    <li key={b}>{b}</li>
                  ))}
                </ul>
              ) : (
                <p className="pdp-empty">No product description in the catalogue yet.</p>
              )}
            </section>

            {specRows.length > 0 && (
              <section className="pdp-card">
                <h2>Product details</h2>
                <table className="pdp-spec">
                  <tbody>
                    {specRows.map(([label, value]) => (
                      <tr key={label}>
                        <th scope="row">{label}</th>
                        <td>{value}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            <section className="pdp-card">
              <h2>Order &amp; delivery</h2>
              <ul className="pdp-bullets">
                <li><a href="/shipping-policy.html">Delivery areas and charges</a></li>
                <li><a href="/return-refund-policy.html">Returns and refund policy</a></li>
                <li><a href="/payment-policy.html">Accepted payment options</a></li>
                <li>Questions before ordering: WhatsApp a person on {ORDER_WHATSAPP_DISPLAY} or call {CALL_SUPPORT_DISPLAY}.</li>
              </ul>
            </section>
          </div>
        </div>
      </div>

      {/* Phone sticky bar */}
      <div className="pdp-sticky">
        <div className="pdp-sticky-price">
          <span>{displayPrice(price)}</span>
          <small>Inclusive of all taxes</small>
        </div>
        <button type="button" className="pdp-sticky-add" disabled={!showActions} onClick={() => add(false)}>
          {!inStock ? 'Out of stock' : added ? 'Added' : 'Add to Cart'}
        </button>
        <button type="button" className="pdp-sticky-buy" disabled={!showActions} onClick={() => add(true)}>Buy Now</button>
      </div>

      {videoOpen && videoUrl && (
        <div className="pdp-video-overlay" role="dialog" aria-modal="true" aria-label={'Video: ' + product.name} onClick={() => setVideoOpen(false)}>
          <div className="pdp-video-box" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="pdp-video-close" onClick={() => setVideoOpen(false)} aria-label="Close video">✕</button>
            <video
              ref={videoRef}
              src={videoUrl}
              autoPlay
              playsInline
              preload="metadata"
              onLoadedMetadata={(e) => setVideoDur(e.currentTarget.duration || 0)}
              onTimeUpdate={(e) => setVideoTime(e.currentTarget.currentTime)}
              onPlay={() => setVideoPlaying(true)}
              onPause={() => setVideoPlaying(false)}
              onEnded={() => setVideoPlaying(false)}
            />
            <div className="pdp-video-bar">
              <button
                type="button"
                className="pdp-video-play"
                aria-label={videoPlaying ? 'Pause video' : 'Play video'}
                onClick={() => {
                  const v = videoRef.current;
                  if (!v) return;
                  if (v.paused) { void v.play(); } else { v.pause(); }
                }}
              >
                {videoPlaying ? '❚❚' : '▶'}
              </button>
              <input
                className="pdp-video-seek"
                type="range"
                min={0}
                max={Math.max(1, Math.round(videoDur))}
                step={1}
                value={Math.min(Math.round(videoTime), Math.round(videoDur) || 0)}
                aria-label="Video progress"
                onChange={(e) => {
                  const v = videoRef.current;
                  if (!v) return;
                  const t = Number(e.target.value);
                  v.currentTime = t;
                  setVideoTime(t);
                }}
              />
              <span className="pdp-video-time">{Math.floor(videoTime)}s / {Math.round(videoDur)}s</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
