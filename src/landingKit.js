// What the landing parts share that is not a component: the pictures for a page, the reduced-motion check, the reveal on scroll.
import { useEffect, useRef } from 'react';

const IMG = 'https://descubrecatano.com/img/';
// Descubre's own pictures, the ones its homepage uses
const PICTURES = {
  malecon: { src: `${IMG}malecon-catano-2400.jpg`, phone: `${IMG}malecon-catano-m.jpg`, w: 2378, h: 1676, at: '50% 55%', en: 'Cataño waterfront promenade with palm trees, a pier and San Juan Bay under a blue sky', es: 'El malecón de Cataño con palmas, un muelle y la Bahía de San Juan bajo un cielo azul' },
  osj: { src: `${IMG}old-san-juan-2400.jpg`, w: 2378, h: 1576, at: '30% 40%', en: 'Yellow, green and blue colonial houses with iron balconies on a blue-cobblestone street in Old San Juan', es: 'Casas coloniales amarillas, verdes y azules con balcones de hierro en una calle de adoquines azules del Viejo San Juan' },
  scooters: { src: `${IMG}ai-scooters-1800.jpg`, phone: `${IMG}ai-scooters-m.jpg`, w: 1800, h: 1207, at: '50% 60%', en: 'Two yellow electric scooters parked by the bay, with El Morro across the water', es: 'Dos scooters eléctricos amarillos frente a la bahía, con El Morro al otro lado del agua' },
  morro: { src: `${IMG}ai-morro-1800.jpg`, w: 1800, h: 1200, at: '70% 40%', en: 'The stone walls, sentry box and lighthouse of Castillo San Felipe del Morro over the sea at golden hour', es: 'Las murallas de piedra, la garita y el faro del Castillo San Felipe del Morro sobre el mar en la hora dorada' },
  ferry: { src: `${IMG}ai-ferry-1800.jpg`, w: 1800, h: 1200, at: '60% 50%', en: 'A small passenger ferry crossing the bay with El Morro and Old San Juan behind it', es: 'Una lancha de pasajeros cruzando la bahía con El Morro y el Viejo San Juan al fondo' },
  sunset: { src: `${IMG}ai-sunset-1800.jpg`, w: 1800, h: 1200, at: '55% 50%', en: 'Sunset over San Juan Bay from a palm-lined promenade, with El Morro on the horizon', es: 'Atardecer sobre la Bahía de San Juan desde un paseo con palmas, con El Morro en el horizonte' }
};
const SETS = { catano: ['malecon', 'scooters', 'ferry', 'sunset'], sanjuan: ['osj', 'scooters', 'morro', 'ferry'] };
// The pictures for a page: the San Juan side for a page that sells there, Cataño for the rest
export const heroPictures = (places) => SETS[(places || []).some((p) => p === 'old-san-juan' || p === 'loiza') ? 'sanjuan' : 'catano'].map((k) => PICTURES[k]);

// The operator's own line under its name, in the visitor's language; the English one stands in for a missing Spanish one
export const taglineOf = (o, lang) => (lang === 'es' && o?.taglineEs) || o?.tagline || '';

export const calm = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Parts marked data-reveal arrive as they scroll into view. Without the observer, or with reduced motion, they are simply there.
export function useReveal(deps = []) {
  const ref = useRef(null);
  useEffect(() => {
    const parts = ref.current ? [...ref.current.querySelectorAll('[data-reveal]:not(.is-in)')] : [];
    if (!parts.length) return undefined;
    if (typeof IntersectionObserver === 'undefined' || calm()) {
      parts.forEach((p) => p.classList.add('is-in'));
      return undefined;
    }
    const seen = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      seen.unobserve(e.target);
    }), { rootMargin: '0px 0px -8% 0px' });
    parts.forEach((p) => seen.observe(p));
    return () => seen.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return ref;
}
