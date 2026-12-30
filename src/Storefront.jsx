// The storefront: every operator's experiences (the marketplace, at "/") or one operator's (at "/<operator code>").
// A card opens the experience's own booking page; one that is not on sale yet takes an email for its waitlist.
import React, { useMemo, useState } from 'react';
import { joinWaitlist } from './api.js';

const WORDS = {
  en: {
    title: 'Things to do in Cataño', sub: 'Book tours, rentals and experiences from local operators.',
    all: 'All', tours: 'Tours', rentals: 'Rentals', exp: 'Experiences', book: 'Book', wait: 'Join waitlist', soon: 'Opening soon',
    email: 'Email', join: 'Join', joined: 'You are on the list.', failed: 'Something went wrong. Please try again.',
    unit: { person: 'guest', group: 'group', hour: 'hr', day: 'day' }
  },
  es: {
    title: 'Qué hacer en Cataño', sub: 'Reserva tours, alquileres y experiencias de operadores locales.',
    all: 'Todo', tours: 'Tours', rentals: 'Alquileres', exp: 'Experiencias', book: 'Reservar', wait: 'Unirme a la lista', soon: 'Próximamente',
    email: 'Correo electrónico', join: 'Unirme', joined: 'Ya estás en la lista.', failed: 'Algo salió mal. Inténtalo de nuevo.',
    unit: { person: 'persona', group: 'grupo', hour: 'hr', day: 'día' }
  }
};
const kindOf = (c) => (c.category === 'tours' ? 'tours' : c.type === 'rental' ? 'rentals' : 'exp');

function Waitlist({ card, lang, w }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [state, setState] = useState(''); // '' | 'busy' | 'done' | an error message
  if (state === 'done') return <span role="status" className="text-xs font-semibold text-[#5F7F16]">{w.joined}</span>;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="px-4 py-2 rounded-full border border-[#D9D9DB] bg-white text-xs font-semibold cursor-pointer hover:border-[#3D3D40]">{w.wait}</button>;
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
    <form onSubmit={send} className="w-full space-y-1.5">
      <div className="flex gap-2">
        <input type="email" required autoFocus aria-label={w.email} placeholder={w.email} value={email} onChange={(e) => setEmail(e.target.value)} className="min-w-0 flex-1 px-3 py-2 rounded-full border border-[#D9D9DB] focus:border-[#FEC008] focus:outline-none text-xs bg-white" />
        <button type="submit" disabled={state === 'busy'} className="px-4 py-2 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold cursor-pointer disabled:opacity-50">{w.join}</button>
      </div>
      {state && state !== 'busy' && <div role="alert" className="text-xs text-[#D9251C]">{state}</div>}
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
  const chip = (k, label) => (
    <button key={k} type="button" aria-pressed={active === k} onClick={() => setFilter(k)} className={`px-3.5 py-1.5 rounded-full text-xs font-semibold cursor-pointer border ${active === k ? 'bg-[#3D3D40] border-[#3D3D40] text-white' : 'bg-white border-[#D9D9DB] text-[#3D3D40] hover:border-[#3D3D40]'}`}>{label}</button>
  );

  return (
    <div className="space-y-5">
      {!operator && (
        <div className="space-y-1">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#3D3D40]">{w.title}</h1>
          <p className="text-sm text-[#636368]">{w.sub}</p>
        </div>
      )}
      {operator && <h1 className="sr-only">{operator.name}</h1>}
      {kinds.length > 1 && <div role="group" aria-label={w.all} className="flex flex-wrap gap-2">{chip('all', w.all)}{kinds.map((k) => chip(k, w[k]))}</div>}
      {shown.length === 0 && <p className="text-sm text-[#636368]">{w.soon}</p>}
      <ul className={`grid grid-cols-1 sm:grid-cols-2 ${shown.length > 2 ? 'lg:grid-cols-3' : ''} gap-4`}>
        {shown.map((c) => {
          const name = c.name[lang] || c.name.en;
          const onSale = c.status === 'bookable';
          return (
            <li key={c.slug} className="flex flex-col bg-white rounded-2xl border border-[#ECECEC] overflow-hidden">
              {c.heroImage ? <img src={c.heroImage} alt="" loading="lazy" onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} className="w-full aspect-[16/9] object-cover bg-[#ECECEC]" /> : <div className="w-full aspect-[16/9] bg-[#ECECEC]" />}
              <div className="flex flex-1 flex-col gap-1 p-4">
                {!operator && (by[c.operator]
                  ? <a href={`/${by[c.operator].page}`} className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#0F766E] hover:underline">{by[c.operator].name}</a>
                  : <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#0F766E]">Descubre Cataño</span>)}
                <h2 className="font-display text-base font-semibold text-[#3D3D40] leading-snug">{name}</h2>
                <div className="text-xs text-[#636368]">{onSale ? c.duration[lang] || c.duration.en : w.soon}</div>
                <div className="mt-auto pt-3 flex flex-wrap items-center justify-between gap-2">
                  {onSale && c.basePrice > 0 ? <div className="text-sm font-bold text-[#3D3D40]">${c.basePrice} <span className="text-xs font-medium text-[#636368]">/ {unit(c.priceUnit)}</span></div> : <span />}
                  {onSale
                    ? <a href={`/${c.slug}`} aria-label={`${w.book}: ${name}`} className="px-4 py-2 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold hover:bg-[#F5B800]">{w.book}</a>
                    : <Waitlist card={c} lang={lang} w={w} />}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
