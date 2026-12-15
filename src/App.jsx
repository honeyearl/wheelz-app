import React, { useState, useMemo, useEffect, useRef } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import { supabaseBrowser, useOperatorSession, requestOperatorLink, fetchLiveBookings, signOutOperator } from './operatorAuth.js';

// Publishable key is safe in the browser. Set VITE_STRIPE_PUBLISHABLE_KEY in .env.local and Vercel.
const STRIPE_PK = import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY;
const stripePromise = STRIPE_PK ? loadStripe(STRIPE_PK) : null;

// ============================================================================
// INLINE SVG ICONS (Self-contained, zero icon package dependencies)
// ============================================================================
function IconCompass({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" />
    </svg>
  );
}

function IconChevronLeft({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  );
}

function IconChevronRight({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function IconCheck({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

function IconCheckCircle({ className = 'w-8 h-8' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </svg>
  );
}

function IconShip({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 21c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1 .6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1" />
      <path d="M19.38 20A11.6 11.6 0 0 0 21 14l-9-4-9 4c0 2.9.94 5.34 2.81 7.76" />
      <path d="M19 13V7a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v6" />
      <path d="M12 1V5" />
    </svg>
  );
}

function IconArrowRight({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="5" y1="12" x2="19" y2="12" />
      <polyline points="12 5 19 12 12 19" />
    </svg>
  );
}

function IconShield({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <polyline points="9 12 11 14 15 10" />
    </svg>
  );
}

function IconQrCode({ className = 'w-8 h-8' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
      <rect x="14" y="14" width="3" height="3" />
      <line x1="21" y1="14" x2="21" y2="14.01" />
      <line x1="21" y1="21" x2="21" y2="21.01" />
      <line x1="17" y1="21" x2="21" y2="21" />
    </svg>
  );
}

function IconLock({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  );
}

function IconCopy({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function IconTrash({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

function IconCamera({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

function IconX({ className = 'w-4 h-4' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

// ============================================================================
// STORAGE KEYS & TRANSLATIONS (EN / ES)
// ============================================================================
const STORAGE_KEYS = {
  config: 'wheelz_config_v1',
  bookings: 'wheelz_bookings_v1',
  lang: 'wheelz_lang_v1'
};

const I18N = {
  en: {
    locationSub: 'Cataño • Old San Juan',
    heroEyebrow: 'San Juan Bay Coastal Rides',
    heroTitle: 'Ride the bayfront & cobblestone streets.',
    heroSubtitle:
      'Guided electric scooter tours departing daily at 10:00 AM, 12:00 PM, 2:00 PM & 4:00 PM—or ride at your own pace with an hourly or multi-day scooter rental.',
    step1Title: 'Choose Your Experience',
    step2Date: 'Select Date',
    step3Time: 'Daily Departure',
    step4Guests: 'Guests',
    perGuest: '/ guest',
    spotsLeft: 'spots left',
    soldOut: 'Sold out',
    ferryIncluded: 'Ferry Included',
    ferryBanner:
      'Round-trip San Juan Bay ferry ticket included. Choose your date and departure time independently for Leg 1 (Cataño Scooter Tour) and Leg 2 (Old San Juan Scooter Tour).',
    leg1Title: 'Leg 1 • Cataño Scooter Tour',
    leg2Title: 'Leg 2 • Old San Juan Scooter Tour',
    sameSlotWarning:
      'Leg 1 and Leg 2 are set to the exact same date & time. Choose a different departure slot for your second leg.',
    pickupTitle: 'Pickup Date & Time',
    dropoffTitle: 'Drop-off Date & Time',
    quickFill: 'Quick duration:',
    checkoutCta: 'Reserve & Checkout',
    backToSchedule: 'Back to schedule',
    expressBadge: 'Stripe Checkout',
    fullName: 'Full Name',
    emailLabel: 'Email (Boarding Pass & Receipt)',
    phoneLabel: 'Mobile (SMS / WhatsApp / RCS Alert)',
    wheelzPassTitle: 'Save details & create Wheelz Express Pass',
    wheelzPassDesc:
      'Zero password friction—sign in anytime via 1-tap magic link to view passes or reschedule rides.',
    paymentMethod: 'Payment Method',
    payButton: 'Complete Reservation',
    trustNote: 'Free rescheduling up to 24h prior • Guided electric scooter & safety briefing included',
    confirmedBadge: 'Boarding Pass Issued',
    confirmedTitle: 'You’re locked in,',
    passSentTo: 'Boarding pass dispatch status for',
    bookAnother: 'Book Another Experience',
    operatorPortal: 'Operator Portal',
    exitOperator: 'Return to Customer Storefront',
    baseSubtotal: 'Experience Subtotal',
    refundableTag: 'Refundable',
    nonRefundableTag: 'Non-Refundable',
    totalLabel: 'Grand Total',
    completeWaiverCta: 'Complete ID & Safety Waiver',
    waiverDoneBadge: 'ID & Waiver Completed'
  },
  es: {
    locationSub: 'Cataño • Viejo San Juan',
    heroEyebrow: 'Rutas Costeras en la Bahía de San Juan',
    heroTitle: 'Recorre el malecón y las calles adoquinadas.',
    heroSubtitle:
      'Tours guiados en scooter eléctrico con salidas diarias a las 10:00 AM, 12:00 PM, 2:00 PM y 4:00 PM—o alquila un scooter por hora o varios días.',
    step1Title: 'Elige Tu Experiencia',
    step2Date: 'Selecciona Fecha',
    step3Time: 'Salida Diaria',
    step4Guests: 'Participantes',
    perGuest: '/ persona',
    spotsLeft: 'cupos',
    soldOut: 'Agotado',
    ferryIncluded: 'Ferry Incluido',
    ferryBanner:
      'Incluye boleto de ida y vuelta en el ferry de la Bahía de San Juan. Selecciona fecha y hora para el Tramo 1 (Tour en Scooter Cataño) y el Tramo 2 (Tour en Scooter Viejo San Juan).',
    leg1Title: 'Tramo 1 • Tour en Scooter Cataño',
    leg2Title: 'Tramo 2 • Tour en Scooter Viejo San Juan',
    sameSlotWarning:
      'El Tramo 1 y el Tramo 2 tienen la misma fecha y hora. Elige otro horario para el segundo tramo.',
    pickupTitle: 'Fecha y Hora de Recogido',
    dropoffTitle: 'Fecha y Hora de Entrega',
    quickFill: 'Duración rápida:',
    checkoutCta: 'Reservar y Pagar',
    backToSchedule: 'Volver al calendario',
    expressBadge: 'Pago con Stripe',
    fullName: 'Nombre Completo',
    emailLabel: 'Correo Electrónico (Pase de Abordar)',
    phoneLabel: 'Teléfono Móvil (Alertas)',
    wheelzPassTitle: 'Guardar datos y crear Wheelz Express Pass',
    wheelzPassDesc:
      'Sin contraseñas—accede con un enlace mágico para consultar tu pase o reprogramar tu salida.',
    paymentMethod: 'Método de Pago',
    payButton: 'Confirmar y Pagar',
    trustNote: 'Reprogramación gratis hasta 24h antes • Scooter eléctrico guiado y orientación de seguridad incluidos',
    confirmedBadge: 'Pase de Abordar Emitido',
    confirmedTitle: '¡Todo listo,',
    passSentTo: 'Estado de envío del pase para',
    bookAnother: 'Reservar Otra Experiencia',
    operatorPortal: 'Portal de Operador',
    exitOperator: 'Volver a Vista de Cliente',
    baseSubtotal: 'Subtotal de Experiencia',
    refundableTag: 'Reembolsable',
    nonRefundableTag: 'No Reembolsable',
    totalLabel: 'Total a Pagar',
    completeWaiverCta: 'Completar ID y Relevo de Seguridad',
    waiverDoneBadge: 'ID y Relevo Completados'
  }
};

const WAIVER_VERSION = 'pr-scooter-waiver-v1.0';

const WAIVER_COPY = {
  en: {
    title: 'ID Verification & Safety Waiver',
    subtitle: 'Complete rider identification and digital signature before departure.',
    termsHeading: 'Wheelz Electric Scooter Safety & Liability Terms',
    termsBody: [
      'Operating an electric scooter along waterfront paths and streets in Cataño and Old San Juan carries inherent movement and traffic risks.',
      'I will attend the safety briefing, obey traffic laws and pedestrian right-of-way, ride sober, and report any mechanical issue or incident immediately.',
      'Non-refundable fees (such as a Damage Waiver) are retained upon booking, while refundable security deposits are eligible for release after post-ride inspection.'
    ],
    ruleCheckbox: 'I have read and agree to the Wheelz Safety Waiver & Scooter Operating Terms.',
    legalNameLabel: 'Typed Full Legal Name (Matches ID)',
    signatureLabel: 'Digital Signature (Draw with finger or mouse)',
    clearSig: 'Clear Signature',
    idLabel: 'Government ID / Driver License / Passport Photo',
    uploadCameraBtn: 'Capture / Upload ID Photo',
    sandboxIdBtn: 'Use Sample Sandbox ID',
    submitBtn: 'Submit Signed Waiver & ID',
    auditTitle: 'Immutable Waiver & ID Audit Log'
  },
  es: {
    title: 'Verificación de Identificación y Relevo de Seguridad',
    subtitle: 'Completa tu identificación y firma digital antes de la salida.',
    termsHeading: 'Términos de Seguridad y Responsabilidad • Wheelz',
    termsBody: [
      'Conducir un scooter eléctrico por paseos costeros y calles en Cataño y Viejo San Juan conlleva riesgos inherentes de tránsito y desplazamiento.',
      'Participaré en la orientación de seguridad, cumpliré las leyes de tránsito y el paso peatonal, no conduciré bajo efectos de alcohol o sustancias, y reportaré cualquier incidencia de inmediato.',
      'Los cargos no reembolsables (como una exención por daños) no se devuelven, mientras que los depósitos reembolsables se liberan tras la inspección al finalizar.'
    ],
    ruleCheckbox: 'He leído y acepto el Relevo de Seguridad y las reglas de operación de Wheelz.',
    legalNameLabel: 'Nombre Legal Completo (Igual al ID)',
    signatureLabel: 'Firma Digital (Firma con el dedo o ratón)',
    clearSig: 'Borrar Firma',
    idLabel: 'Foto de Identificación Oficial / Licencia / Pasaporte',
    uploadCameraBtn: 'Tomar / Subir Foto de ID',
    sandboxIdBtn: 'Usar ID de Prueba',
    submitBtn: 'Enviar Relevo Firmado e ID',
    auditTitle: 'Registro de Auditoría de Relevo e ID'
  }
};

function createSandboxIdPreview(holderName = 'Verified Rider') {
  const safeName = (holderName || 'RIDER').slice(0, 26).replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="260" viewBox="0 0 440 260">
    <rect width="440" height="260" rx="18" fill="#0F3D3E"/>
    <rect x="16" y="16" width="408" height="228" rx="12" fill="#FAF8F5"/>
    <rect x="16" y="16" width="408" height="46" rx="12" fill="#0F3D3E"/>
    <text x="32" y="45" fill="#FAF8F5" font-family="sans-serif" font-size="14" font-weight="bold">SANDBOX DRIVER LICENSE / ID • PR</text>
    <rect x="32" y="82" width="96" height="118" rx="10" fill="#D7E6E5"/>
    <circle cx="80" cy="126" r="24" fill="#0F3D3E"/>
    <path d="M44 184c6-20 22-30 36-30s30 10 36 30" fill="#0F3D3E"/>
    <text x="148" y="106" fill="#6E675F" font-family="sans-serif" font-size="11" font-weight="bold">CARDHOLDER NAME</text>
    <text x="148" y="128" fill="#142324" font-family="sans-serif" font-size="18" font-weight="bold">${safeName}</text>
    <text x="148" y="162" fill="#6E675F" font-family="sans-serif" font-size="11" font-weight="bold">DOCUMENT STATUS</text>
    <text x="148" y="182" fill="#2A7B6F" font-family="sans-serif" font-size="14" font-weight="bold">SANDBOX VERIFIED PREVIEW</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

// ============================================================================
// CONFIGURATION, FEES & PRICING HELPERS
// ============================================================================
function createFee(id, name, amount, refundable = false, active = true) {
  return { id, name, amount, refundable, active };
}

const DEFAULT_WHEELZ_CONFIG = {
  brandName: 'Wheelz',
  currency: '$',
  tax1: {
    enabled: true,
    name: 'Puerto Rico State IVU',
    description: 'Commonwealth sales & use tax applied strictly to base experience subtotal.',
    ratePercent: 10.5
  },
  tax2: {
    enabled: true,
    name: 'Municipal IVU',
    description: 'Local municipal sales tax applied strictly to base experience subtotal.',
    ratePercent: 1.0
  },
  dailyLaunchTimes: ['10:00 AM', '12:00 PM', '2:00 PM', '4:00 PM'],
  rentalHours: [
    '09:00 AM', '10:00 AM', '11:00 AM', '12:00 PM',
    '01:00 PM', '02:00 PM', '03:00 PM', '04:00 PM',
    '05:00 PM', '06:00 PM'
  ],
  offerings: [
    {
      id: 'tour-catano',
      type: 'fixed_slot_activity',
      titleEn: 'Cataño Waterfront Guided Scooter Tour',
      titleEs: 'Tour Guiado en Scooter • Malecón de Cataño',
      durationEn: '90 mins',
      durationEs: '90 mins',
      pricePerGuest: 89,
      maxCapacityPerSlot: 8,
      meetingPoint: 'Cataño Waterfront • Pier 2 Kiosk',
      highlightEn: 'Guided electric scooter ride & safety briefing along the bayfront boardwalk and murals.',
      highlightEs: 'Recorrido guiado en scooter eléctrico y orientación de seguridad por el malecón y murales.',
      badgeEn: 'Guided Scooter',
      badgeEs: 'Scooter Guiado',
      visualGradient: 'linear-gradient(135deg, #0F3D3E 0%, #1C5D5E 55%, #2D7A78 100%)',
      tagPattern: 'CATAÑO SCOOTER RIDE',
      fees: [
        createFee('fee-cat-1', 'Security Deposit', 50, true, false),
        createFee('fee-cat-2', 'Damage Waiver', 15, false, false)
      ]
    },
    {
      id: 'tour-osj',
      type: 'fixed_slot_activity',
      titleEn: 'Old San Juan Historic Guided Scooter Tour',
      titleEs: 'Tour Guiado en Scooter • Viejo San Juan',
      durationEn: '90 mins',
      durationEs: '90 mins',
      pricePerGuest: 89,
      maxCapacityPerSlot: 8,
      meetingPoint: 'Old San Juan Pier 1 Plaza',
      highlightEn: 'Guided electric scooter ride & safety briefing past historic fortress walls and pastel plazas.',
      highlightEs: 'Recorrido guiado en scooter eléctrico y orientación de seguridad por las murallas y plazas históricas.',
      badgeEn: 'Guided Scooter',
      badgeEs: 'Scooter Guiado',
      visualGradient: 'linear-gradient(135deg, #9B3B21 0%, #D95D39 60%, #E68A5C 100%)',
      tagPattern: 'OSJ SCOOTER RIDE',
      fees: [
        createFee('fee-osj-1', 'Security Deposit', 50, true, false),
        createFee('fee-osj-2', 'Damage Waiver', 15, false, false)
      ]
    },
    {
      id: 'tour-joint',
      type: 'multi_leg_bundle',
      titleEn: 'Cataño + Old San Juan Joint Guided Scooter Tour',
      titleEs: 'Tour Combinado en Scooter Cataño + Viejo San Juan',
      durationEn: '3.5 hours',
      durationEs: '3.5 horas',
      pricePerGuest: 133.5,
      maxCapacityPerSlot: 8,
      meetingPoint: 'Cataño Ferry Terminal / Old San Juan Pier 1',
      highlightEn: 'Includes ferry ride plus two guided electric scooter rides (Cataño waterfront + Old San Juan) with independent scheduling.',
      highlightEs: 'Incluye viaje en ferry más dos recorridos guiados en scooter eléctrico (malecón de Cataño + Viejo San Juan) con horario independiente.',
      badgeEn: 'Ferry + 2 Guided Rides',
      badgeEs: 'Ferry + 2 Tours Guiados',
      visualGradient: 'linear-gradient(135deg, #0F3D3E 0%, #1E4E5F 48%, #D95D39 100%)',
      tagPattern: 'CROSS-BAY SCOOTERS',
      fees: [
        createFee('fee-jnt-1', 'Security Deposit', 75, true, false),
        createFee('fee-jnt-2', 'Damage Waiver', 20, false, false)
      ]
    },
    {
      id: 'rental-scooter',
      type: 'duration_rental',
      titleEn: 'Stand-Alone Scooter Rental',
      titleEs: 'Alquiler Independiente de Scooter',
      durationEn: 'Hourly or Multi-Day',
      durationEs: 'Por Hora o Multi-Día',
      hourlyRate: 25,
      firstDayRate: 125,
      additionalDayRate: 75,
      maxFleetCount: 12,
      meetingPoint: 'Wheelz Cataño Hub (Waterfront)',
      highlightEn: '$25/hr under 24h • $125 for 24h (1 day) • +$75 each additional day.',
      highlightEs: '$25/hr (<24h) • $125 por 24h (1 día) • +$75 cada día adicional.',
      badgeEn: 'Flexible Duration',
      badgeEs: 'Duración Flexible',
      visualGradient: 'linear-gradient(135deg, #2C3639 0%, #3F4E4F 55%, #A27B5C 100%)',
      tagPattern: 'FREEDOM RIDE',
      fees: [
        createFee('fee-rnt-1', 'Security Deposit', 100, true, true),
        createFee('fee-rnt-2', 'Damage Waiver', 19, false, true)
      ]
    }
  ]
};

const TEMPLATE_PRESETS = [
  {
    type: 'fixed_slot_activity',
    label: 'Fixed-Slot Activity',
    examples: 'Guided Jet Ski Tour, Kayak, Scooter Tour',
    defaultDuration: '90 mins',
    badgeEn: 'Guided Experience',
    badgeEs: 'Experiencia Guiada',
    visualGradient: 'linear-gradient(135deg, #0F3D3E 0%, #1C5D5E 55%, #2D7A78 100%)',
    tagPattern: 'GUIDED SLOT'
  },
  {
    type: 'multi_leg_bundle',
    label: 'Multi-Leg Bundle',
    examples: 'Scooter Tour + Museum Entry, Ferry Combo',
    defaultDuration: '3.5 hours',
    badgeEn: 'Combo Bundle',
    badgeEs: 'Paquete Combinado',
    visualGradient: 'linear-gradient(135deg, #0F3D3E 0%, #1E4E5F 48%, #D95D39 100%)',
    tagPattern: 'MULTI-LEG BUNDLE'
  },
  {
    type: 'duration_rental',
    label: 'Duration Rental',
    examples: 'Scooters, E-Bikes, Jet Ski Rentals',
    defaultDuration: 'Hourly or Multi-Day',
    badgeEn: 'Self-Guided Rental',
    badgeEs: 'Alquiler Libre',
    visualGradient: 'linear-gradient(135deg, #2C3639 0%, #3F4E4F 55%, #A27B5C 100%)',
    tagPattern: 'TIMED RENTAL'
  },
  {
    type: 'open_day_pass',
    label: 'Open Day Pass',
    examples: 'Museum Visits, Cultural Centers, Audio Tours',
    defaultDuration: 'Flexible Day Entry',
    badgeEn: 'Anytime Day Pass',
    badgeEs: 'Pase Diario',
    visualGradient: 'linear-gradient(135deg, #6B4423 0%, #8C4A27 50%, #C67D3B 100%)',
    tagPattern: 'DAY PASS'
  }
];

function formatDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDisplayDate(dateStr, lang = 'en') {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(lang === 'es' ? 'es-PR' : 'en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric'
  });
}

function addDaysToKey(dateStr, daysToAdd) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + Number(daysToAdd || 0));
  return formatDateKey(dt);
}

function parseTimeToMinutes(timeStr) {
  if (!timeStr) return 0;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return 0;
  let hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  const period = match[3].toUpperCase();
  if (period === 'PM' && hours !== 12) hours += 12;
  if (period === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function buildDateTime(dateStr, timeStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const totalMins = parseTimeToMinutes(timeStr);
  return new Date(y, m - 1, d, Math.floor(totalMins / 60), totalMins % 60, 0, 0);
}

function calculateScooterRentalQuote(offering, pickupDate, pickupTime, dropoffDate, dropoffTime, units) {
  const start = buildDateTime(pickupDate, pickupTime);
  const end = buildDateTime(dropoffDate, dropoffTime);
  const diffMs = end.getTime() - start.getTime();
  const totalHours = Math.round((diffMs / (1000 * 60 * 60)) * 10) / 10;

  if (Number.isNaN(diffMs) || diffMs <= 0) {
    return {
      isValid: false,
      totalHours: 0,
      unitPrice: 0,
      totalPrice: 0,
      tierLabel: 'Invalid Drop-off Time',
      breakdown: 'Drop-off date and time must be after pickup date and time.'
    };
  }

  const hourlyRate = Number(offering.hourlyRate ?? 25);
  const firstDayRate = Number(offering.firstDayRate ?? 125);
  const additionalDayRate = Number(offering.additionalDayRate ?? 75);
  const qty = Math.max(1, Number(units || 1));

  let unitPrice = 0;
  let tierLabel = '';
  let breakdown = '';

  if (totalHours < 24) {
    const billableHours = Math.max(1, Math.ceil(totalHours));
    unitPrice = billableHours * hourlyRate;
    tierLabel = 'Hourly Rate (< 24 Hours)';
    breakdown = `${billableHours}h × $${hourlyRate}/hr × ${qty}`;
  } else {
    const extraMs = diffMs - 24 * 60 * 60 * 1000;
    const extraDays = extraMs > 0 ? Math.ceil(extraMs / (24 * 60 * 60 * 1000)) : 0;
    unitPrice = firstDayRate + extraDays * additionalDayRate;
    tierLabel = extraDays > 0 ? 'Multi-Day Rate' : '24-Hour Day Rate';
    breakdown =
      extraDays > 0
        ? `($${firstDayRate} Day 1 + ${extraDays} × $${additionalDayRate}) × ${qty}`
        : `$${firstDayRate} (24h) × ${qty}`;
  }

  return {
    isValid: true,
    totalHours,
    unitPrice,
    totalPrice: unitPrice * qty,
    tierLabel,
    breakdown
  };
}

// ============================================================================
// PAYMENT SESSION HELPER (POST /api/bookings → Stripe clientSecret)
// The server re-prices the booking; the browser only sends the selection.
// ============================================================================
async function createPaymentSession(selection) {
  let res;
  try {
    res = await fetch('/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(selection)
    });
  } catch {
    throw new Error('Could not reach the booking server. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || 'Could not start checkout. Please try again.');
  return data;
}

// ============================================================================
// STRIPE PAYMENT STEP (card, Apple Pay, Google Pay via Stripe Payment Element)
// Card numbers go straight to Stripe — they never touch Wheelz servers.
// ============================================================================
function StripePaymentStep({ session, guestName, guestEmail, accentColor, payLabel, onPaid }) {
  const stripe = useStripe();
  const elements = useElements();
  const [error, setError] = useState('');
  const [paying, setPaying] = useState(false);

  const handlePay = async () => {
    if (!stripe || !elements) return;
    setError('');
    setPaying(true);
    const { error: stripeError, paymentIntent } = await stripe.confirmPayment({
      elements,
      redirect: 'if_required',
      confirmParams: {
        return_url: `${window.location.origin}${window.location.pathname}?booking=${encodeURIComponent(session.bookingId)}`,
        receipt_email: guestEmail,
        payment_method_data: { billing_details: { name: guestName, email: guestEmail } }
      }
    });
    setPaying(false);

    if (stripeError) {
      setError(stripeError.message || 'Payment failed. Please try another card.');
      return;
    }
    if (paymentIntent && (paymentIntent.status === 'succeeded' || paymentIntent.status === 'processing')) {
      onPaid(paymentIntent);
    } else {
      setError('Payment was not completed. Please try again.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="p-4 rounded-2xl bg-[#FAF8F5] border-2 border-[#0F3D3E]/40">
        <PaymentElement options={{ layout: 'tabs' }} />
      </div>
      {error && (
        <div className="p-3 rounded-xl bg-[#FDF2EE] border-2 border-[#D95D39] text-xs font-bold text-[#9B3B21]">{error}</div>
      )}
      <button
        type="button"
        onClick={handlePay}
        disabled={!stripe || paying}
        className="w-full py-3.5 rounded-full text-white font-bold text-sm shadow-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
        style={{ backgroundColor: accentColor }}
      >
        {paying ? 'Processing payment…' : payLabel}
      </button>
    </div>
  );
}

// ============================================================================
// IN-HOUSE ID CAPTURE & DIGITAL WAIVER MODAL
// ============================================================================
function WaiverIdModal({ booking, lang = 'en', onClose, onSaveWaiver }) {
  const w = WAIVER_COPY[lang] || WAIVER_COPY.en;
  const existing = booking.waiverRecord || null;

  const [legalName, setLegalName] = useState(existing?.typedName || booking.guestName || '');
  const [agreedToTerms, setAgreedToTerms] = useState(Boolean(existing));
  const [idImageUrl, setIdImageUrl] = useState(existing?.idPhotoUrl || '');
  const [idSourceLabel, setIdSourceLabel] = useState(existing?.idSourceLabel || '');
  const [hasSignature, setHasSignature] = useState(Boolean(existing?.signatureDataUrl));
  const [errorMsg, setErrorMsg] = useState('');

  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0F3D3E';

    if (existing?.signatureDataUrl) {
      const img = new Image();
      img.onload = () => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      img.src = existing.signatureDataUrl;
    }
  }, [booking.id, existing?.signatureDataUrl]);

  const getCanvasPoint = (e) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches && e.touches[0] ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) * canvas.width) / rect.width,
      y: ((clientY - rect.top) * canvas.height) / rect.height
    };
  };

  const startDraw = (e) => {
    if (e.cancelable) e.preventDefault();
    drawingRef.current = true;
    lastPointRef.current = getCanvasPoint(e);
  };

  const moveDraw = (e) => {
    if (!drawingRef.current) return;
    if (e.cancelable) e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const pt = getCanvasPoint(e);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
    setHasSignature(true);
  };

  const endDraw = () => {
    drawingRef.current = false;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  };

  const handleIdFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setIdImageUrl(String(reader.result || ''));
      setIdSourceLabel(file.name || 'Uploaded ID Photo');
      setErrorMsg('');
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!legalName.trim()) {
      setErrorMsg('Please enter your full legal name.');
      return;
    }
    if (!agreedToTerms) {
      setErrorMsg('Please check the box acknowledging the safety waiver terms.');
      return;
    }
    if (!hasSignature) {
      setErrorMsg('Please sign inside the signature pad.');
      return;
    }
    if (!idImageUrl) {
      setErrorMsg('Please upload an ID photo or use the sample sandbox ID.');
      return;
    }

    const signatureDataUrl = canvasRef.current ? canvasRef.current.toDataURL('image/png') : '';
    onSaveWaiver(booking.id, {
      waiverVersion: WAIVER_VERSION,
      language: lang,
      typedName: legalName.trim(),
      signatureDataUrl,
      idPhotoUrl: idImageUrl,
      idSourceLabel: idSourceLabel || 'ID Photo Attached',
      signedAtIso: new Date().toISOString(),
      clientEnvironment: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 90) : 'web',
      dockVerified: Boolean(existing?.dockVerified)
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white border-2 border-[#0F3D3E] rounded-3xl max-w-2xl w-full my-6 overflow-hidden shadow-2xl">
        <div className="px-5 py-4 bg-[#FAF8F5] border-b border-[#E7E2D8] flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#D95D39]">
              Booking {booking.id} • {WAIVER_VERSION}
            </div>
            <h3 className="font-display text-xl font-bold text-[#0F3D3E]">{w.title}</h3>
            <p className="text-xs text-[#5C564E]">{w.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white border border-[#D8D1C5] text-[#142324] flex items-center justify-center hover:bg-[#EFECE6] cursor-pointer shrink-0"
            aria-label="Close modal"
          >
            <IconX />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-5 max-h-[82vh] overflow-y-auto">
          <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E7E2D8] space-y-2 text-xs text-[#142324]">
            <div className="font-bold text-[#0F3D3E] uppercase tracking-wider text-[11px]">{w.termsHeading}</div>
            <ul className="space-y-1.5 list-disc pl-4 text-[#5C564E] leading-relaxed">
              {w.termsBody.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          </div>

          <label
            className={`flex items-start gap-2.5 p-3 rounded-xl border-2 cursor-pointer text-xs font-semibold text-[#142324] transition-colors ${
              agreedToTerms ? 'border-[#0F3D3E] bg-[#F2F7F6]' : 'border-[#E7E2D8] bg-white'
            }`}
          >
            <input
              type="checkbox"
              checked={agreedToTerms}
              onChange={(e) => {
                setAgreedToTerms(e.target.checked);
                setErrorMsg('');
              }}
              className="mt-0.5 w-4 h-4 accent-[#0F3D3E]"
            />
            <span>{w.ruleCheckbox}</span>
          </label>

          <div>
            <label className="block text-xs font-bold text-[#142324] mb-1">{w.legalNameLabel} *</label>
            <input
              type="text"
              value={legalName}
              onChange={(e) => setLegalName(e.target.value)}
              placeholder="Full legal name"
              className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#D8D1C5] focus:border-[#0F3D3E] focus:outline-none text-sm font-semibold"
            />
          </div>

          <div className="p-4 rounded-2xl bg-[#FAF8F5] border border-[#E7E2D8] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-bold text-[#142324]">{w.idLabel} *</label>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0F3D3E] text-white text-xs font-bold cursor-pointer hover:opacity-95">
                  <IconCamera />
                  <span>{w.uploadCameraBtn}</span>
                  <input type="file" accept="image/*" capture="environment" onChange={handleIdFileChange} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setIdImageUrl(createSandboxIdPreview(legalName || booking.guestName));
                    setIdSourceLabel('Sandbox Sample ID (PR-TEST-001)');
                    setErrorMsg('');
                  }}
                  className="px-3 py-1.5 rounded-full bg-white border border-[#D8D1C5] text-[11px] font-bold text-[#0F3D3E] hover:border-[#0F3D3E] cursor-pointer"
                >
                  {w.sandboxIdBtn}
                </button>
              </div>
            </div>

            {idImageUrl ? (
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-3 rounded-xl border-2 border-[#2A7B6F]">
                <img src={idImageUrl} alt="Uploaded ID preview" className="w-full sm:w-44 h-28 object-cover rounded-lg border border-[#E7E2D8]" />
                <div className="text-xs space-y-1">
                  <div className="font-bold text-[#2A7B6F]">ID Image Attached</div>
                  <div className="text-[#5C564E] font-mono text-[11px] break-all">{idSourceLabel}</div>
                </div>
              </div>
            ) : (
              <div className="text-[11px] text-[#6E675F] bg-white/80 border border-dashed border-[#D8D1C5] rounded-xl p-3 text-center">
                Tap <strong>{w.uploadCameraBtn}</strong> to attach an ID photo, or <strong>{w.sandboxIdBtn}</strong> to preview.
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold text-[#142324]">{w.signatureLabel} *</label>
              <button type="button" onClick={clearSignature} className="text-xs font-bold text-[#9B3B21] hover:underline cursor-pointer">
                {w.clearSig}
              </button>
            </div>
            <div className={`rounded-2xl border-2 bg-white overflow-hidden ${hasSignature ? 'border-[#0F3D3E]' : 'border-[#D8D1C5]'}`}>
              <canvas
                ref={canvasRef}
                width={540}
                height={145}
                onMouseDown={startDraw}
                onMouseMove={moveDraw}
                onMouseUp={endDraw}
                onMouseLeave={endDraw}
                onTouchStart={startDraw}
                onTouchMove={moveDraw}
                onTouchEnd={endDraw}
                style={{ touchAction: 'none' }}
                className="w-full h-36 block cursor-crosshair"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-[#F2F7F6] border border-[#C8DEDB] text-[11px] text-[#0F3D3E] space-y-0.5 font-mono">
            <div className="font-sans font-bold uppercase tracking-wider text-[10px]">{w.auditTitle}</div>
            <div>Version: {WAIVER_VERSION} • Lang: {lang.toUpperCase()} • Booking: {booking.id}</div>
            <div>Timestamp (UTC): {existing?.signedAtIso || 'Stamped upon submission'}</div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#FDF2EE] border border-[#F3C8B8] text-xs font-bold text-[#9B3B21]">{errorMsg}</div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-full border border-[#D8D1C5] text-xs font-bold text-[#5C564E] hover:bg-[#FAF8F5] cursor-pointer"
            >
              Cancel
            </button>
            <button type="submit" className="px-6 py-2.5 rounded-full bg-[#0F3D3E] text-white text-xs font-bold hover:opacity-95 cursor-pointer">
              {w.submitBtn}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// CALENDAR & QUANTITY COUNTER
// ============================================================================
function BoutiqueDateCalendar({ selectedDate, onSelectDate, today, accentColor = '#0F3D3E', lang = 'en', getDaySpotCount }) {
  const [viewMonth, setViewMonth] = useState(() => {
    const [y, m] = (selectedDate || formatDateKey(today)).split('-').map(Number);
    return new Date(y, m - 1, 1);
  });

  useEffect(() => {
    if (!selectedDate) return;
    const [y, m] = selectedDate.split('-').map(Number);
    setViewMonth(new Date(y, m - 1, 1));
  }, [selectedDate]);

  const calendarDays = useMemo(() => {
    const year = viewMonth.getFullYear();
    const month = viewMonth.getMonth();
    const firstDayIndex = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDayIndex; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day++) cells.push(new Date(year, month, day));
    return cells;
  }, [viewMonth]);

  const dayHeaders = lang === 'es' ? ['Do', 'Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá'] : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

  return (
    <div className="bg-[#FAF8F5] p-4 rounded-2xl border-2 border-[#E7E2D8]">
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}
          className="w-8 h-8 rounded-full hover:bg-[#EFECE6] text-[#0F3D3E] flex items-center justify-center cursor-pointer"
          aria-label="Previous month"
        >
          <IconChevronLeft />
        </button>
        <span className="text-xs font-bold tracking-wide uppercase text-[#0F3D3E]">
          {viewMonth.toLocaleDateString(lang === 'es' ? 'es-PR' : 'en-US', { month: 'long', year: 'numeric' })}
        </span>
        <button
          type="button"
          onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}
          className="w-8 h-8 rounded-full hover:bg-[#EFECE6] text-[#0F3D3E] flex items-center justify-center cursor-pointer"
          aria-label="Next month"
        >
          <IconChevronRight />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase tracking-wider text-[#7A7469] mb-1.5">
        {dayHeaders.map((d) => <div key={d}>{d}</div>)}
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {calendarDays.map((dateObj, idx) => {
          if (!dateObj) return <div key={`empty-${idx}`} />;
          const key = formatDateKey(dateObj);
          const isPast = dateObj < today;
          const isSelected = key === selectedDate;
          const spots = getDaySpotCount ? getDaySpotCount(key) : 10;
          const disabled = isPast || spots === 0;

          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              onClick={() => onSelectDate(key)}
              className={`h-10 rounded-xl text-xs font-semibold tabular-nums flex flex-col items-center justify-center transition-all ${
                disabled
                  ? 'text-[#C8C2B6] cursor-not-allowed'
                  : isSelected
                  ? 'text-white font-bold shadow-sm cursor-pointer ring-2 ring-offset-1'
                  : 'bg-white text-[#1C2526] hover:border-[#0F3D3E] border border-[#E7E2D8] cursor-pointer'
              }`}
              style={
                isSelected && !disabled
                  ? { backgroundColor: accentColor, borderColor: accentColor, '--tw-ring-color': accentColor }
                  : undefined
              }
            >
              <span>{dateObj.getDate()}</span>
              {!disabled && getDaySpotCount && (
                <span className={`w-1.5 h-1.5 rounded-full mt-0.5 ${isSelected ? 'bg-[#FAF8F5]' : spots <= 8 ? 'bg-[#D95D39]' : 'bg-[#2A7B6F]'}`} />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BoutiqueQuantityCounter({ label, sublabel, value, max, onChange, accentColor = '#0F3D3E' }) {
  return (
    <div
      className="bg-[#FAF8F5] p-4 rounded-2xl border-2 flex items-center justify-between"
      style={{ borderColor: `${accentColor}40` }}
    >
      <div>
        <div className="text-xs font-bold uppercase tracking-[0.12em] text-[#6E675F]">{label}</div>
        <div className="text-xs text-[#5C564E] tabular-nums mt-0.5">{sublabel}</div>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onChange(Math.max(1, value - 1))}
          className="w-9 h-9 rounded-full bg-white border-2 border-[#D8D1C5] font-bold text-[#142324] hover:border-[#0F3D3E] cursor-pointer"
        >
          −
        </button>
        <span className="font-display font-bold text-lg w-6 text-center tabular-nums text-[#142324]">{value}</span>
        <button
          type="button"
          onClick={() => onChange(Math.min(Math.max(1, max), value + 1))}
          className="w-9 h-9 rounded-full bg-white border-2 border-[#D8D1C5] font-bold text-[#142324] hover:border-[#0F3D3E] cursor-pointer"
        >
          +
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// BOOKING ENGINE (STOREFRONT & PARTNER WIDGETS)
// ============================================================================
function WheelzBookingWidget({
  config,
  bookings,
  onCreateBooking,
  onOpenWaiverModal,
  affiliateId = 'direct',
  accentColor = '#0F3D3E',
  lang = 'en',
  compact = false
}) {
  const t = I18N[lang] || I18N.en;

  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);
  const todayKey = useMemo(() => formatDateKey(today), [today]);

  const [selectedOfferingId, setSelectedOfferingId] = useState(config.offerings[0]?.id || 'tour-catano');

  useEffect(() => {
    if (!config.offerings.some((o) => o.id === selectedOfferingId)) {
      setSelectedOfferingId(config.offerings[0]?.id || '');
    }
  }, [config.offerings, selectedOfferingId]);

  const [singleDate, setSingleDate] = useState(todayKey);
  const [singleTime, setSingleTime] = useState(config.dailyLaunchTimes[0]);
  const [passDate, setPassDate] = useState(todayKey);
  const [leg1Date, setLeg1Date] = useState(todayKey);
  const [leg1Time, setLeg1Time] = useState('10:00 AM');
  const [leg2Date, setLeg2Date] = useState(todayKey);
  const [leg2Time, setLeg2Time] = useState('2:00 PM');
  const [pickupDate, setPickupDate] = useState(todayKey);
  const [pickupTime, setPickupTime] = useState('10:00 AM');
  const [dropoffDate, setDropoffDate] = useState(todayKey);
  const [dropoffTime, setDropoffTime] = useState('02:00 PM');
  const [quantity, setQuantity] = useState(2);

  const [step, setStep] = useState('select');
  const [guestName, setGuestName] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [createWheelzPass, setCreateWheelzPass] = useState(true);
  const [paymentSession, setPaymentSession] = useState(null);
  const [returnNotice, setReturnNotice] = useState('');

  // Customers sent to a bank/3-D Secure page come back with ?booking=…&redirect_status=…
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('redirect_status');
    const id = params.get('booking');
    if (!status || !id) return;
    setReturnNotice(
      status === 'succeeded'
        ? `Payment received for booking ${id}. Your confirmation email is on its way.`
        : `Payment for booking ${id} was not completed. Please try again.`
    );
    window.history.replaceState({}, '', window.location.pathname);
  }, []);
  const [checkoutError, setCheckoutError] = useState('');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [confirmedBookingId, setConfirmedBookingId] = useState(null);

  const selectedOffering = config.offerings.find((o) => o.id === selectedOfferingId) || config.offerings[0];
  const getOfferingTitle = (item) => (lang === 'es' ? item.titleEs : item.titleEn);

  const confirmedBooking = useMemo(
    () => bookings.find((b) => b.id === confirmedBookingId) || null,
    [bookings, confirmedBookingId]
  );

  const getTourSlotRemaining = (tourKey, dateKey, timeSlot) => {
    const baseTour = config.offerings.find((o) => o.id === tourKey);
    const maxCap = baseTour?.maxCapacityPerSlot || 8;
    const bookedGuests = bookings.reduce((sum, b) => {
      if (b.offeringId === tourKey && b.date === dateKey && b.time === timeSlot) return sum + b.quantity;
      if (b.offeringId === 'tour-joint') {
        if (tourKey === 'tour-catano' && b.leg1Date === dateKey && b.leg1Time === timeSlot) return sum + b.quantity;
        if (tourKey === 'tour-osj' && b.leg2Date === dateKey && b.leg2Time === timeSlot) return sum + b.quantity;
      }
      return sum;
    }, 0);
    return Math.max(0, maxCap - bookedGuests);
  };

  const getDayPassRemaining = (passId, dateKey) => {
    const passOffering = config.offerings.find((o) => o.id === passId);
    const maxDaily = passOffering?.maxCapacityPerSlot || 40;
    const booked = bookings
      .filter((b) => b.offeringId === passId && b.date === dateKey)
      .reduce((sum, b) => sum + b.quantity, 0);
    return Math.max(0, maxDaily - booked);
  };

  const scooterQuote = useMemo(() => {
    if (!selectedOffering || selectedOffering.type !== 'duration_rental') return null;
    return calculateScooterRentalQuote(selectedOffering, pickupDate, pickupTime, dropoffDate, dropoffTime, quantity);
  }, [selectedOffering, pickupDate, pickupTime, dropoffDate, dropoffTime, quantity]);

  const selectionSummary = useMemo(() => {
    if (!selectedOffering) {
      return {
        canProceed: false,
        sameScheduleWarning: false,
        maxAllowed: 1,
        baseSubtotal: 0,
        tax1Label: 'Tax 1',
        tax1Rate: 0,
        tax1Amount: 0,
        tax2Label: 'Tax 2',
        tax2Rate: 0,
        tax2Amount: 0,
        taxRate: 0,
        taxAmount: 0,
        activeFees: [],
        refundableTotal: 0,
        nonRefundableFeeTotal: 0,
        totalAmount: 0,
        scheduleLine: '',
        subLine: ''
      };
    }

    const t1Rate = config.tax1?.enabled ? Number(config.tax1.ratePercent || 0) : 0;
    const t2Rate = config.tax2?.enabled ? Number(config.tax2.ratePercent || 0) : 0;
    const combinedTaxRate = Number((t1Rate + t2Rate).toFixed(3));

    const activeFees = (selectedOffering.fees || [])
      .filter((f) => f.active && Number(f.amount || 0) > 0)
      .map((f) => ({
        id: f.id,
        name: f.name?.trim() || (f.refundable ? 'Security Deposit' : 'Additional Fee'),
        amount: Number(Number(f.amount).toFixed(2)),
        refundable: Boolean(f.refundable)
      }));

    const refundableTotal = Number(
      activeFees.filter((f) => f.refundable).reduce((s, f) => s + f.amount, 0).toFixed(2)
    );
    const nonRefundableFeeTotal = Number(
      activeFees.filter((f) => !f.refundable).reduce((s, f) => s + f.amount, 0).toFixed(2)
    );

    let baseSubtotal = 0;
    let canProceed = false;
    let maxAllowed = 8;
    let sameScheduleWarning = false;
    let scheduleLine = '';
    let subLine = '';

    if (selectedOffering.type === 'fixed_slot_activity') {
      const spots = getTourSlotRemaining(selectedOffering.id, singleDate, singleTime);
      baseSubtotal = Number((selectedOffering.pricePerGuest * quantity).toFixed(2));
      canProceed = spots >= quantity && quantity >= 1;
      maxAllowed = Math.max(1, spots);
      scheduleLine = `${formatDisplayDate(singleDate, lang)} • ${singleTime}`;
      subLine = `${quantity} × $${selectedOffering.pricePerGuest}`;
    } else if (selectedOffering.type === 'open_day_pass') {
      const spots = getDayPassRemaining(selectedOffering.id, passDate);
      baseSubtotal = Number((selectedOffering.pricePerGuest * quantity).toFixed(2));
      canProceed = spots >= quantity && quantity >= 1;
      maxAllowed = Math.max(1, spots);
      scheduleLine = `${formatDisplayDate(passDate, lang)} • ${lang === 'es' ? 'Entrada Flexible' : 'Anytime Day Entry'}`;
      subLine = `${quantity} × $${selectedOffering.pricePerGuest}`;
    } else if (selectedOffering.type === 'multi_leg_bundle') {
      const leg1Spots = getTourSlotRemaining('tour-catano', leg1Date, leg1Time);
      const leg2Spots = getTourSlotRemaining('tour-osj', leg2Date, leg2Time);
      const minSpots = Math.min(leg1Spots, leg2Spots);
      sameScheduleWarning = leg1Date === leg2Date && leg1Time === leg2Time;
      baseSubtotal = Number((selectedOffering.pricePerGuest * quantity).toFixed(2));
      canProceed = !sameScheduleWarning && minSpots >= quantity && quantity >= 1;
      maxAllowed = Math.max(1, minSpots);
      scheduleLine = `Cataño: ${formatDisplayDate(leg1Date, lang)} (${leg1Time}) + Old San Juan: ${formatDisplayDate(leg2Date, lang)} (${leg2Time})`;
      subLine = `${quantity} × $${selectedOffering.pricePerGuest.toFixed(2)} (${t.ferryIncluded})`;
    } else {
      const fleetMax = selectedOffering.maxFleetCount || 12;
      baseSubtotal = Number((scooterQuote?.totalPrice || 0).toFixed(2));
      canProceed = Boolean(scooterQuote?.isValid && quantity >= 1);
      maxAllowed = fleetMax;
      scheduleLine = `${formatDisplayDate(pickupDate, lang)} ${pickupTime} → ${formatDisplayDate(dropoffDate, lang)} ${dropoffTime}`;
      subLine = scooterQuote?.breakdown || '';
    }

    const tax1Amount = Number(((baseSubtotal * t1Rate) / 100).toFixed(2));
    const tax2Amount = Number(((baseSubtotal * t2Rate) / 100).toFixed(2));
    const taxAmount = Number((tax1Amount + tax2Amount).toFixed(2));
    const totalAmount = Number((baseSubtotal + taxAmount + nonRefundableFeeTotal + refundableTotal).toFixed(2));

    return {
      canProceed,
      sameScheduleWarning,
      maxAllowed,
      baseSubtotal,
      tax1Label: config.tax1?.name || 'Tax 1',
      tax1Rate: t1Rate,
      tax1Amount,
      tax2Label: config.tax2?.name || 'Tax 2',
      tax2Rate: t2Rate,
      tax2Amount,
      taxRate: combinedTaxRate,
      taxAmount,
      activeFees,
      refundableTotal,
      nonRefundableFeeTotal,
      totalAmount,
      scheduleLine,
      subLine
    };
  }, [config.tax1, config.tax2, selectedOffering, singleDate, singleTime, passDate, leg1Date, leg1Time, leg2Date, leg2Time, pickupDate, pickupTime, dropoffDate, dropoffTime, quantity, scooterQuote, bookings, lang, t.ferryIncluded]);

  // Step A: guest details submitted → server prices the booking and returns a Stripe clientSecret
  const handleConfirmCheckout = async (e) => {
    e.preventDefault();
    setCheckoutError('');
    if (!guestName.trim() || !guestEmail.trim() || !selectionSummary.canProceed) return;
    if (!stripePromise) {
      setCheckoutError('Payments are not configured yet (missing VITE_STRIPE_PUBLISHABLE_KEY).');
      return;
    }

    const type = selectedOffering.type;
    const selection = {
      offeringId: selectedOffering.id,
      quantity,
      lang,
      affiliateId,
      guestName: guestName.trim(),
      guestEmail: guestEmail.trim(),
      guestPhone: guestPhone.trim(),
      date: type === 'open_day_pass' ? passDate : singleDate,
      time: singleTime,
      leg1Date, leg1Time, leg2Date, leg2Time,
      pickupDate, pickupTime, dropoffDate, dropoffTime
    };

    setIsSubmittingPayment(true);
    try {
      const session = await createPaymentSession(selection);
      if (Math.abs(session.totalAmount - selectionSummary.totalAmount) > 0.01) {
        console.warn('Server total differs from on-screen total', session.totalAmount, selectionSummary.totalAmount);
      }
      setPaymentSession({ ...session, selection });
    } catch (err) {
      setCheckoutError(err.message);
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  // Step B: Stripe confirmed the payment → show confirmation (the webhook sends the emails)
  const handlePaymentSucceeded = (paymentIntent) => {
    const s = paymentSession;
    const type = selectedOffering.type;
    const finalizedBooking = {
      id: s.bookingId,
      offeringId: selectedOffering.id,
      offeringType: type,
      title: s.title,
      meetingPoint: s.meetingPoint,
      quantity,
      baseSubtotal: s.baseSubtotal,
      taxRate: selectionSummary.taxRate,
      taxAmount: s.taxAmount,
      activeFees: s.fees,
      refundableTotal: selectionSummary.refundableTotal,
      nonRefundableFeeTotal: selectionSummary.nonRefundableFeeTotal,
      totalAmount: s.totalAmount,
      scheduleSummary: selectionSummary.scheduleLine,
      date: type === 'fixed_slot_activity' ? singleDate : type === 'open_day_pass' ? passDate : pickupDate,
      time: type === 'fixed_slot_activity' ? singleTime : type === 'open_day_pass' ? 'Anytime' : pickupTime,
      leg1Date: type === 'multi_leg_bundle' ? leg1Date : null,
      leg1Time: type === 'multi_leg_bundle' ? leg1Time : null,
      leg2Date: type === 'multi_leg_bundle' ? leg2Date : null,
      leg2Time: type === 'multi_leg_bundle' ? leg2Time : null,
      guestName: guestName.trim(),
      guestEmail: guestEmail.trim(),
      guestPhone: guestPhone.trim(),
      paymentMethod: 'stripe',
      paymentIntentId: paymentIntent.id,
      paymentStatus: paymentIntent.status === 'succeeded' ? 'paid' : 'processing',
      wheelzPassCreated: createWheelzPass,
      waiverRecord: null,
      affiliateId,
      emailDispatched: true,
      dispatchChannel: 'Confirmation email on its way',
      dispatchDetail: ''
    };
    onCreateBooking(finalizedBooking);
    setConfirmedBookingId(finalizedBooking.id);
    setPaymentSession(null);
    setStep('confirmed');
  };

  const formatMoney = (val) =>
    Number.isInteger(val) ? `${config.currency}${val}` : `${config.currency}${val.toFixed(2)}`;

  if (!selectedOffering) return null;

  return (
    <div
      className={`bg-white border-2 shadow-[0_14px_40px_-14px_rgba(15,61,62,0.14)] overflow-hidden ${compact ? 'rounded-2xl' : 'rounded-3xl'}`}
      style={{ borderColor: `${accentColor}45` }}
    >
      {affiliateId !== 'direct' && (
        <div className="px-5 py-3 text-white flex items-center justify-between text-xs" style={{ backgroundColor: accentColor }}>
          <span className="font-bold tracking-wide">{config.brandName} • {t.locationSub}</span>
          <span className="uppercase tracking-widest text-[10px] bg-black/20 px-2.5 py-0.5 rounded-full font-semibold">{affiliateId}</span>
        </div>
      )}

      {returnNotice && (
        <div className="m-4 p-3 rounded-xl bg-[#F2F7F6] border-2 border-[#2A7B6F] text-xs font-bold text-[#0F3D3E]">
          {returnNotice}
        </div>
      )}

      {step === 'select' && (
        <div className="p-5 sm:p-7 space-y-6">
          <div>
            <label className="block text-xs font-bold uppercase tracking-[0.14em] text-[#6E675F] mb-3">
              01 • {t.step1Title}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {config.offerings.map((item) => {
                const active = item.id === selectedOffering.id;
                const visibleFees = (item.fees || []).filter((f) => f.active && Number(f.amount || 0) > 0);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSelectedOfferingId(item.id);
                      setQuantity((q) => Math.max(1, Math.min(q, 6)));
                    }}
                    className={`text-left rounded-2xl border-2 transition-all overflow-hidden flex flex-col justify-between cursor-pointer ${
                      active
                        ? 'border-[#D95D39] ring-4 ring-[#D95D39]/15 bg-[#FFFDF9] shadow-md'
                        : 'border-[#E7E2D8] hover:border-[#0F3D3E] bg-white'
                    }`}
                  >
                    <div className="h-20 px-4 py-3 flex flex-col justify-between text-white" style={{ background: item.visualGradient }}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-widest bg-white/15 px-2.5 py-0.5 rounded-full">
                          {lang === 'es' ? item.badgeEs : item.badgeEn}
                        </span>
                        <span className="text-[10px] font-semibold tracking-widest opacity-80">{item.tagPattern}</span>
                      </div>
                      <div className="flex items-end justify-between">
                        <span className="text-xs font-medium text-white/90">{lang === 'es' ? item.durationEs : item.durationEn}</span>
                        <div className="font-display text-xl font-bold tabular-nums leading-none">
                          {item.type === 'duration_rental' ? `$${item.hourlyRate}/hr` : formatMoney(item.pricePerGuest)}
                          {item.type !== 'duration_rental' && (
                            <span className="font-sans text-[11px] font-normal text-white/80 ml-1">{t.perGuest}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display font-bold text-[#142324] text-base leading-snug">{getOfferingTitle(item)}</h3>
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                              active ? 'bg-[#D95D39] border-[#D95D39] text-white' : 'border-[#CFC9BC]'
                            }`}
                          >
                            {active && <IconCheck />}
                          </span>
                        </div>
                        <p className="text-xs text-[#5C564E] mt-1 leading-relaxed">{lang === 'es' ? item.highlightEs : item.highlightEn}</p>
                      </div>

                      {visibleFees.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {visibleFees.map((f) => (
                            <span
                              key={f.id}
                              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border tabular-nums ${
                                f.refundable
                                  ? 'text-[#0F3D3E] bg-[#F2F7F6] border-[#C8DEDB]'
                                  : 'text-[#9B3B21] bg-[#FDF2EE] border-[#F3C8B8]'
                              }`}
                            >
                              +${Number(f.amount).toFixed(2)} {f.name} ({f.refundable ? t.refundableTag : t.nonRefundableTag})
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {selectedOffering.type === 'fixed_slot_activity' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-1">
              <div className="md:col-span-7">
                <label className="block text-xs font-bold uppercase tracking-[0.14em] text-[#6E675F] mb-2.5">02 • {t.step2Date}</label>
                <BoutiqueDateCalendar
                  selectedDate={singleDate}
                  onSelectDate={setSingleDate}
                  today={today}
                  accentColor={accentColor}
                  lang={lang}
                  getDaySpotCount={(dateKey) =>
                    config.dailyLaunchTimes.reduce((acc, slot) => acc + getTourSlotRemaining(selectedOffering.id, dateKey, slot), 0)
                  }
                />
              </div>
              <div className="md:col-span-5 flex flex-col justify-between space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-[0.14em] text-[#6E675F] mb-2.5">03 • {t.step3Time}</label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {config.dailyLaunchTimes.map((slot) => {
                      const spots = getTourSlotRemaining(selectedOffering.id, singleDate, slot);
                      const soldOut = spots === 0;
                      const active = singleTime === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={soldOut}
                          onClick={() => {
                            setSingleTime(slot);
                            setQuantity((q) => Math.min(q, spots));
                          }}
                          className={`p-3 rounded-2xl border-2 text-left transition-all ${
                            soldOut
                              ? 'bg-[#F4F1EC] border-[#E7E2D8] text-[#B5AEA2] cursor-not-allowed'
                              : active
                              ? 'border-[#D95D39] bg-[#0F3D3E] text-white shadow-sm ring-2 ring-[#D95D39]/25 cursor-pointer'
                              : 'bg-white border-[#E7E2D8] hover:border-[#0F3D3E] text-[#142324] cursor-pointer'
                          }`}
                        >
                          <div className="text-sm font-bold tabular-nums">{slot}</div>
                          <div className={`text-[11px] mt-0.5 tabular-nums ${
                            soldOut ? 'text-[#D95D39] font-semibold' : active ? 'text-[#D7E6E5]' : spots <= 3 ? 'text-[#D95D39] font-semibold' : 'text-[#2A7B6F]'
                          }`}>
                            {soldOut ? t.soldOut : `${spots} ${t.spotsLeft}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <BoutiqueQuantityCounter
                  label={`04 • ${t.step4Guests}`}
                  sublabel={`$${selectedOffering.pricePerGuest} × ${quantity}`}
                  value={quantity}
                  max={selectionSummary.maxAllowed}
                  onChange={setQuantity}
                  accentColor={accentColor}
                />
              </div>
            </div>
          )}

          {selectedOffering.type === 'multi_leg_bundle' && (
            <div className="space-y-4 pt-1">
              <div className="bg-[#FAF8F5] border-2 border-[#0F3D3E]/25 rounded-2xl p-3.5 flex items-center gap-3 text-xs text-[#142324]">
                <div className="w-8 h-8 rounded-xl bg-[#0F3D3E] text-white flex items-center justify-center shrink-0">
                  <IconShip />
                </div>
                <span>{t.ferryBanner}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl border-2 border-[#0F3D3E]/35 bg-white space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#0F3D3E]">{t.leg1Title}</span>
                    <span className="text-xs font-semibold text-[#6E675F]">{formatDisplayDate(leg1Date, lang)}</span>
                  </div>
                  <BoutiqueDateCalendar
                    selectedDate={leg1Date}
                    onSelectDate={(d) => {
                      setLeg1Date(d);
                      if (leg2Date < d) setLeg2Date(d);
                    }}
                    today={today}
                    accentColor="#0F3D3E"
                    lang={lang}
                    getDaySpotCount={(dateKey) =>
                      config.dailyLaunchTimes.reduce((acc, slot) => acc + getTourSlotRemaining('tour-catano', dateKey, slot), 0)
                    }
                  />
                  <div className="grid grid-cols-2 gap-2">
                    {config.dailyLaunchTimes.map((slot) => {
                      const spots = getTourSlotRemaining('tour-catano', leg1Date, slot);
                      const active = leg1Time === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={spots === 0}
                          onClick={() => setLeg1Time(slot)}
                          className={`px-3 py-2 rounded-xl border-2 text-left text-xs tabular-nums ${
                            spots === 0
                              ? 'bg-[#F4F1EC] text-[#B5AEA2] cursor-not-allowed'
                              : active
                              ? 'border-[#D95D39] bg-[#0F3D3E] text-white font-bold cursor-pointer'
                              : 'bg-white border-[#E7E2D8] text-[#142324] cursor-pointer'
                          }`}
                        >
                          <div>{slot}</div>
                          <div className={`text-[10px] ${active ? 'text-[#D7E6E5]' : 'text-[#2A7B6F]'}`}>{spots} {t.spotsLeft}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-4 rounded-2xl border-2 border-[#D95D39]/40 bg-white space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#D95D39]">{t.leg2Title}</span>
                    <span className="text-xs font-semibold text-[#6E675F]">{formatDisplayDate(leg2Date, lang)}</span>
                  </div>
                  <BoutiqueDateCalendar
                    selectedDate={leg2Date}
                    onSelectDate={setLeg2Date}
                    today={today}
                    accentColor="#D95D39"
                    lang={lang}
                    getDaySpotCount={(dateKey) =>
                      config.dailyLaunchTimes.reduce((acc, slot) => acc + getTourSlotRemaining('tour-osj', dateKey, slot), 0)
                    }
                  />
                  <div className="grid grid-cols-2 gap-2">
                    {config.dailyLaunchTimes.map((slot) => {
                      const spots = getTourSlotRemaining('tour-osj', leg2Date, slot);
                      const active = leg2Time === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          disabled={spots === 0}
                          onClick={() => setLeg2Time(slot)}
                          className={`px-3 py-2 rounded-xl border-2 text-left text-xs tabular-nums ${
                            spots === 0
                              ? 'bg-[#F4F1EC] text-[#B5AEA2] cursor-not-allowed'
                              : active
                              ? 'border-[#0F3D3E] bg-[#D95D39] text-white font-bold cursor-pointer'
                              : 'bg-white border-[#E7E2D8] text-[#142324] cursor-pointer'
                          }`}
                        >
                          <div>{slot}</div>
                          <div className={`text-[10px] ${active ? 'text-white/85' : 'text-[#2A7B6F]'}`}>{spots} {t.spotsLeft}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {selectionSummary.sameScheduleWarning && (
                <div className="text-xs font-semibold text-[#9B3B21] bg-[#FDF2EE] border-2 border-[#D95D39] rounded-xl px-4 py-3">
                  {t.sameSlotWarning}
                </div>
              )}

              <BoutiqueQuantityCounter
                label={`03 • ${t.step4Guests}`}
                sublabel={`$${selectedOffering.pricePerGuest.toFixed(2)} / ${t.ferryIncluded}`}
                value={quantity}
                max={selectionSummary.maxAllowed}
                onChange={setQuantity}
                accentColor={accentColor}
              />
            </div>
          )}

          {selectedOffering.type === 'duration_rental' && (
            <div className="space-y-4 pt-1">
              <div className="grid grid-cols-3 gap-2.5 text-center bg-[#FAF8F5] p-3 rounded-2xl border border-[#E7E2D8]">
                <div className="bg-white p-2.5 rounded-xl border-2 border-[#142324]/25">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#6E675F]">&lt; 24 Hours</div>
                  <div className="font-display text-base font-bold text-[#142324] tabular-nums mt-0.5">${selectedOffering.hourlyRate}/hr</div>
                </div>
                <div className="bg-white p-2.5 rounded-xl border-2 border-[#0F3D3E]/40">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#6E675F]">24 Hours (Day 1)</div>
                  <div className="font-display text-base font-bold text-[#0F3D3E] tabular-nums mt-0.5">${selectedOffering.firstDayRate}</div>
                </div>
                <div className="bg-white p-2.5 rounded-xl border-2 border-[#D95D39]/40">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[#6E675F]">Additional Days</div>
                  <div className="font-display text-base font-bold text-[#D95D39] tabular-nums mt-0.5">+${selectedOffering.additionalDayRate}/day</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-4 rounded-2xl border-2 border-[#0F3D3E]/40 bg-white space-y-2.5">
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-[#0F3D3E]">02 • {t.pickupTitle}</label>
                  <input
                    type="date"
                    min={todayKey}
                    value={pickupDate}
                    onChange={(e) => {
                      setPickupDate(e.target.value);
                      if (dropoffDate < e.target.value) setDropoffDate(e.target.value);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D1C5] text-xs font-semibold text-[#142324] bg-[#FAF8F5]"
                  />
                  <select
                    value={pickupTime}
                    onChange={(e) => setPickupTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D1C5] text-xs font-semibold text-[#142324] bg-white tabular-nums"
                  >
                    {config.rentalHours.map((hr) => <option key={hr} value={hr}>{hr}</option>)}
                  </select>
                </div>

                <div className="p-4 rounded-2xl border-2 border-[#D95D39]/40 bg-white space-y-2.5">
                  <label className="block text-xs font-extrabold uppercase tracking-wider text-[#D95D39]">03 • {t.dropoffTitle}</label>
                  <input
                    type="date"
                    min={pickupDate}
                    value={dropoffDate}
                    onChange={(e) => setDropoffDate(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D1C5] text-xs font-semibold text-[#142324] bg-[#FAF8F5]"
                  />
                  <select
                    value={dropoffTime}
                    onChange={(e) => setDropoffTime(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8D1C5] text-xs font-semibold text-[#142324] bg-white tabular-nums"
                  >
                    {config.rentalHours.map((hr) => <option key={hr} value={hr}>{hr}</option>)}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[#6E675F] mr-1">{t.quickFill}</span>
                {[
                  { label: '2h ($50)', days: 0, startTime: '10:00 AM', endTime: '12:00 PM' },
                  { label: '4h ($100)', days: 0, startTime: '10:00 AM', endTime: '02:00 PM' },
                  { label: '24h / 1 Day ($125)', days: 1, startTime: '10:00 AM', endTime: '10:00 AM' },
                  { label: '48h / 2 Days ($200)', days: 2, startTime: '10:00 AM', endTime: '10:00 AM' }
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPickupTime(preset.startTime);
                      setDropoffDate(addDaysToKey(pickupDate, preset.days));
                      setDropoffTime(preset.endTime);
                    }}
                    className="text-[11px] font-semibold px-3 py-1.5 rounded-full bg-[#FAF8F5] hover:bg-[#0F3D3E] hover:text-white text-[#142324] border-2 border-[#E7E2D8] hover:border-[#0F3D3E] transition-colors tabular-nums cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {scooterQuote && (
                <div className={`p-3.5 rounded-2xl border-2 text-xs flex items-center justify-between gap-3 ${
                  scooterQuote.isValid ? 'bg-[#F2F7F6] border-[#2A7B6F] text-[#0F3D3E]' : 'bg-[#FDF2EE] border-[#D95D39] text-[#9B3B21]'
                }`}>
                  <div>
                    <div className="font-bold">{scooterQuote.tierLabel}</div>
                    <div className="text-[11px] opacity-85 mt-0.5 tabular-nums">{scooterQuote.breakdown}</div>
                  </div>
                  {scooterQuote.isValid && (
                    <div className="text-right shrink-0 tabular-nums">
                      <div className="font-display text-base font-bold">${scooterQuote.unitPrice}/scooter</div>
                      <div className="text-[10px] opacity-75">{scooterQuote.totalHours}h total</div>
                    </div>
                  )}
                </div>
              )}

              <BoutiqueQuantityCounter
                label={`04 • ${lang === 'es' ? 'Unidades' : 'Units'}`}
                sublabel={`${selectedOffering.maxFleetCount} available`}
                value={quantity}
                max={selectedOffering.maxFleetCount}
                onChange={setQuantity}
                accentColor={accentColor}
              />
            </div>
          )}

          {selectedOffering.type === 'open_day_pass' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-1">
              <div className="md:col-span-7">
                <label className="block text-xs font-bold uppercase tracking-[0.14em] text-[#6E675F] mb-2.5">02 • {t.step2Date}</label>
                <BoutiqueDateCalendar
                  selectedDate={passDate}
                  onSelectDate={setPassDate}
                  today={today}
                  accentColor={accentColor}
                  lang={lang}
                  getDaySpotCount={(dateKey) => getDayPassRemaining(selectedOffering.id, dateKey)}
                />
              </div>
              <div className="md:col-span-5 flex flex-col justify-between space-y-4">
                <div className="bg-[#FAF8F5] p-4 rounded-2xl border-2 border-[#0F3D3E]/30 space-y-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#0F3D3E]">
                    {lang === 'es' ? 'Entrada Flexible' : 'Flexible Day Entry'}
                  </div>
                  <p className="text-xs text-[#5C564E] leading-relaxed">
                    {lang === 'es'
                      ? 'Válido en cualquier momento durante el horario operativo en la fecha seleccionada.'
                      : 'Valid anytime during operating hours on your selected date—no strict launch slot required.'}
                  </p>
                  <div className="text-[11px] font-semibold text-[#2A7B6F] tabular-nums">
                    {getDayPassRemaining(selectedOffering.id, passDate)} {lang === 'es' ? 'pases disponibles' : 'passes remaining'}
                  </div>
                </div>
                <BoutiqueQuantityCounter
                  label={`03 • ${t.step4Guests}`}
                  sublabel={`$${selectedOffering.pricePerGuest} × ${quantity}`}
                  value={quantity}
                  max={selectionSummary.maxAllowed}
                  onChange={setQuantity}
                  accentColor={accentColor}
                />
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-[#E7E2D8] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-medium text-[#5C564E] tabular-nums">{selectionSummary.scheduleLine}</div>
              <div className="flex items-baseline gap-2">
                <span className="font-display text-2xl font-bold text-[#142324] tabular-nums">{formatMoney(selectionSummary.totalAmount)}</span>
                <span className="text-xs text-[#6E675F] tabular-nums">{selectionSummary.subLine}</span>
              </div>
              <div className="flex flex-wrap gap-2 text-[11px] font-semibold tabular-nums">
                {selectionSummary.refundableTotal > 0 && (
                  <span className="text-[#0F3D3E]">
                    {formatMoney(selectionSummary.refundableTotal)} {t.refundableTag.toLowerCase()}
                  </span>
                )}
                {selectionSummary.nonRefundableFeeTotal > 0 && (
                  <span className="text-[#9B3B21]">
                    {formatMoney(selectionSummary.nonRefundableFeeTotal)} {t.nonRefundableTag.toLowerCase()} fees
                  </span>
                )}
              </div>
            </div>
            <button
              type="button"
              disabled={!selectionSummary.canProceed}
              onClick={() => {
                setCheckoutError('');
                setStep('checkout');
              }}
              className="px-7 py-3.5 rounded-full text-white font-bold text-sm shadow-sm hover:opacity-95 disabled:opacity-40 transition-all cursor-pointer flex items-center justify-center gap-2 shrink-0 border-2 border-transparent"
              style={{ backgroundColor: accentColor }}
            >
              <span>{t.checkoutCta}</span>
              <IconArrowRight />
            </button>
          </div>
        </div>
      )}

      {step === 'checkout' && (
        <form onSubmit={handleConfirmCheckout} className="p-5 sm:p-7 space-y-5">
          <div className="flex items-center justify-between border-b border-[#E7E2D8] pb-3.5">
            <button type="button" onClick={() => { setPaymentSession(null); setStep('select'); }} className="text-xs font-bold text-[#0F3D3E] hover:underline cursor-pointer">
              ← {t.backToSchedule}
            </button>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#2A7B6F] bg-[#F2F7F6] border border-[#2A7B6F]/30 px-3 py-1 rounded-full">
              {t.expressBadge}
            </span>
          </div>

          <div className="bg-[#FAF8F5] p-4 rounded-2xl border-2 border-[#0F3D3E]/25 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-display font-bold text-base text-[#142324]">{getOfferingTitle(selectedOffering)}</div>
                <div className="text-xs text-[#5C564E] tabular-nums">{selectionSummary.scheduleLine}</div>
              </div>
              <div className="font-display text-xl font-bold text-[#0F3D3E] tabular-nums shrink-0">
                {formatMoney(selectionSummary.totalAmount)}
              </div>
            </div>

            <div className="pt-2 border-t border-dashed border-[#D8D1C5] space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-[#5C564E]">
                <span>{t.baseSubtotal} ({selectionSummary.subLine})</span>
                <span>{formatMoney(selectionSummary.baseSubtotal)}</span>
              </div>
              {selectionSummary.tax1Amount > 0 && (
                <div className="flex justify-between text-[#5C564E]">
                  <span>{selectionSummary.tax1Label} ({selectionSummary.tax1Rate}%)</span>
                  <span>{formatMoney(selectionSummary.tax1Amount)}</span>
                </div>
              )}
              {selectionSummary.tax2Amount > 0 && (
                <div className="flex justify-between text-[#5C564E]">
                  <span>{selectionSummary.tax2Label} ({selectionSummary.tax2Rate}%)</span>
                  <span>{formatMoney(selectionSummary.tax2Amount)}</span>
                </div>
              )}

              {selectionSummary.activeFees.map((f) => (
                <div key={f.id} className={`flex items-center justify-between gap-2 ${f.refundable ? 'text-[#0F3D3E]' : 'text-[#9B3B21]'}`}>
                  <span className="flex items-center gap-1.5">
                    <span>{f.name}</span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${f.refundable ? 'bg-[#E3EFED] text-[#0F3D3E]' : 'bg-[#F9DDD3] text-[#9B3B21]'}`}>
                      {f.refundable ? t.refundableTag : t.nonRefundableTag}
                    </span>
                  </span>
                  <span className="font-semibold">{formatMoney(f.amount)}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-[#142324] mb-1">{t.fullName} *</label>
              <input
                type="text"
                required
                placeholder="Camila Rivera"
                value={guestName}
                disabled={Boolean(paymentSession)}
                onChange={(e) => setGuestName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border-2 border-[#D8D1C5] focus:border-[#0F3D3E] focus:outline-none text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#142324] mb-1">{t.emailLabel} *</label>
              <input
                type="email"
                required
                placeholder="camila@example.com"
                value={guestEmail}
                disabled={Boolean(paymentSession)}
                onChange={(e) => setGuestEmail(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border-2 border-[#D8D1C5] focus:border-[#0F3D3E] focus:outline-none text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#142324] mb-1">{t.phoneLabel}</label>
              <input
                type="tel"
                placeholder="+1 (787) 555-0192"
                value={guestPhone}
                disabled={Boolean(paymentSession)}
                onChange={(e) => setGuestPhone(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border-2 border-[#D8D1C5] focus:border-[#0F3D3E] focus:outline-none text-sm"
              />
            </div>
          </div>

          <label
            className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 cursor-pointer transition-colors ${
              createWheelzPass ? 'border-[#0F3D3E] bg-[#F2F7F6]' : 'border-[#E7E2D8] bg-[#FAF8F5]'
            }`}
          >
            <input
              type="checkbox"
              checked={createWheelzPass}
              onChange={(e) => setCreateWheelzPass(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-[#0F3D3E]"
            />
            <div className="text-xs">
              <div className="font-bold text-[#142324]">{t.wheelzPassTitle}</div>
              <p className="text-[11px] text-[#5C564E] mt-0.5">{t.wheelzPassDesc}</p>
            </div>
          </label>

          {checkoutError && (
            <div className="p-3 rounded-xl bg-[#FDF2EE] border-2 border-[#D95D39] text-xs font-bold text-[#9B3B21]">
              {checkoutError}
            </div>
          )}

          {!paymentSession ? (
            <button
              type="submit"
              disabled={isSubmittingPayment}
              className="w-full py-3.5 rounded-full text-white font-bold text-sm shadow-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: accentColor }}
            >
              {isSubmittingPayment ? 'Preparing secure checkout…' : `Continue to payment • ${formatMoney(selectionSummary.totalAmount)}`}
            </button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[#142324]">{t.paymentMethod} *</label>
                <button
                  type="button"
                  onClick={() => setPaymentSession(null)}
                  className="text-[11px] font-bold text-[#0F3D3E] hover:underline cursor-pointer"
                >
                  Edit details
                </button>
              </div>
              <Elements
                key={paymentSession.clientSecret}
                stripe={stripePromise}
                options={{
                  clientSecret: paymentSession.clientSecret,
                  locale: lang === 'es' ? 'es' : 'en',
                  appearance: { theme: 'stripe', variables: { colorPrimary: '#0F3D3E', borderRadius: '12px' } }
                }}
              >
                <StripePaymentStep
                  session={paymentSession}
                  guestName={guestName.trim()}
                  guestEmail={guestEmail.trim()}
                  accentColor={accentColor}
                  payLabel={`${t.payButton} • ${formatMoney(paymentSession.totalAmount)}`}
                  onPaid={handlePaymentSucceeded}
                />
              </Elements>
            </div>
          )}

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#6E675F]">
            <IconShield />
            <span>{t.trustNote}</span>
          </div>
        </form>
      )}

      {step === 'confirmed' && confirmedBooking && (
        <div className="p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-full bg-[#F2F7F6] text-[#0F3D3E] flex items-center justify-center mx-auto border-2 border-[#2A7B6F]">
            <IconCheckCircle />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#0F3D3E] bg-[#F2F7F6] border border-[#2A7B6F]/30 px-3 py-1 rounded-full">
              {t.confirmedBadge} • {confirmedBooking.id}
            </span>
            <h3 className="font-display text-2xl font-bold text-[#142324] mt-2.5">
              {t.confirmedTitle} {confirmedBooking.guestName}!
            </h3>
            <p className="text-xs text-[#5C564E] mt-1">
              {t.passSentTo} <strong>{confirmedBooking.guestEmail}</strong>:{' '}
              <span className="font-bold text-[#0F3D3E]">{confirmedBooking.dispatchChannel}</span>
            </p>
            {!confirmedBooking.emailDispatched && confirmedBooking.dispatchDetail && (
              <div className="mt-2.5 max-w-md mx-auto p-3 rounded-xl bg-[#FDF2EE] border border-[#F3C8B8] text-[11px] text-[#9B3B21] font-medium">
                {confirmedBooking.dispatchDetail}
              </div>
            )}
          </div>

          <div className="bg-[#FAF8F5] border-2 border-[#0F3D3E]/25 rounded-2xl p-4 text-left text-xs space-y-2.5 max-w-md mx-auto">
            <div className="flex items-center justify-between border-b border-dashed border-[#D8D1C5] pb-2.5">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#7A7469]">Experience</div>
                <div className="font-bold text-[#142324] text-sm">{confirmedBooking.title}</div>
              </div>
              <IconQrCode />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#7A7469]">Schedule</div>
                <div className="font-semibold text-[#142324] tabular-nums">{confirmedBooking.scheduleSummary}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#7A7469]">Quantity</div>
                <div className="font-semibold text-[#142324] tabular-nums">{confirmedBooking.quantity}</div>
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#7A7469]">Meeting Point</div>
              <div className="font-semibold text-[#142324]">{confirmedBooking.meetingPoint || selectedOffering.meetingPoint}</div>
            </div>
            <div className="pt-2 border-t border-dashed border-[#D8D1C5] space-y-1 tabular-nums">
              <div className="flex justify-between text-[#5C564E]">
                <span>{t.baseSubtotal}</span>
                <span>{formatMoney(confirmedBooking.baseSubtotal)}</span>
              </div>
              {confirmedBooking.taxAmount > 0 && (
                <div className="flex justify-between text-[#5C564E]">
                  <span>Taxes ({confirmedBooking.taxRate}%)</span>
                  <span>{formatMoney(confirmedBooking.taxAmount)}</span>
                </div>
              )}
              {(confirmedBooking.activeFees || []).map((f) => (
                <div key={f.id} className="flex justify-between text-[#5C564E]">
                  <span>{f.name} ({f.refundable ? t.refundableTag : t.nonRefundableTag})</span>
                  <span>{formatMoney(f.amount)}</span>
                </div>
              ))}
              <div className="pt-1 flex items-center justify-between">
                <span className="font-bold text-[#142324]">{t.totalLabel}</span>
                <span className="font-display text-lg font-bold text-[#0F3D3E]">{formatMoney(confirmedBooking.totalAmount)}</span>
              </div>
            </div>
          </div>

          <div className="max-w-md mx-auto pt-1 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenWaiverModal(confirmedBooking.id)}
              className={`px-5 py-2.5 rounded-full text-xs font-bold cursor-pointer flex items-center gap-2 border-2 ${
                confirmedBooking.waiverRecord
                  ? 'bg-[#F2F7F6] text-[#0F3D3E] border-[#2A7B6F]'
                  : 'bg-[#D95D39] text-white border-[#D95D39] shadow-xs hover:opacity-95'
              }`}
            >
              <IconShield />
              <span>{confirmedBooking.waiverRecord ? t.waiverDoneBadge : t.completeWaiverCta}</span>
            </button>

            <button
              type="button"
              onClick={() => { setStep('select'); setConfirmedBookingId(null); }}
              className="px-5 py-2.5 rounded-full border-2 border-[#D8D1C5] hover:border-[#0F3D3E] text-xs font-bold text-[#142324] hover:bg-[#FAF8F5] cursor-pointer"
            >
              {t.bookAnother}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// MULTI-FEE EDITOR
// ============================================================================
function MultiFeeEditor({ fees = [], onChangeFees }) {
  const addFeeRow = (refundable = false) => {
    onChangeFees([
      ...fees,
      createFee(
        `fee-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        refundable ? 'Security Deposit' : 'Damage Waiver',
        refundable ? 100 : 15,
        refundable,
        true
      )
    ]);
  };

  const updateFee = (feeId, patch) => {
    onChangeFees(fees.map((f) => (f.id === feeId ? { ...f, ...patch } : f)));
  };

  const removeFee = (feeId) => {
    onChangeFees(fees.filter((f) => f.id !== feeId));
  };

  return (
    <div className="pt-3 border-t border-[#E7E2D8] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold text-[#142324]">
          Fees & Deposits ({fees.filter((f) => f.active).length} active)
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => addFeeRow(true)}
            className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#F2F7F6] text-[#0F3D3E] border border-[#C8DEDB] hover:bg-[#0F3D3E] hover:text-white transition-colors cursor-pointer"
          >
            + Refundable Deposit
          </button>
          <button
            type="button"
            onClick={() => addFeeRow(false)}
            className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[#FDF2EE] text-[#9B3B21] border border-[#F3C8B8] hover:bg-[#9B3B21] hover:text-white transition-colors cursor-pointer"
          >
            + Non-Refundable Fee
          </button>
        </div>
      </div>

      {fees.length === 0 ? (
        <div className="text-[11px] text-[#7A7469] bg-white/70 border border-dashed border-[#D8D1C5] rounded-xl p-2.5 text-center">
          No fees or deposits configured yet.
        </div>
      ) : (
        <div className="space-y-2">
          {fees.map((fee) => (
            <div
              key={fee.id}
              className={`p-2.5 rounded-xl border transition-all space-y-2 ${
                fee.active ? 'bg-white border-[#D8D1C5]' : 'bg-white/50 border-[#E7E2D8] opacity-70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-bold text-[#142324]">
                  <input
                    type="checkbox"
                    checked={Boolean(fee.active)}
                    onChange={(e) => updateFee(fee.id, { active: e.target.checked })}
                    className="w-3.5 h-3.5 rounded accent-[#0F3D3E]"
                  />
                  <span>{fee.active ? 'Active' : 'Off'}</span>
                </label>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateFee(fee.id, { refundable: !fee.refundable })}
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border cursor-pointer ${
                      fee.refundable ? 'bg-[#F2F7F6] text-[#0F3D3E] border-[#C8DEDB]' : 'bg-[#FDF2EE] text-[#9B3B21] border-[#F3C8B8]'
                    }`}
                  >
                    {fee.refundable ? '↻ Refundable' : '✕ Non-Refundable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeFee(fee.id)}
                    className="p-1 text-[#7A7469] hover:text-[#9B3B21] rounded cursor-pointer"
                    aria-label="Remove fee"
                  >
                    <IconTrash />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-8">
                  <input
                    type="text"
                    value={fee.name}
                    onChange={(e) => updateFee(fee.id, { name: e.target.value })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#D8D1C5] bg-[#FAF8F5] text-xs font-semibold text-[#142324]"
                  />
                </div>
                <div className="col-span-4 relative">
                  <span className="absolute left-2.5 top-1.5 text-xs font-bold text-[#6E675F]">$</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={fee.amount}
                    onChange={(e) => updateFee(fee.id, { amount: Math.max(0, Number(e.target.value)) })}
                    className="w-full pl-6 pr-2 py-1.5 rounded-lg border border-[#D8D1C5] bg-[#FAF8F5] text-xs font-bold tabular-nums text-[#142324]"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// MAIN REACT COMPONENT (WITH LOCAL PERSISTENCE + DESCRIPTION EDIT & DELETE)
// ============================================================================
// ============================================================================
// OPERATOR SIGN-IN (one-time email link, allow-listed on the server)
// ============================================================================
function OperatorSignIn({ notice }) {
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('idle'); // idle | sending | sent | error
  const [message, setMessage] = useState(notice || '');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus('sending');
    setMessage('');
    try {
      setMessage(await requestOperatorLink(email.trim()));
      setStatus('sent');
    } catch (err) {
      setMessage(err.message);
      setStatus('error');
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white p-6 sm:p-8 rounded-3xl border-2 border-[#0F3D3E]/25 space-y-5">
      <div className="space-y-1.5 text-center">
        <div className="w-11 h-11 rounded-full bg-[#F2F7F6] text-[#0F3D3E] flex items-center justify-center mx-auto border-2 border-[#2A7B6F]">
          <IconLock className="w-4 h-4" />
        </div>
        <span className="block text-[10px] font-bold uppercase tracking-widest text-[#D95D39]">Wheelz Back-Office</span>
        <h2 className="font-display text-2xl font-bold text-[#0F3D3E]">Operator sign-in</h2>
        <p className="text-xs text-[#5C564E]">Enter your work email and we'll send you a one-time sign-in link.</p>
      </div>

      {!supabaseBrowser ? (
        <div className="p-3 rounded-xl bg-[#FDF2EE] border-2 border-[#D95D39] text-xs font-bold text-[#9B3B21]">
          Sign-in is not configured (missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY).
        </div>
      ) : status === 'sent' ? (
        <div className="p-4 rounded-2xl bg-[#F2F7F6] border-2 border-[#2A7B6F] text-sm text-[#0F3D3E] text-center space-y-1">
          <div className="font-bold">Check your inbox</div>
          <div className="text-xs">{message}</div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="email"
            required
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-4 py-3 rounded-xl border-2 border-[#D8D1C5] focus:border-[#0F3D3E] focus:outline-none text-sm"
          />
          {message && (
            <div className="p-3 rounded-xl bg-[#FDF2EE] border-2 border-[#D95D39] text-xs font-bold text-[#9B3B21]">{message}</div>
          )}
          <button
            type="submit"
            disabled={status === 'sending'}
            className="w-full py-3 rounded-full bg-[#0F3D3E] text-white font-bold text-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {status === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
          </button>
        </form>
      )}
    </div>
  );
}

export default function WheelzApp() {
  const [config, setConfig] = useState(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEYS.config);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && Array.isArray(parsed.offerings) && parsed.offerings.length > 0) {
          return { ...DEFAULT_WHEELZ_CONFIG, ...parsed };
        }
      }
    } catch {
      // Ignore storage access errors in restricted frames
    }
    return DEFAULT_WHEELZ_CONFIG;
  });

  const [lang, setLang] = useState(() => {
    try {
      const savedLang = window.localStorage.getItem(STORAGE_KEYS.lang);
      return savedLang === 'es' ? 'es' : 'en';
    } catch {
      return 'en';
    }
  });

  // Operators arrive from their email link at /?operator=1
  const [operatorMode, setOperatorMode] = useState(
    () => new URLSearchParams(window.location.search).get('operator') === '1'
  );
  const { session: operatorSession } = useOperatorSession();
  const [liveStatus, setLiveStatus] = useState({ loading: false, error: '', loadedAt: null });
  const [signInNotice, setSignInNotice] = useState('');
  const [operatorTab, setOperatorTab] = useState('manifest');
  const [activeWaiverBookingId, setActiveWaiverBookingId] = useState(null);
  const t = I18N[lang] || I18N.en;

  const [bookings, setBookings] = useState(() => {
    try {
      const savedBookings = window.localStorage.getItem(STORAGE_KEYS.bookings);
      if (savedBookings) {
        const parsed = JSON.parse(savedBookings);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    const todayKey = formatDateKey(new Date());
    return [
      {
        id: 'WLZ-482910',
        offeringId: 'tour-catano',
        title: 'Cataño Waterfront Guided Scooter Tour',
        meetingPoint: 'Cataño Waterfront • Pier 2 Kiosk',
        quantity: 4,
        baseSubtotal: 356,
        taxRate: 11.5,
        taxAmount: 40.94,
        activeFees: [],
        totalAmount: 396.94,
        scheduleSummary: `${formatDisplayDate(todayKey)} • 12:00 PM`,
        date: todayKey,
        time: '12:00 PM',
        guestName: 'Camila Ortiz',
        guestEmail: 'camila@example.com',
        wheelzPassCreated: true,
        waiverRecord: null,
        affiliateId: 'descubre-catano'
      }
    ];
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(config));
    } catch {
      // Ignore storage errors
    }
  }, [config]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.bookings, JSON.stringify(bookings));
    } catch {
      // Ignore storage errors
    }
  }, [bookings]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.lang, lang);
    } catch {
      // Ignore storage errors
    }
  }, [lang]);

  const activeWaiverBooking = useMemo(
    () => bookings.find((b) => b.id === activeWaiverBookingId) || null,
    [bookings, activeWaiverBookingId]
  );

  const handleSaveWaiver = (bookingId, waiverRecord) => {
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? { ...b, waiverRecord } : b)));
  };

  const handleToggleDockVerify = (bookingId) => {
    setBookings((prev) =>
      prev.map((b) => {
        if (b.id !== bookingId || !b.waiverRecord) return b;
        return { ...b, waiverRecord: { ...b.waiverRecord, dockVerified: !b.waiverRecord.dockVerified } };
      })
    );
  };

  const handleDeleteOffering = (offeringId) => {
    setConfig((prev) => {
      if (prev.offerings.length <= 1) return prev;
      return {
        ...prev,
        offerings: prev.offerings.filter((o) => o.id !== offeringId)
      };
    });
  };

  const [affiliateSlug, setAffiliateSlug] = useState('descubre-catano');
  const [embedMode, setEmbedMode] = useState('inline');
  const [widgetAccent, setWidgetAccent] = useState('#0F3D3E');
  const [copiedCode, setCopiedCode] = useState(false);

  const [newTemplateType, setNewTemplateType] = useState('fixed_slot_activity');
  const [newTitleEn, setNewTitleEn] = useState('');
  const [newHighlightEn, setNewHighlightEn] = useState('');
  const [newBasePrice, setNewBasePrice] = useState(95);
  const [newCapacity, setNewCapacity] = useState(8);
  const [newHourlyRate, setNewHourlyRate] = useState(45);
  const [newDay1Rate, setNewDay1Rate] = useState(195);
  const [newExtraDayRate, setNewExtraDayRate] = useState(125);
  const [newFees, setNewFees] = useState([
    createFee('draft-1', 'Security Deposit', 75, true, false),
    createFee('draft-2', 'Damage Waiver', 15, false, false)
  ]);
  const [templateAddedBanner, setTemplateAddedBanner] = useState('');

  const handleCreateOfferingFromTemplate = (e) => {
    e.preventDefault();
    if (!newTitleEn.trim()) return;
    const preset = TEMPLATE_PRESETS.find((p) => p.type === newTemplateType) || TEMPLATE_PRESETS[0];

    const created = {
      id: `custom-${Date.now()}`,
      type: newTemplateType,
      titleEn: newTitleEn.trim(),
      titleEs: newTitleEn.trim(),
      durationEn: preset.defaultDuration,
      durationEs: preset.defaultDuration,
      pricePerGuest: Number(newBasePrice) || 50,
      maxCapacityPerSlot: Number(newCapacity) || 10,
      hourlyRate: Number(newHourlyRate) || 35,
      firstDayRate: Number(newDay1Rate) || 150,
      additionalDayRate: Number(newExtraDayRate) || 95,
      maxFleetCount: Number(newCapacity) || 10,
      meetingPoint: 'Cataño Waterfront Hub',
      highlightEn: newHighlightEn.trim() || 'Curated coastal experience with instant digital boarding pass.',
      highlightEs: newHighlightEn.trim() || 'Experiencia costera con pase de abordar digital instantáneo.',
      badgeEn: preset.badgeEn,
      badgeEs: preset.badgeEs,
      visualGradient: preset.visualGradient,
      tagPattern: preset.tagPattern,
      fees: newFees.map((f, index) => ({ ...f, id: `fee-${Date.now()}-${index}` }))
    };

    setConfig((prev) => ({ ...prev, offerings: [...prev.offerings, created] }));
    setNewTitleEn('');
    setNewHighlightEn('');
    setTemplateAddedBanner(`Added "${created.titleEn}" to live storefront!`);
    setTimeout(() => setTemplateAddedBanner(''), 3500);
  };

  const embedSnippet = `<!-- Wheelz Coastal Tours & Rentals Widget -->
<div id="wheelz-booking-root"
  data-affiliate="${affiliateSlug}"
  data-mode="${embedMode}"
  data-accent="${widgetAccent}">
</div>
<script src="https://widget.descubrecatano.com/embed.js" async><\/script>`;

  const handleCopySnippet = () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(embedSnippet).catch(() => {});
      }
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  // Load real paid bookings from Supabase once an operator is signed in
  const loadLiveBookings = async () => {
    if (!operatorSession) return;
    setLiveStatus((s) => ({ ...s, loading: true, error: '' }));
    try {
      const live = await fetchLiveBookings(operatorSession.access_token);
      setBookings((prev) =>
        live.map((b) => ({ ...b, waiverRecord: prev.find((p) => p.id === b.id)?.waiverRecord ?? null }))
      );
      setLiveStatus({ loading: false, error: '', loadedAt: new Date() });
    } catch (err) {
      if (err.code === 403) {
        await signOutOperator();
        setSignInNotice(err.message);
      }
      setLiveStatus({ loading: false, error: err.message, loadedAt: null });
    }
  };

  useEffect(() => {
    if (!operatorSession) return;
    if (window.location.search.includes('operator=1')) window.history.replaceState({}, '', window.location.pathname);
    if (operatorMode) loadLiveBookings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [operatorSession?.access_token, operatorMode]);

  const handleOperatorSignOut = async () => {
    await signOutOperator();
    setBookings([]);
    setOperatorMode(false);
  };

  const totalRevenue = useMemo(() => bookings.reduce((sum, b) => sum + b.totalAmount, 0), [bookings]);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#142324] flex flex-col justify-between">
      <header className="bg-[#FAF8F5]/95 border-b border-[#E7E2D8] sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <button type="button" onClick={() => setOperatorMode(false)} className="flex items-center gap-3 text-left cursor-pointer">
            <div className="w-9 h-9 rounded-full bg-[#0F3D3E] text-[#FAF8F5] flex items-center justify-center">
              <IconCompass className="w-5 h-5" />
            </div>
            <div>
              <span className="font-display font-bold text-xl tracking-tight text-[#0F3D3E] block leading-none">{config.brandName}</span>
              <span className="text-[11px] font-medium text-[#6E675F] block mt-0.5">{t.locationSub}</span>
            </div>
          </button>

          <div className="flex items-center gap-2.5">
            {operatorMode && operatorSession && (
              <button
                type="button"
                onClick={handleOperatorSignOut}
                className="px-3 py-1.5 rounded-full border-2 border-[#D8D1C5] text-[#142324] text-xs font-bold cursor-pointer hover:border-[#0F3D3E]"
              >
                Sign out
              </button>
            )}
            {operatorMode && (
              <button
                type="button"
                onClick={() => setOperatorMode(false)}
                className="px-3 py-1.5 rounded-full bg-[#D95D39] text-white text-xs font-bold cursor-pointer"
              >
                {t.exitOperator}
              </button>
            )}
            <div className="inline-flex items-center bg-white border-2 border-[#E7E2D8] rounded-full p-0.5">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${lang === 'en' ? 'bg-[#0F3D3E] text-white' : 'text-[#6E675F]'}`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('es')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${lang === 'es' ? 'bg-[#D95D39] text-white' : 'text-[#6E675F]'}`}
              >
                ES
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-10">
        {!operatorMode ? (
          <div className="space-y-6">
            <div className="max-w-2xl space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#D95D39]">
                <IconCompass className="w-3.5 h-3.5" />
                <span>{t.heroEyebrow}</span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#0F3D3E] leading-[1.12]">{t.heroTitle}</h1>
              <p className="text-sm text-[#5C564E] leading-relaxed">{t.heroSubtitle}</p>
            </div>

            <WheelzBookingWidget
              config={config}
              bookings={bookings}
              onCreateBooking={(b) => setBookings((prev) => [b, ...prev])}
              onOpenWaiverModal={(id) => setActiveWaiverBookingId(id)}
              affiliateId="direct"
              accentColor="#0F3D3E"
              lang={lang}
            />
          </div>
        ) : !operatorSession ? (
          <OperatorSignIn key={signInNotice} notice={signInNotice} />
        ) : (
          <div className="space-y-6">
            <div className="bg-white p-5 rounded-3xl border-2 border-[#0F3D3E]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-widest text-[#D95D39]">Wheelz Back-Office</span>
                <h2 className="font-display text-2xl font-bold text-[#0F3D3E]">Operator Command & Partner Widgets</h2>
              </div>

              <div className="inline-flex bg-[#FAF8F5] p-1 rounded-full border border-[#E7E2D8]">
                <button
                  type="button"
                  onClick={() => setOperatorTab('manifest')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${operatorTab === 'manifest' ? 'bg-[#0F3D3E] text-white' : 'text-[#5C564E]'}`}
                >
                  Manifest ({bookings.length})
                </button>
                <button
                  type="button"
                  onClick={() => setOperatorTab('params')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${operatorTab === 'params' ? 'bg-[#0F3D3E] text-white' : 'text-[#5C564E]'}`}
                >
                  Pricing & Templates
                </button>
                <button
                  type="button"
                  onClick={() => setOperatorTab('embed')}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer ${operatorTab === 'embed' ? 'bg-[#0F3D3E] text-white' : 'text-[#5C564E]'}`}
                >
                  Partner Widget
                </button>
              </div>
            </div>

            {operatorTab === 'manifest' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#6E675F]">
                  <span>
                    Live paid bookings • signed in as <strong className="text-[#142324]">{operatorSession.user?.email}</strong>
                    {liveStatus.loadedAt && ` • updated ${liveStatus.loadedAt.toLocaleTimeString()}`}
                  </span>
                  <button
                    type="button"
                    onClick={loadLiveBookings}
                    disabled={liveStatus.loading}
                    className="px-3 py-1 rounded-full border border-[#D8D1C5] bg-white font-bold text-[#0F3D3E] hover:border-[#0F3D3E] disabled:opacity-50 cursor-pointer"
                  >
                    {liveStatus.loading ? 'Refreshing…' : 'Refresh'}
                  </button>
                </div>
                {liveStatus.error && (
                  <div className="p-3 rounded-xl bg-[#FDF2EE] border-2 border-[#D95D39] text-xs font-bold text-[#9B3B21]">{liveStatus.error}</div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div className="bg-white p-4 rounded-2xl border-2 border-[#0F3D3E]/20">
                    <div className="text-[11px] font-bold uppercase text-[#6E675F]">Total Bookings</div>
                    <div className="font-display text-2xl font-bold text-[#0F3D3E] tabular-nums mt-1">{bookings.length}</div>
                  </div>
                  <div className="bg-white p-4 rounded-2xl border-2 border-[#2A7B6F]/30">
                    <div className="text-[11px] font-bold uppercase text-[#6E675F]">Gross Revenue</div>
                    <div className="font-display text-2xl font-bold text-[#2A7B6F] tabular-nums mt-1">${totalRevenue.toFixed(2)}</div>
                  </div>
                  <div className="col-span-2 sm:col-span-1 bg-white p-4 rounded-2xl border-2 border-[#D95D39]/30">
                    <div className="text-[11px] font-bold uppercase text-[#6E675F]">Waivers Signed</div>
                    <div className="font-display text-2xl font-bold text-[#D95D39] tabular-nums mt-1">
                      {bookings.filter((b) => Boolean(b.waiverRecord)).length} / {bookings.length}
                    </div>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {bookings.map((b) => {
                    const wr = b.waiverRecord;
                    return (
                      <div key={b.id} className="bg-white p-4 rounded-2xl border-2 border-[#E7E2D8] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#FAF8F5] border border-[#E7E2D8]">{b.id}</span>
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FDF2EE] text-[#D95D39]">{b.affiliateId}</span>
                            {b.cardLast4 && (
                              <span className="text-[11px] font-mono font-bold px-2.5 py-0.5 rounded-full bg-[#FAF8F5] text-[#142324] border border-[#D8D1C5]">
                                •••• {b.cardLast4}
                              </span>
                            )}
                            {wr ? (
                              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#F2F7F6] text-[#0F3D3E] border border-[#C8DEDB]">
                                Waiver & ID ({wr.waiverVersion})
                              </span>
                            ) : (
                              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#FAF8F5] text-[#6E675F] border border-[#E7E2D8]">
                                Pending ID & Waiver
                              </span>
                            )}
                            {wr?.dockVerified && (
                              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#2A7B6F] text-white">
                                Dock Verified
                              </span>
                            )}
                          </div>
                          <div className="font-bold text-sm">{b.guestName} <span className="font-normal text-xs text-[#6E675F]">({b.guestEmail})</span></div>
                          <div className="text-xs text-[#5C564E] tabular-nums"><strong>{b.title}</strong> • {b.scheduleSummary} • Qty: {b.quantity}</div>
                        </div>

                        <div className="flex flex-wrap sm:flex-col items-end justify-between gap-2 shrink-0">
                          <div className="font-display text-lg font-bold text-[#0F3D3E] tabular-nums">${b.totalAmount.toFixed(2)}</div>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setActiveWaiverBookingId(b.id)}
                              className="px-3 py-1.5 rounded-full border border-[#D8D1C5] bg-[#FAF8F5] hover:border-[#0F3D3E] text-[11px] font-bold text-[#142324] cursor-pointer"
                            >
                              {wr ? 'View ID & Waiver' : 'Capture ID & Waiver'}
                            </button>
                            {wr && (
                              <button
                                type="button"
                                onClick={() => handleToggleDockVerify(b.id)}
                                className={`px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer ${
                                  wr.dockVerified ? 'bg-[#F2F7F6] text-[#0F3D3E] border border-[#C8DEDB]' : 'bg-[#0F3D3E] text-white'
                                }`}
                              >
                                {wr.dockVerified ? 'Unverify' : 'Verify ID at Dock'}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {operatorTab === 'params' && (
              <div className="bg-white p-6 rounded-3xl border-2 border-[#E7E2D8] space-y-6">
                <form onSubmit={handleCreateOfferingFromTemplate} className="p-5 rounded-2xl bg-[#FAF8F5] border-2 border-[#0F3D3E]/25 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-widest text-[#D95D39]">Catalog Template Engine</span>
                      <h3 className="font-display text-base font-bold text-[#0F3D3E]">+ Launch New Experience from Template</h3>
                    </div>
                    {templateAddedBanner && (
                      <span className="text-xs font-bold text-[#2A7B6F] bg-[#F2F7F6] border border-[#C8DEDB] px-3 py-1 rounded-full">
                        {templateAddedBanner}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {TEMPLATE_PRESETS.map((preset) => {
                      const active = newTemplateType === preset.type;
                      return (
                        <button
                          key={preset.type}
                          type="button"
                          onClick={() => setNewTemplateType(preset.type)}
                          className={`p-3 rounded-xl border-2 text-left cursor-pointer ${
                            active ? 'border-[#D95D39] bg-[#0F3D3E] text-white' : 'border-[#D8D1C5] bg-white text-[#142324]'
                          }`}
                        >
                          <div className="text-xs font-bold">{preset.label}</div>
                          <div className={`text-[10px] mt-0.5 ${active ? 'text-[#D7E6E5]' : 'text-[#6E675F]'}`}>{preset.examples}</div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-6">
                      <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Offering Title (EN) *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Guided Jet Ski Bay Tour or Museum Pass"
                        value={newTitleEn}
                        onChange={(e) => setNewTitleEn(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs font-semibold"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Description / Highlight</label>
                      <input
                        type="text"
                        placeholder="What is included"
                        value={newHighlightEn}
                        onChange={(e) => setNewHighlightEn(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs"
                      />
                    </div>
                    {newTemplateType !== 'duration_rental' ? (
                      <>
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Price / Guest ($)</label>
                          <input type="number" step="0.5" min="0" value={newBasePrice} onChange={(e) => setNewBasePrice(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs font-bold tabular-nums" />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Capacity / Cap</label>
                          <input type="number" min="1" value={newCapacity} onChange={(e) => setNewCapacity(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs font-bold tabular-nums" />
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="sm:col-span-2">
                          <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Hourly ($)</label>
                          <input type="number" min="0" value={newHourlyRate} onChange={(e) => setNewHourlyRate(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs font-bold tabular-nums" />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Day 1 / 24h ($)</label>
                          <input type="number" min="0" value={newDay1Rate} onChange={(e) => setNewDay1Rate(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs font-bold tabular-nums" />
                        </div>
                        <div className="sm:col-span-3">
                          <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Extra Day ($)</label>
                          <input type="number" min="0" value={newExtraDayRate} onChange={(e) => setNewExtraDayRate(e.target.value)} className="w-full px-2.5 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs font-bold tabular-nums" />
                        </div>
                      </>
                    )}
                    <div className="sm:col-span-4 flex items-end">
                      <button type="submit" className="w-full py-2.5 px-4 rounded-xl bg-[#0F3D3E] text-white font-bold text-xs cursor-pointer">
                        + Publish to Storefront
                      </button>
                    </div>
                  </div>

                  <MultiFeeEditor fees={newFees} onChangeFees={setNewFees} />
                </form>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {config.offerings.map((item, idx) => (
                    <div key={item.id} className="p-4 rounded-2xl bg-[#FAF8F5] border-2 border-[#E7E2D8] space-y-3.5 flex flex-col justify-between">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-display font-bold text-sm text-[#0F3D3E]">{item.titleEn}</div>
                            <div className="text-[11px] text-[#6E675F]">{item.titleEs}</div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-white border border-[#E7E2D8] text-[#6E675F]">
                              {item.type}
                            </span>
                            {config.offerings.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteOffering(item.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FDF2EE] hover:bg-[#9B3B21] text-[#9B3B21] hover:text-white border border-[#F3C8B8] text-[10px] font-bold transition-colors cursor-pointer"
                                aria-label={`Delete ${item.titleEn}`}
                              >
                                <IconTrash />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Description (EN)</label>
                          <textarea
                            rows={2}
                            value={item.highlightEn || ''}
                            onChange={(e) => {
                              const updated = [...config.offerings];
                              updated[idx] = { ...item, highlightEn: e.target.value };
                              setConfig({ ...config, offerings: updated });
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs text-[#142324]"
                          />
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Descripción (ES)</label>
                          <textarea
                            rows={2}
                            value={item.highlightEs || ''}
                            onChange={(e) => {
                              const updated = [...config.offerings];
                              updated[idx] = { ...item, highlightEs: e.target.value };
                              setConfig({ ...config, offerings: updated });
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs text-[#142324]"
                          />
                        </div>

                        {item.type !== 'duration_rental' ? (
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Price / Guest ($)</label>
                              <input
                                type="number"
                                step="0.5"
                                min="0"
                                value={item.pricePerGuest}
                                onChange={(e) => {
                                  const updated = [...config.offerings];
                                  updated[idx] = { ...item, pricePerGuest: Math.max(0, Number(e.target.value)) };
                                  setConfig({ ...config, offerings: updated });
                                }}
                                className="w-full px-3 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs font-bold tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">
                                {item.type === 'open_day_pass' ? 'Daily Cap' : 'Spots / Slot'}
                              </label>
                              <input
                                type="number"
                                min="1"
                                value={item.maxCapacityPerSlot}
                                onChange={(e) => {
                                  const updated = [...config.offerings];
                                  updated[idx] = { ...item, maxCapacityPerSlot: Math.max(1, Number(e.target.value)) };
                                  setConfig({ ...config, offerings: updated });
                                }}
                                className="w-full px-3 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs font-bold tabular-nums"
                              />
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Hourly ($)</label>
                              <input
                                type="number"
                                min="0"
                                value={item.hourlyRate}
                                onChange={(e) => {
                                  const updated = [...config.offerings];
                                  updated[idx] = { ...item, hourlyRate: Math.max(0, Number(e.target.value)) };
                                  setConfig({ ...config, offerings: updated });
                                }}
                                className="w-full px-2.5 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs font-bold tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Day 1 ($)</label>
                              <input
                                type="number"
                                min="0"
                                value={item.firstDayRate}
                                onChange={(e) => {
                                  const updated = [...config.offerings];
                                  updated[idx] = { ...item, firstDayRate: Math.max(0, Number(e.target.value)) };
                                  setConfig({ ...config, offerings: updated });
                                }}
                                className="w-full px-2.5 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs font-bold tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold uppercase text-[#6E675F] mb-1">Extra Day ($)</label>
                              <input
                                type="number"
                                min="0"
                                value={item.additionalDayRate}
                                onChange={(e) => {
                                  const updated = [...config.offerings];
                                  updated[idx] = { ...item, additionalDayRate: Math.max(0, Number(e.target.value)) };
                                  setConfig({ ...config, offerings: updated });
                                }}
                                className="w-full px-2.5 py-2 rounded-xl border border-[#D8D1C5] bg-white text-xs font-bold tabular-nums"
                              />
                            </div>
                          </div>
                        )}
                      </div>

                      <MultiFeeEditor
                        fees={item.fees || []}
                        onChangeFees={(nextFees) => {
                          const updated = [...config.offerings];
                          updated[idx] = { ...item, fees: nextFees };
                          setConfig({ ...config, offerings: updated });
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {operatorTab === 'embed' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-5 bg-white p-5 rounded-3xl border-2 border-[#E7E2D8] space-y-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-[#0F3D3E]">Embed on Partner Sites</h3>
                    <p className="text-xs text-[#5C564E] mt-1">Deploy across <strong>descubrecatano.com</strong> and <strong>descubreosj.com</strong>.</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {['descubre-catano', 'descubre-osj'].map((slug) => (
                      <button
                        key={slug}
                        type="button"
                        onClick={() => setAffiliateSlug(slug)}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-mono font-bold border-2 cursor-pointer ${
                          affiliateSlug === slug ? 'bg-[#0F3D3E] text-white border-[#D95D39]' : 'bg-[#FAF8F5] text-[#142324] border-[#E7E2D8]'
                        }`}
                      >
                        {slug}
                      </button>
                    ))}
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Affiliate ID</label>
                    <input
                      type="text"
                      value={affiliateSlug}
                      onChange={(e) => setAffiliateSlug(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#D8D1C5] text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Display Mode</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEmbedMode('inline')}
                        className={`py-2 px-3 rounded-xl border-2 text-xs font-bold cursor-pointer ${
                          embedMode === 'inline' ? 'border-[#D95D39] bg-[#0F3D3E] text-white' : 'border-[#E7E2D8] text-[#5C564E]'
                        }`}
                      >
                        Inline
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmbedMode('modal')}
                        className={`py-2 px-3 rounded-xl border-2 text-xs font-bold cursor-pointer ${
                          embedMode === 'modal' ? 'border-[#D95D39] bg-[#0F3D3E] text-white' : 'border-[#E7E2D8] text-[#5C564E]'
                        }`}
                      >
                        Modal
                      </button>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold mb-1">Accent Color</label>
                    <div className="flex items-center gap-2">
                      {['#0F3D3E', '#D95D39', '#1E4E5F', '#2C3639'].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => setWidgetAccent(hex)}
                          className={`w-7 h-7 rounded-full border-2 cursor-pointer ${
                            widgetAccent === hex ? 'border-[#D95D39] ring-2 ring-[#D95D39]/30 scale-110' : 'border-transparent'
                          }`}
                          style={{ backgroundColor: hex }}
                          aria-label={`Select accent color ${hex}`}
                        />
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold">HTML Snippet</span>
                      <button type="button" onClick={handleCopySnippet} className="text-xs font-bold text-[#0F3D3E] flex items-center gap-1 cursor-pointer">
                        {copiedCode ? <><IconCheck /> Copied</> : <><IconCopy /> Copy</>}
                      </button>
                    </div>
                    <pre className="bg-[#142324] text-[#FAF8F5] p-3.5 rounded-2xl text-[11px] font-mono overflow-x-auto">{embedSnippet}</pre>
                  </div>
                </div>

                <div className="lg:col-span-7 bg-white rounded-3xl border-2 border-[#E7E2D8] p-5 space-y-3">
                  <div className="text-xs font-bold text-[#D95D39] uppercase tracking-wider">
                    Live Embed Preview ({affiliateSlug} • {embedMode})
                  </div>
                  <WheelzBookingWidget
                    config={config}
                    bookings={bookings}
                    onCreateBooking={(b) => setBookings((prev) => [b, ...prev])}
                    onOpenWaiverModal={(id) => setActiveWaiverBookingId(id)}
                    affiliateId={affiliateSlug || 'descubre-catano'}
                    accentColor={widgetAccent}
                    lang={lang}
                    compact
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-[#E7E2D8] bg-[#FAF8F5] py-6 mt-10">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#7A7469]">
          <div>© {new Date().getFullYear()} {config.brandName} • {t.locationSub}</div>
          <button
            type="button"
            onClick={() => setOperatorMode((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[#7A7469] hover:text-[#0F3D3E] cursor-pointer"
          >
            <IconLock />
            <span>{operatorMode ? t.exitOperator : t.operatorPortal}</span>
          </button>
        </div>
      </footer>

      {activeWaiverBooking && (
        <WaiverIdModal
          booking={activeWaiverBooking}
          lang={lang}
          onClose={() => setActiveWaiverBookingId(null)}
          onSaveWaiver={handleSaveWaiver}
        />
      )}
    </div>
  );
}