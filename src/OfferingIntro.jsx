// One experience, as a visitor sees it at its own address (/<slug>). Also the booking-page preview in Offerings.
import React from 'react';
import { shipRuleLine } from '../shared/catalog.js';

const WORDS = {
  en: { where: 'Meeting point', map: 'Map', need: 'Requirements', age: (n) => `Minimum age ${n}`, weight: (n) => `Maximum weight ${n} lb`, by: 'Operated by' },
  es: { where: 'Punto de encuentro', map: 'Mapa', need: 'Requisitos', age: (n) => `Edad mínima ${n}`, weight: (n) => `Peso máximo ${n} lb`, by: 'Operado por' }
};

export default function OfferingIntro({ offering: o, lang = 'en' }) {
  const w = WORDS[lang] || WORDS.en;
  const pick = (en, es) => (lang === 'es' ? es || en : en) || '';
  const needs = [o.minAge > 0 && w.age(o.minAge), o.maxWeightLb > 0 && w.weight(o.maxWeightLb), pick(o.restrictionsEn, o.restrictionsEs)].filter(Boolean);
  const ship = shipRuleLine(o, lang);
  const photos = (o.gallery || []).filter(Boolean);
  const label = 'text-[10px] font-bold uppercase tracking-[0.14em] text-[#636368]';
  return (
    <div className="space-y-4">
      <div className="max-w-2xl space-y-2">
        <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F96015]">
          {[pick(o.badgeEn, o.badgeEs), pick(o.durationEn, o.durationEs)].filter(Boolean).join(' • ')}
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#3D3D40] leading-[1.12]">{pick(o.titleEn, o.titleEs)}</h1>
        <p className="text-sm text-[#636368] leading-relaxed whitespace-pre-line">{pick(o.descEn, o.descEs) || pick(o.highlightEn, o.highlightEs)}</p>
      </div>
      {o.heroImage && <img src={o.heroImage} alt={pick(o.titleEn, o.titleEs)} className="w-full aspect-[16/9] object-cover rounded-3xl bg-[#ECECEC]" />}
      {photos.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">
          {photos.map((url) => <img key={url} src={url} alt="" loading="lazy" className="h-24 w-36 shrink-0 object-cover rounded-2xl bg-[#ECECEC]" />)}
        </div>
      )}
      {(o.meetingPoint || needs.length > 0 || o.vendorName || ship) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm text-[#3D3D40]">
          {o.meetingPoint && (
            <div>
              <div className={label}>{w.where}</div>
              <div>
                {o.meetingPoint}
                {o.mapUrl && <> • <a href={o.mapUrl} target="_blank" rel="noopener noreferrer" className="font-semibold underline">{w.map}</a></>}
              </div>
            </div>
          )}
          {needs.length > 0 && (
            <div>
              <div className={label}>{w.need}</div>
              <div>{needs.join(' • ')}</div>
            </div>
          )}
          {o.vendorName && (
            <div>
              <div className={label}>{w.by}</div>
              <div>{o.vendorName}</div>
            </div>
          )}
          {ship && <div className="sm:col-span-2 font-semibold">{ship}</div>}
        </div>
      )}
    </div>
  );
}
