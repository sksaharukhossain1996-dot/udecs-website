import React, { useEffect, useRef, useState } from 'react';

/* Premium preview only (?premium=1). Boss 12 Dec 23:00: the existing hero
   becomes a sliding banner - same place in the page, same job, no new sections.
   Copy stays inside what the shop already sells; no shipping or COD claim that
   the policy pages do not confirm. */
const SLIDES = [
  { eyebrow: 'THE UNICK COLLECTION', title: 'Home & kitchen, delivered across India.', body: '400+ products. GST bill with every order, COD available.', cta: 'Explore Catalog', href: '#products', tint: 'a' },
  { eyebrow: 'KITCHEN & DINING', title: 'Everyday cooking, made easier.', body: 'Cookware, tools and dining for the Indian kitchen.', cta: 'Shop kitchen', href: '#products?category=kitchen', tint: 'b' },
  { eyebrow: 'WHOLESALE & B2B', title: 'Buy in bulk, priced by the piece.', body: 'Minimum 100 pieces per product, GST shown before payment.', cta: 'See wholesale', href: '#products?category=b2b', tint: 'c' },
];

export const PvHero: React.FC = () => {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const start = useRef(0);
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
        {SLIDES.map(s => (
          <div className={`pv-hero-slide tint-${s.tint}`} key={s.eyebrow}>
            <div className="pv-hero-inner">
              <span className="pv-hero-eyebrow">{s.eyebrow}</span>
              <h1>{s.title}</h1>
              <p>{s.body}</p>
              <a className="pv-hero-cta" href={s.href}>{s.cta}</a>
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
