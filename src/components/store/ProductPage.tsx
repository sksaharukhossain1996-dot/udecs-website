import React, { useMemo, useState } from 'react';
import { ChevronRight, Minus, Plus, ShieldCheck, Truck, RotateCcw, FileText, Check } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { Product } from '../../types';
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
}

export const ProductPage: React.FC<ProductPageProps> = ({ product, reviewsVerified, onBuyNow, onClose }) => {
  const { addToCart, formatPrice } = useStore();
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
              <span className="pdp-brand-name">UDECS</span>
              <span className="pdp-brand-sep">·</span>
              <span className="pdp-brand-cat">{CATEGORY_LABEL[product.category] || 'Catalog'}</span>
            </p>
            <h1 className="pdp-title">{product.name}</h1>

            <div className="pdp-rate">
              {hasReviews ? (
                <span className="pdp-rate-real">{Number(product.rating).toFixed(1)} out of 5 · {product.reviewsCount} rating{Number(product.reviewsCount) === 1 ? '' : 's'}</span>
              ) : (
                <span className="pdp-rate-empty">No reviews yet</span>
              )}
            </div>

            <div className="pdp-price">
              <span className="pdp-amt">{formatPrice(price)}</span>
              {mrp > price && (
                <>
                  <span className="pdp-mrp">M.R.P. {formatPrice(mrp)}</span>
                  <span className="pdp-off">{Math.round(((mrp - price) / mrp) * 100)}% off</span>
                </>
              )}
              <span className="pdp-incl">Inclusive of all taxes</span>
            </div>
            {metaParts.length > 0 && <p className="pdp-taxline">{metaParts.join(' · ')}</p>}
            {product.sku && <p className="pdp-sku">SKU {product.sku}</p>}
            {wholesale > 0 && wholesale < price && (
              <p className="pdp-wholesale">
                Wholesale price {formatPrice(wholesale)} per piece from {product.minWholesaleQty} pieces
              </p>
            )}
          </div>

          {/* Buy box */}
          <aside className="pdp-buy" aria-label="Buy this product">
            <div className="pdp-buy-price">{formatPrice(price)}</div>
            <p className="pdp-buy-stock">{stockLine}</p>
            <p className="pdp-buy-deliv">Delivery charge calculated by your PIN at checkout. Prepaid orders of ₹1,000 or more ship free.</p>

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

            <button type="button" className="pdp-add" onClick={() => add(false)}>
              {added ? (<><Check aria-hidden="true" /> Added to cart</>) : 'Add to Cart'}
            </button>
            <button type="button" className="pdp-buynow" onClick={() => add(true)}>Buy Now</button>

            <div className="sky-payline">
              <b>Payment on UDECS Pay</b>
              <span>UPI, cards and net banking. Receipt comes from UDECS Pay.</span>
            </div>

            <ul className="pdp-facts">
              <li><RotateCcw aria-hidden="true" />7-day return, return courier on us</li>
              <li><FileText aria-hidden="true" />GST bill with every order</li>
              <li><Truck aria-hidden="true" />Cash on Delivery available across India</li>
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
                <li>Delivery charge is calculated from your PIN at checkout. Prepaid orders of ₹1,000 or more ship free.</li>
                <li>Cash on Delivery is available; the COD charge is shown in your total before you confirm.</li>
                <li>Every order carries a GST bill. 7-day return on unused products, return courier on us.</li>
                <li>Payment is collected on UDECS Pay — UPI, cards and net banking. The receipt comes from UDECS Pay.</li>
                <li>Questions before ordering: WhatsApp a person on +91 98454 85437.</li>
              </ul>
            </section>
          </div>
        </div>
      </div>

      {/* Phone sticky bar */}
      <div className="pdp-sticky">
        <div className="pdp-sticky-price">
          <span>{formatPrice(price)}</span>
          <small>Inclusive of all taxes</small>
        </div>
        <button type="button" className="pdp-sticky-add" onClick={() => add(false)}>
          {added ? 'Added' : 'Add to Cart'}
        </button>
        <button type="button" className="pdp-sticky-buy" onClick={() => add(true)}>Buy Now</button>
      </div>
    </div>
  );
};
