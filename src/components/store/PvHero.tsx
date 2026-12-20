import React, { useEffect, useRef, useState } from 'react';
import { PUBLIC_CATALOG_API } from '../../firebase/publicCatalog';

/* Retail storefront home carousel. Boss 12 Dec 23:00: the existing hero
   becomes a sliding banner - same place in the page, same job, no new sections.
   Copy stays inside what the shop already sells; no shipping or COD claim that
   the policy pages do not confirm. Every slide carries its own visual panel so
   no half of the banner is ever empty. */

const Art = ({ kind }: { kind: string }) => {
  if (kind === 'b') {
    return (
      <svg viewBox="0 0 240 200" aria-hidden="true" className="pv-hero-svg">
        <ellipse cx="120" cy="150" rx="78" ry="14" fill="rgba(0,0,0,.18)" />
        <path d="M46 84h148l-14 62a10 10 0 0 1-10 8H70a10 10 0 0 1-10-8Z" fill="rgba(255,255,255,.9)" />
        <path d="M46 84h148l-4 18H50Z" fill="rgba(255,255,255,.55)" />
        <path d="M188 92h22a16 16 0 0 1 0 32h-14" fill="none" stroke="rgba(255,255,255,.9)" strokeWidth="9" strokeLinecap="round" />
        <circle cx="120" cy="66" r="7" fill="rgba(255,255,255,.75)" />
        <path d="M112 74c0-6 3-9 8-9s8 3 8 9" fill="none" stroke="rgba(255,255,255,.6)" strokeWidth="4" />
      </svg>
    );
  }
  if (kind === 'c') {
    return (
      <svg viewBox="0 0 240 200" aria-hidden="true" className="pv-hero-svg">
        <ellipse cx="120" cy="158" rx="76" ry="13" fill="rgba(0,0,0,.18)" />
        <path d="M62 104h116v54H62Z" fill="rgba(255,255,255,.9)" />
        <path d="M62 104h116v16H62Z" fill="rgba(255,255,255,.5)" />
        <path d="M120 104V70m0 0 34 12-34 12" fill="none" stroke="rgba(255,255,255,.75)" strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M46 158h148" stroke="rgba(255,255,255,.5)" strokeWidth="6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 240 200" aria-hidden="true" className="pv-hero-svg">
      <ellipse cx="120" cy="162" rx="80" ry="13" fill="rgba(0,0,0,.18)" />
      <path d="M52 96h136v54H52Z" fill="rgba(255,255,255,.88)" />
      <path d="M52 96h136v14H52Z" fill="rgba(255,255,255,.5)" />
      <path d="M84 96V74h72v22" fill="none" stroke="rgba(255,255,255,.8)" strokeWidth="8" strokeLinecap="round" />
      <path d="M120 46v34m0-34 20 8-20 8" fill="none" stroke="rgba(255,255,255,.65)" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="76" cy="152" r="9" fill="rgba(255,255,255,.7)" />
      <circle cx="164" cy="152" r="9" fill="rgba(255,255,255,.7)" />
    </svg>
  );
};

const SLIDES = [
  {
    eyebrow: 'Now shipping across India - USA & UK coming soon',
    title: 'Kitchen & household essentials, made for everyday use.',
    body: 'UDECS sources durable cookware, smart storage and home essentials - built for real kitchens, priced fairly, and delivered across India.',
    cta: 'Shop Best Sellers',
    tint: 'a',
  },
  {
    eyebrow: 'Cookware & dining',
    title: 'Pans, tawas and dinner sets that take daily use.',
    body: 'Everyday kitchen tools with a GST bill on every order and COD available in India.',
    cta: 'Shop Best Sellers',
    tint: 'b',
  },
  {
    eyebrow: 'Wholesale & B2B',
    title: 'Buy household essentials in bulk, priced by the piece.',
    body: 'Minimum 100 pieces per product, GST shown before payment.',
    cta: 'Shop Best Sellers',
    tint: 'c',
  },
];

const SHIP = [
  ['India', 'COD available'],
  ['India', 'delivery estimated 5-7 days after dispatch'],
  ['USA & UK', 'Coming soon'],
  ['GSTIN', '19AODPH1519N1ZS'],
];

export const PvHero: React.FC = () => {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const start = useRef(0);
  // Owner-uploaded banner photos (dashboard -> KV). A slide without a photo keeps
  // its built-in artwork, so a missing upload never leaves the hero empty.
  const [banners, setBanners] = useState<Record<string, string>>({});
  useEffect(() => {
    let live = true;
    fetch(PUBLIC_CATALOG_API + '/api/public/banners')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (live && d && d.banners) setBanners(d.banners); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(() => setI(v => (v + 1) % SLIDES.length), 4500);
    return () => clearTimeout(t);
  }, [i, paused]);
  const go = (n: number) => setI((n + SLIDES.length) % SLIDES.length);

  return (
    <section
      className="pv-hero"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={e => { start.current = e.touches[0].clientX; setPaused(true); }}
      onTouchEnd={e => { const d = e.changedTouches[0].clientX - start.current; if (Math.abs(d) > 40) go(i + (d < 0 ? 1 : -1)); setPaused(false); }}
      aria-label="Featured"
    >
      <div className="pv-hero-track" style={{ transform: `translateX(-${i * 100}%)` }}>
        {SLIDES.map((s, n) => (
          <div className={`pv-hero-slide tint-${s.tint}`} key={s.eyebrow}>
            <div className="pv-hero-inner">
              <span className="pv-hero-eyebrow">{s.eyebrow}</span>
              <h1>{s.title}</h1>
              <p>{s.body}</p>
              <div className="pv-hero-ctas">
                <a className="pv-hero-cta" href="/customer-app.html">Shop Now</a>
                <a className="pv-hero-cta ghost" href="#products">{s.cta}</a>
                <a className="pv-hero-cta ghost" href="#categories">Browse Categories</a>
              </div>
              <div className="pv-ship-strip" role="list" aria-label="Shipping and billing">
                {SHIP.map(([k, v]) => (
                  <span role="listitem" key={`${k}-${v}`}><b>{k}</b><small>{v}</small></span>
                ))}
              </div>
            </div>
            <div className={`pv-hero-art art-${s.tint}`}>
              {banners['hero-' + (n + 1)] ? (
                <img className="pv-hero-photo" src={PUBLIC_CATALOG_API + banners['hero-' + (n + 1)]} alt="" loading={n === 0 ? 'eager' : 'lazy'} />
              ) : (
                <Art kind={s.tint} />
              )}
            </div>
          </div>
        ))}
      </div>
      <button type="button" className="pv-hero-arrow left" aria-label="Previous slide" onClick={() => go(i - 1)}>&#8249;</button>
      <button type="button" className="pv-hero-arrow right" aria-label="Next slide" onClick={() => go(i + 1)}>&#8250;</button>
      <div className="pv-hero-dots">
        {SLIDES.map((s, n) => (
          <button key={s.eyebrow} type="button" aria-label={`Slide ${n + 1}`} aria-current={n === i} className={n === i ? 'on' : ''} onClick={() => go(n)} />
        ))}
      </div>
    </section>
  );
};
