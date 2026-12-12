import { useEffect, useState } from 'react';
import { restGetDoc } from '../../firebase/firestoreRest';
import { ProductPage } from './ProductPage';
import type { Product } from '../../types';
import { customerProductText, customerProductTitle, wholesaleAvailability } from '../../lib/wholesale';
import { productPath, verifiedProductImage } from '../../lib/productSeo.mjs';

type LiveProduct = Product & { brand?: string; hidden?: boolean; gatewayVerification?: boolean; browseOnly?: boolean };
const origin = 'https://udecs.store';
export const isQuoteProduct = (p: LiveProduct) => p.supplier === 'rajkot' || p.category === 'wholesale' || p.shippingMode === 'quote' || p.gstExtra === true;
export function listingSchema(p: LiveProduct, image?: string) {
  const url = origin + productPath(p.id);
  const quote = isQuoteProduct(p);
  const brand = typeof p.brand === 'string' ? p.brand.trim() : '';
  return {
    '@context': 'https://schema.org', '@type': 'Product', url,
    name: customerProductTitle(p), sku: p.sku,
    ...(p.description ? { description: customerProductText(p,p.description) } : {}),
    ...(image ? { image: [image] } : {}),
    ...(brand ? { brand: { '@type': 'Brand', name: brand } } : {}),
    ...(!quote && p.stockManaged !== false && Number.isFinite(p.stock) && Number.isFinite(p.price) && p.price > 0 && !p.browseOnly ? { offers: {
      '@type':'Offer', url, price: p.price.toFixed(2), priceCurrency:'INR',
      availability: 'https://schema.org/' + (wholesaleAvailability(p) ? 'InStock' : 'OutOfStock'),
      seller: { '@type':'Organization', name:'UDECS Store' },
    }} : {}),
  };
}
export function ProductRoute({id, onBuyNow}: {id:string; onBuyNow: (p:Product,q:number)=>void}) {
  const [record,setRecord] = useState<LiveProduct>();
  const [image,setImage] = useState<string>();
  const [status,setStatus] = useState<'loading'|'ready'|'removed'|'offline'>('loading');
  useEffect(() => {
    let active = true;
    restGetDoc('products',id).then(async ({exists,data}) => {
      if (!active) return;
      if (!exists || data.hidden || data.gatewayVerification || data.listingStatus === 'draft') { setStatus('removed'); return; }
      if (typeof data.name !== 'string' || !data.name || typeof data.sku !== 'string' || !data.sku) { setStatus('offline'); return; }
      const product = {...data,id} as LiveProduct;
      const url = await verifiedProductImage(product).catch(() => undefined);
      if (active) { setImage(url); setRecord(product); setStatus('ready'); }
    }).catch(() => { if (active) setStatus('offline'); });
    return () => { active = false; };
  },[id]);
  useEffect(() => {
    if (status !== 'removed') return;
    const el = document.createElement('meta'); el.name = 'robots'; el.content = 'noindex'; document.head.append(el);
    return () => el.remove();
  },[status]);
  if (!record || status !== 'ready') return <section className="pdp"><div className="pdp-wrap"><p role="status">{status === 'loading' ? 'Checking current product details…' : status === 'removed' ? 'This product is no longer listed.' : 'Live product details are unavailable right now. Please try again before ordering.'}</p><a href="/#products">Browse UDECS Store</a></div></section>;
  const quote = isQuoteProduct(record);
  const schema = JSON.stringify(listingSchema(record,image)).replace(/</g, '\\u003c');
  return <>
    <script type="application/ld+json">{schema}</script>
    {quote ? <section className="pdp"><div className="pdp-wrap"><nav className="pdp-crumbs" aria-label="Breadcrumb"><a href="/">UDECS Store</a> / Catalog</nav><div className="pdp-card"><p className="pdp-brand">UDECS Store · Quote required</p><h1 className="pdp-title">{customerProductTitle(record)}</h1><p className="pdp-sku">SKU {record.sku}</p>{(record.imageUrl || record.photos?.[0]) && <img className="max-w-full rounded-lg mb-4" width="340" src={record.imageUrl || record.photos?.[0]} alt={customerProductTitle(record)} />}<p>{customerProductText(record,record.description)}</p><p>Confirm availability, delivery and the total price with UDECS before ordering.</p><a href={record.supplier === 'rajkot' || record.category === 'wholesale' ? '/b2b.html#wholesale' : '/shipping-policy.html'}>See ordering and delivery options</a></div></div></section> : <ProductPage product={record} listingRoute onBuyNow={onBuyNow} />}
  </>;
}
