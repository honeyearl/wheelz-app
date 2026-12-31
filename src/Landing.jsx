// The landing parts of a storefront: the hero (the name set as large as the page allows, on the bottom edge of a
// photograph of its own place) and the closing field (the name again, on ink, over a wave field drawn from that name).
// Used by the marketplace ("/"), an operator's storefront ("/<page>") and an operator's locations page (/srpr).
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { calm, useReveal } from './landingKit.js';

// The one action: it brings the booking part of the page into view
const goTo = (target) => () => {
  const el = document.querySelector(target);
  if (el) el.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth', block: 'start' });
};

// A long name stands on two lines, split at the space nearest its middle
const linesOf = (name) => {
  const s = String(name || '').trim();
  if (s.length <= 10 || !s.includes(' ')) return [s];
  let cut = -1;
  for (let i = 0; i < s.length; i += 1) if (s[i] === ' ' && (cut < 0 || Math.abs(i - s.length / 2) < Math.abs(cut - s.length / 2))) cut = i;
  return [s.slice(0, cut), s.slice(cut + 1)];
};

// The name, sized so its widest line runs from one page margin to the other (no wider than 24% of the page per letter-height)
function Monument({ as: Tag = 'h1', name, label, reveal = false }) {
  const ref = useRef(null);
  const lines = useMemo(() => linesOf(name), [name]);
  const key = lines.join('|');
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      const room = el.clientWidth;
      if (!room) return;
      el.style.fontSize = '100px';
      const widest = Math.max(...[...el.querySelectorAll('.lp-line')].map((s) => s.offsetWidth), 1);
      el.style.fontSize = `${Math.floor(Math.min((100 * room) / widest, window.innerWidth * 0.24, (window.innerHeight * (lines.length > 1 ? 0.54 : 0.36)) / lines.length))}px`;
    };
    fit();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit);
    const seen = new ResizeObserver(fit);
    seen.observe(el);
    return () => seen.disconnect();
  }, [key, lines.length]);
  return (
    <Tag ref={ref} className="lp-name">
      {label && <span className="sr-only">{label}</span>}
      <span aria-hidden={label ? 'true' : undefined}>
        {lines.map((l, i) => <span key={l} className="lp-line-row"><span className="lp-line" data-reveal={reveal ? '' : undefined} style={{ '--d': `${i * 90}ms` }}>{l}</span></span>)}
      </span>
    </Tag>
  );
}

export function LandingHero({ name, label, sentence, action, target, pictures, lang = 'en' }) {
  const [on, setOn] = useState(0);
  useEffect(() => {
    if (pictures.length < 2 || calm()) return undefined;
    const turn = setInterval(() => { if (!document.hidden) setOn((n) => (n + 1) % pictures.length); }, 6000);
    return () => clearInterval(turn);
  }, [pictures.length]);
  return (
    <section className="lp-hero">
      <div className="lp-pictures">
        {pictures.map((p, i) => (
          <picture key={p.src}>
            {p.phone && <source media="(max-width: 640px)" srcSet={p.phone} />}
            <img src={p.src} width={p.w} height={p.h} alt={p[lang] || p.en} loading={i ? 'lazy' : undefined} fetchPriority={i ? undefined : 'high'} decoding="async" className={i === on ? 'is-on' : ''} style={{ objectPosition: p.at }} />
          </picture>
        ))}
      </div>
      <div className="lp-shade" aria-hidden="true" />
      <div className="lp-hero-words">
        <div className="lp-hero-top">
          {sentence && <p className="lp-sentence">{sentence}</p>}
          {action && <button type="button" onClick={goTo(target)} className="lp-button lp-enter">{action}</button>}
        </div>
        <Monument name={name} label={label} />
      </div>
    </section>
  );
}

// A small seeded generator, so one name always draws the same water
const seeded = (text) => {
  let a = 2166136261;
  for (const ch of String(text)) a = Math.imul(a ^ ch.codePointAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

// The bay as lines: each one a sum of three sine waves whose lengths, heights and speeds come from the name
function Waves({ seed }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas && canvas.getContext && canvas.getContext('2d');
    if (!ctx) return undefined;
    const rand = seeded(seed);
    const COUNT = 26;
    // three swells shared by every line; each line sits a little further along them, so the field moves as one water
    const parts = [0, 1, 2].map((k) => ({ len: (420 + rand() * 520) / (k * 1.7 + 1), tall: (0.5 + rand() * 0.5) / (k + 1), shift: rand() * Math.PI * 2, drift: (2 + rand() * 5) * (rand() < 0.5 ? -1 : 1), pace: (0.14 + rand() * 0.22) * (k % 2 ? -1 : 1) }));
    const rows = Array.from({ length: COUNT }, (_, i) => i / (COUNT - 1));
    let w = 0;
    let h = 0;
    let frame = 0;
    const size = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    const draw = (ms) => {
      const t = ms / 1000;
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1.25;
      for (const depth of rows) {
        const base = h * (0.06 + 0.92 * depth ** 1.5);
        const swell = 3 + 15 * depth;
        ctx.strokeStyle = `rgba(246, 246, 246, ${(0.1 + 0.3 * depth).toFixed(3)})`;
        ctx.beginPath();
        for (let x = -8; x <= w + 8; x += 8) {
          let y = base;
          for (const p of parts) y += swell * p.tall * Math.sin((x / p.len) * Math.PI * 2 + p.shift + depth * p.drift + t * p.pace);
          if (x === -8) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    };
    const still = calm();
    const loop = (ms) => {
      draw(ms);
      frame = requestAnimationFrame(loop);
    };
    const resized = new ResizeObserver(() => { size(); if (still) draw(0); });
    resized.observe(canvas);
    size();
    if (still) draw(0); else frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); resized.disconnect(); };
  }, [seed]);
  return <canvas ref={ref} className="lp-waves" aria-hidden="true" />;
}

export function LandingClose({ name, action, target }) {
  const ref = useReveal();
  return (
    <section ref={ref} className="lp-close">
      <Waves seed={name} />
      <div className="lp-close-words">
        <Monument as="h2" name={name} reveal />
        {action && <div data-reveal style={{ '--d': '240ms' }}><button type="button" onClick={goTo(target)} className="lp-button">{action}</button></div>}
      </div>
    </section>
  );
}
