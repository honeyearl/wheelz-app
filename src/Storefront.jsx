// The storefront: every operator's experiences (the marketplace, at "/") or one operator's (at "/<operator code>").
// It opens on the name over a picture of the place, lists each experience with its picture, and closes on the name again.
// An experience opens its own booking page; one that is not on sale yet takes an email for its waitlist.
import React, { useMemo, useState } from 'react';
import { joinWaitlist } from './api.js';
import { LandingHero, LandingClose } from './Landing.jsx';
import { heroPictures, taglineOf, useReveal } from './landingKit.js';

const WORDS = {
  en: {
    place: 'Cataño', title: 'Things to do in Cataño', sub: 'Book tours, rentals and experiences from local operators.',
    all: 'All', tours: 'Tours', rentals: 'Rentals', exp: 'Experiences', book: 'Book', wait: 'Join waitlist', soon: 'Opening soon',
    email: 'Email', join: 'Join', joined: 'You are on the list.', failed: 'Something went wrong. Please try again.',
    unit: { person: 'guest', group: 'group', hour: 'hr', day: 'day' }
  },
  es: {
    place: 'Cataño', title: 'Qué hacer en Cataño', sub: 'Reserva tours, alquileres y experiencias de operadores locales.',
    all: 'Todo', tours: 'Tours', rentals: 'Alquileres', exp: 'Experiencias', book: 'Reservar', wait: 'Unirme a la lista', soon: 'Próximamente',
    email: 'Correo electrónico', join: 'Unirme', joined: 'Ya estás en la lista.', failed: 'Algo salió mal. Inténtalo de nuevo.',
    unit: { person: 'persona', group: 'grupo', hour: 'hr', day: 'día' }
  }
};
const kindOf = (c) => (c.category === 'tours' ? 'tours' : c.type === 'rental' ? 'rentals' : 'exp');
// Descubre's own pictures come in two widths; the hero takes the wide one
const wide = (url) => (/^https:\/\/descubrecatano\.com\/img\/.+-900\.jpg$/.test(url) ? url.replace(/-900\.jpg$/, '-1800.jpg') : url);

function Waitlist({ card, lang, w }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [state, setState] = useState(''); // '' | 'busy' | 'done' | an error message
  if (state === 'done') return <span role="status" className="text-base font-semibold text-[#3D3D40]">{w.joined}</span>;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="lp-quiet">{w.wait}</button>;
  const send = async (e) => {
    e.preventDefault();
    setState('busy');
    try {
      await joinWaitlist(card.slug, email, lang);
      setState('done');
    } catch (err) {
      setState(err.message || w.failed);
    }
  };
  return (
    <form onSubmit={send} className="w-full max-w-md space-y-2">
      <div className="flex gap-2">
        <input type="email" required autoFocus aria-label={w.email} placeholder={w.email} value={email} onChange={(e) => setEmail(e.target.value)} className="min-w-0 flex-1 min-h-[3.25rem] px-4 rounded-xl border-2 border-[#3D3D40] focus:border-[#FEC008] focus:outline-none text-base bg-white" />
        <button type="submit" disabled={state === 'busy'} className="lp-button disabled:opacity-50">{w.join}</button>
      </div>
      {state && state !== 'busy' && <div role="alert" className="text-base text-[#D9251C]">{state}</div>}
    </form>
  );
}

export default function Storefront({ cards = [], operators = [], operator = null, lang = 'en' }) {
  const w = WORDS[lang] || WORDS.en;
  const [filter, setFilter] = useState('all');
  // The marketplace leaves out what an admin switched off; an operator's page shows everything of theirs
  const mine = useMemo(() => (operator ? cards.filter((c) => c.operator === operator.code) : cards.filter((c) => c.market !== false)), [cards, operator]);
  const kinds = ['tours', 'rentals', 'exp'].filter((k) => mine.some((c) => kindOf(c) === k));
  const active = kinds.includes(filter) ? filter : 'all';
  const shown = active === 'all' ? mine : mine.filter((c) => kindOf(c) === active);
  const by = Object.fromEntries(operators.map((o) => [o.code, o]));
  const unit = (u) => w.unit[u] || u;
  const chip = (k, label) => <button key={k} type="button" aria-pressed={active === k} onClick={() => setFilter(k)} className="lp-quiet">{label}</button>;
  // An operator's page opens on its own pictures, then the place; the marketplace opens on the place
  const pictures = useMemo(() => {
    const place = heroPictures();
    if (!operator) return place;
    const own = [...new Set(mine.map((c) => c.heroImage).filter(Boolean).map(wide))].map((src) => ({ src, en: mine.find((c) => wide(c.heroImage) === src).name.en, es: mine.find((c) => wide(c.heroImage) === src).name.es }));
    const rest = place.filter((p) => !/scooters/.test(p.src) && !own.some((o) => o.src === p.src));
    return [...own, ...rest].slice(0, 4);
  }, [mine, operator]);
  const name = operator ? operator.name : w.place;
  // The button says what the page can do: book, join a waitlist, or nothing when nothing is listed
  const action = mine.some((c) => c.status === 'bookable') ? w.book : mine.length ? w.wait : '';
  const list = useReveal([shown.map((c) => c.slug).join(' ')]);

  return (
    <div>
      <LandingHero name={name} label={operator ? '' : w.title} sentence={operator ? taglineOf(operator, lang) : w.sub} action={action} target="#experiences" pictures={pictures} lang={lang} />
      <section id="experiences" ref={list} className="lp-list scroll-mt-16">
        {!operator && <h2 data-reveal className="font-display text-[1.75rem] md:text-4xl font-semibold tracking-tight leading-[1.1] text-[#3D3D40]">{w.title}</h2>}
        {kinds.length > 1 && <div role="group" aria-label={w.all} data-reveal className={`flex flex-wrap gap-2 ${operator ? '' : 'mt-6'}`}>{chip('all', w.all)}{kinds.map((k) => chip(k, w[k]))}</div>}
        {shown.length === 0 && <p data-reveal className="mt-10 text-lg text-[#3D3D40]">{w.soon}</p>}
        <ul className={!operator || kinds.length > 1 ? 'mt-10 md:mt-16' : ''}>
          {shown.map((c) => {
            const title = c.name[lang] || c.name.en;
            const onSale = c.status === 'bookable';
            const about = c.shortDescription ? c.shortDescription[lang] || c.shortDescription.en : '';
            const facts = [onSale ? c.duration[lang] || c.duration.en : w.soon, onSale && c.meetingPoint].filter(Boolean).join(' • ');
            const picture = c.heroImage ? <img src={c.heroImage} alt="" loading="lazy" decoding="async" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} /> : null;
            return (
              <li key={c.slug} className="lp-row">
                {onSale ? <a href={`/${c.slug}`} tabIndex={-1} aria-hidden="true" data-reveal className="lp-frame">{picture}</a> : <div data-reveal className="lp-frame">{picture}</div>}
                <div className="lp-about space-y-3 md:space-y-4">
                  <h2 data-reveal style={{ '--d': '80ms' }} className="font-display text-[1.375rem] md:text-[2rem] font-semibold tracking-tight leading-[1.15] text-[#3D3D40] text-balance">{title}</h2>
                  {about && <p data-reveal style={{ '--d': '160ms' }} className="max-w-[52ch] text-[1.0625rem] leading-relaxed text-[#3D3D40]">{about}</p>}
                  <p data-reveal style={{ '--d': '220ms' }} className="max-w-[52ch] text-base text-[#3D3D40]">
                    {facts}
                    {!operator && <>{facts ? ' • ' : ''}{by[c.operator] ? <a href={`/${by[c.operator].page}`} className="font-semibold underline underline-offset-4 hover:text-black">{by[c.operator].name}</a> : 'Descubre Cataño'}</>}
                  </p>
                  <div data-reveal style={{ '--d': '300ms' }} className="pt-2 flex flex-wrap items-center gap-x-6 gap-y-3">
                    {onSale
                      ? <a href={`/${c.slug}`} aria-label={`${w.book}: ${title}`} className="lp-button">{w.book}</a>
                      : <Waitlist card={c} lang={lang} w={w} />}
                    {onSale && c.basePrice > 0 && <div className="text-xl font-semibold text-[#3D3D40]">${c.basePrice} <span className="text-base font-normal">/ {unit(c.priceUnit)}</span></div>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      <LandingClose name={name} action={action} target="#experiences" />
    </div>
  );
}
