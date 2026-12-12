import {ORDER_WHATSAPP_DISPLAY} from '../../lib/whatsappNumbers';
import React, { useMemo, useState } from 'react';
import { ChevronRight, Minus, Plus, ShieldCheck, Truck, RotateCcw, FileText, Check } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { Product } from '../../types';
import { customerProductTitle, wholesaleAvailability } from '../../lib/wholesale';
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

export const ProductPage: React.FC<ProductPageProps> = ({ product, reviewsVerified, onBuyNow, onClose, listingRoute }) => {
  const { addToCart, formatPrice } = useStore();
  const displayPrice = listingRoute ? (n: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(n) : formatPrice;
  const available = wholesaleAvailability(product);
  const showActions = available && (!listingRoute || product.shippingMode !== 'quote');
  const minQty = Math.max(1, Number((product as any).minimumOrderQty) || 1);
  const step = Math.max(1, Number((product as any).quantityStep) || 1);
  const [qty, setQty] = useState(minQty);
  const [added, setAdded] = useState(false);
  const [imgIndex, setImgIndex] = useState(0);

  const images = useMemo(() => {
    const list = [product.imageUrl, ...((product.photos as string[] | undefined) || [])].filter(Boolean) as string[];
    return list.length ? list : [];
  }, [product]);

  const price = Number(product.price) || 0;
  const mrp = Number((product as any).originalPrice) || 0;
  const wholesale = Number(product.wholesalePrice) || 0;
  const gst = Number(product.gstRate) || 0;
  const stock = Number(product.stock) || 0;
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

  const stockLine = product.stockManaged
    ? stock > 0
      ? 'In stock · ' + stock + ' available'
      : 'Out of stock'
    : product.supplierInStock
      ? 'Supplier in stock · availability confirmed on order'
      : 'Availability confirmed on order';

  const add = (buyNow: boolean) => {
    if (!showActions) return;
    addToCart(product, qty);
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
            <div className="pdp-stage">
              {images.length > 0 ? (
                <img src={images[imgIndex]} alt={product.name} />
              ) : (
                <span className="pdp-stage-empty">No photo uploaded</span>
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
            <p className="pdp-buy-stock">{listingRoute ? (product.stockManaged === false ? 'Availability confirmed on order' : (available ? 'In stock' : 'Out of stock')) : stockLine}</p>
            <p className="pdp-buy-deliv">{product.shippingMode === 'quote' ? 'Delivery cost is confirmed before ordering.' : 'Delivery options and charges depend on your PIN.'}</p>

            <div className="pdp-qty">
              <span className="pdp-qty-label">Quantity</span>
              <div className="pdp-qty-ctl">
                <button type="button" onClick={() => setQty((q) => Math.max(minQty, q - step))} aria-label="Decrease quantity">
                  <Minus aria-hidden="true" />
                </button>
                <span aria-live="polite">{qty}</span>
                <button type="button" onClick={() => setQty((q) => q + step)} aria-label="Increase quantity">
                  <Plus aria-hidden="true" />
                </button>
              </div>
              {minQty > 1 && <span className="pdp-qty-min">Minimum {minQty}</span>}
            </div>

            <button type="button" className="pdp-add" disabled={!showActions} onClick={() => add(false)}>
              {added ? (<><Check aria-hidden="true" /> Added to cart</>) : 'Add to Cart'}
            </button>
            <button type="button" className="pdp-buynow" disabled={!showActions} onClick={() => add(true)}>Buy Now</button>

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
                <li>Questions before ordering: WhatsApp a person on {ORDER_WHATSAPP_DISPLAY}.</li>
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
          {added ? 'Added' : 'Add to Cart'}
        </button>
        <button type="button" className="pdp-sticky-buy" disabled={!showActions} onClick={() => add(true)}>Buy Now</button>
      </div>
    </div>
  );
};
