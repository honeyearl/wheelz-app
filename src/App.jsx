import React, { useState, useMemo, useEffect, useRef } from 'react';
import { loadStripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js';
import QRCode from 'qrcode';
import { DEFAULT_OFFERINGS, describeCatalogChanges, slugOf, statusOf } from '../shared/catalog.js';
import { rentalPrice, rentalRates, rentalHeadline, promoDiscount, promoFor, describePromo, feesFor, feeLabel, moneyBack, jumpSeatTotal } from '../shared/pricing.js';
import { DAILY_LAUNCH_TIMES, DEFAULT_LOCATIONS, RENTAL_HOURS, dateOf, isRentalTime, nextPickup, nowWall, pickupTimes, placesOf, scootersFrom, timeOf, PAGES, MOVED, timesFor, wallMs } from '../shared/schedule.js';
import { scootersAt, unitsLeft, jumpSeatsLeft, usesOf } from '../shared/capacity.js';
import { useOperatorSession, requestOperatorLink, signOutOperator } from './operatorAuth.js';
import { fetchCatalog, fetchPortal, portalAction, checkCode, fetchCart } from './api.js';
import { captureReferral, savedReferral } from './referral.js';
import { captureSource, savedSource } from './source.js';
import { readPlan, dropFromPlan } from './plan.js';
import { trackBooking } from './analytics.js';
import OfferingIntro from './OfferingIntro.jsx';
import { onDemand } from './onDemand.js';
import { DayManifest, WeekManifest, addDays, weekStart, dayLabel, bookedAt, prDate, bookingsBetween, formatPhone, collectedOf, isCompleted } from './Manifests.jsx';

// The Operator Portal's screens are one file of their own, fetched when the portal opens instead of with the booking page.
// Until it arrives, each of them draws nothing.
const loadOperatorPanels = onDemand(() => import('./operatorPanels.js'));
const Nothing = () => null;
const STATUS_LABELS = { draft: 'Draft', waitlist: 'Waitlist', archived: 'Archived' };
const NO_PANELS = Object.fromEntries(
  ['CodesPanel', 'ReportsPanel', 'CartsPanel', 'FleetPanel', 'LocationsPanel', 'ReturnPanel', 'ScannerModal', 'TeamPanel', 'EmailsPanel', 'TransferModal', 'CancelBookingModal', 'PlaceSettings', 'RentalRatesEditor', 'ServiceSettings', 'TimesEditor', 'ListingSettings'].map((name) => [name, Nothing])
);

import { WaiverSignModal, WaiverReviewModal } from './WaiverModals.jsx';

// ?ref=CODE partner links and ?qr=CODE printed signs, before anything reads the URL
captureReferral();
captureSource();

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

function IconLock({ className = 'w-3.5 h-3.5' }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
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
    heroTitle: 'Ride the bayfront & cobblestone streets on a Segway C80 e-moped.',
    heroSubtitle:
      'Guided electric scooter tours departing daily, or ride at your own pace with an hourly or multi-day scooter rental.',
    howLong: 'How long?',
    hoursOpt: (h) => (h === 1 ? '1 hour' : `${h} hours`),
    customOpt: 'Custom',
    perDay: '/extra day',
    returnBy: 'Return by',
    rideNow: 'Ride now',
    pickupAt: 'Pickup',
    bookNow: 'Book now',
    available: 'available',
    unitsTitle: 'Scooters',
    noTimes: 'No departures left on this date.',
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
    checkoutCta: 'Reserve & Checkout',
    backToSchedule: 'Back to schedule',
    expressBadge: 'Stripe Checkout',
    fullName: 'Full Name',
    emailLabel: 'Email (Boarding Pass & Receipt)',
    phoneLabel: 'Mobile (SMS / WhatsApp / RCS Alert)',
    codeLabel: 'Code (optional)',
    promoApply: 'Apply',
    promoRemove: 'Remove',
    promoOk: (text) => `${text} applied`,
    discount: 'Promo',
    payByCard: 'Pay now',
    payByCardSub: 'Card, Apple Pay, Google Pay',
    payByCash: 'Cash at check-in',
    payByCashSub: 'Reserve now, pay at the dock',
    reserveCash: 'Reserve, pay cash at check-in',
    reserving: 'Reserving…',
    cashPhoneNeeded: 'Please add a mobile number so we can reach you about your cash booking.',
    cashDueNote: (amt) => `Please bring ${amt} in cash to check-in. You will get a receipt by email once paid.`,
    partnerOk: (name) => `Referred by ${name}`,
    paymentMethod: 'Payment Method',
    payButton: 'Complete Reservation',
    lateCardConsent: 'By paying, you authorize WHEELZ to save this card and charge it for any late return time not covered by your deposit, at your booking’s rate in 15-minute increments, plus IVU.',
    trustNote: 'Free rescheduling up to 24h prior • Guided electric scooter & safety briefing included',
    confirmedBadge: 'Boarding Pass Issued',
    confirmedTitle: 'You’re locked in,',
    passSentTo: 'Boarding pass dispatch status for',
    bookAnother: 'Book Another Experience',
    operatorPortal: 'Operator Portal',
    exitOperator: 'Return to Customer Storefront',
    baseSubtotal: 'Experience Subtotal',
    refundableTag: 'Refundable',
    jumpSeat: 'Jump seat',
    nonRefundableTag: 'Non-Refundable',
    totalLabel: 'Grand Total',
    completeWaiverCta: 'Complete ID & Safety Waiver',
    waiverDoneBadge: 'ID & Waiver Completed'
  },
  es: {
    locationSub: 'Cataño • Viejo San Juan',
    heroEyebrow: 'Rutas Costeras en la Bahía de San Juan',
    heroTitle: 'Recorre el malecón y las calles adoquinadas en un e-moped Segway C80.',
    heroSubtitle:
      'Tours guiados en scooter eléctrico con salidas diarias, o alquila un scooter por hora o varios días.',
    howLong: '¿Cuánto tiempo?',
    hoursOpt: (h) => (h === 1 ? '1 hora' : `${h} horas`),
    customOpt: 'Otro',
    perDay: '/día adicional',
    returnBy: 'Devolver antes de',
    rideNow: 'Sal ahora',
    pickupAt: 'Recogido',
    bookNow: 'Reservar',
    available: 'disponibles',
    unitsTitle: 'Scooters',
    noTimes: 'No quedan salidas en esta fecha.',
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
    checkoutCta: 'Reservar y Pagar',
    backToSchedule: 'Volver al calendario',
    expressBadge: 'Pago con Stripe',
    fullName: 'Nombre Completo',
    emailLabel: 'Correo Electrónico (Pase de Abordar)',
    phoneLabel: 'Teléfono Móvil (Alertas)',
    codeLabel: 'Código (opcional)',
    promoApply: 'Aplicar',
    promoRemove: 'Quitar',
    promoOk: () => 'Descuento aplicado',
    promoBad: 'Este código no es válido o ya venció.',
    promoNotHere: 'Este código no aplica a esta selección.',
    discount: 'Promoción',
    payByCard: 'Pagar ahora',
    payByCardSub: 'Tarjeta, Apple Pay, Google Pay',
    payByCash: 'Efectivo al llegar',
    payByCashSub: 'Reserve ahora, pague en el muelle',
    reserveCash: 'Reservar, pagar en efectivo al llegar',
    reserving: 'Reservando…',
    cashPhoneNeeded: 'Añada un número móvil para poder contactarle sobre su reserva en efectivo.',
    cashDueNote: (amt) => `Traiga ${amt} en efectivo al check-in. Recibirá un recibo por email al pagar.`,
    partnerOk: (name) => `Referido por ${name}`,
    paymentMethod: 'Método de Pago',
    payButton: 'Confirmar y Pagar',
    lateCardConsent: 'Al pagar, autorizas a WHEELZ a guardar esta tarjeta y cargarle el tiempo de devolución tardía que tu depósito no cubra, a la tarifa de tu reserva en incrementos de 15 minutos, más IVU.',
    trustNote: 'Reprogramación gratis hasta 24h antes • Scooter eléctrico guiado y orientación de seguridad incluidos',
    confirmedBadge: 'Pase de Abordar Emitido',
    confirmedTitle: '¡Todo listo,',
    passSentTo: 'Estado de envío del pase para',
    bookAnother: 'Reservar Otra Experiencia',
    operatorPortal: 'Portal de Operador',
    exitOperator: 'Volver a Vista de Cliente',
    baseSubtotal: 'Subtotal de Experiencia',
    refundableTag: 'Reembolsable',
    jumpSeat: 'Asiento auxiliar',
    nonRefundableTag: 'No Reembolsable',
    totalLabel: 'Total a Pagar',
    completeWaiverCta: 'Completar ID y Relevo de Seguridad',
    waiverDoneBadge: 'ID y Relevo Completados'
  }
};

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
  offerings: DEFAULT_OFFERINGS
};

const TEMPLATE_PRESETS = [
  {
    type: 'fixed_slot_activity',
    label: 'Fixed-Slot Activity',
    examples: 'Guided Jet Ski Tour, Kayak, Scooter Tour',
    defaultDuration: '90 mins',
    badgeEn: 'Guided Experience',
    badgeEs: 'Experiencia Guiada',
    visualGradient: '#FEC008',
    tagPattern: 'GUIDED SLOT'
  },
  {
    type: 'multi_leg_bundle',
    label: 'Multi-Leg Bundle',
    examples: 'Scooter Tour + Museum Entry, Ferry Combo',
    defaultDuration: '3.5 hours',
    badgeEn: 'Combo Bundle',
    badgeEs: 'Paquete Combinado',
    visualGradient: '#F96015',
    tagPattern: 'MULTI-LEG BUNDLE'
  },
  {
    type: 'duration_rental',
    label: 'Duration Rental',
    examples: 'Scooters, E-Bikes, Jet Ski Rentals',
    defaultDuration: 'Hourly or Multi-Day',
    badgeEn: 'Self-Guided Rental',
    badgeEs: 'Alquiler Libre',
    visualGradient: '#3D3D40',
    tagPattern: 'TIMED RENTAL'
  },
  {
    type: 'open_day_pass',
    label: 'Open Day Pass',
    examples: 'Museum Visits, Cultural Centers, Audio Tours',
    defaultDuration: 'Flexible Day Entry',
    badgeEn: 'Anytime Day Pass',
    badgeEs: 'Pase Diario',
    visualGradient: '#D9251C',
    tagPattern: 'DAY PASS'
  }
];

// wheelz brand: solid card heads (no gradients). Each card gets its own color,
// in order: yellow, orange, plomo, red (then repeats).
const WHEELZ_HEADS = [
  { bg: '#FEC008', fg: '#3D3D40' },
  { bg: '#F96015', fg: '#FFFFFF' },
  { bg: '#3D3D40', fg: '#FFFFFF' },
  { bg: '#D9251C', fg: '#FFFFFF' }
];
function wheelzHead(index = 0) {
  return WHEELZ_HEADS[index % WHEELZ_HEADS.length];
}

const OFFERING_TYPE_LABELS = {
  fixed_slot_activity: 'Guided tour',
  multi_leg_bundle: 'Combo',
  duration_rental: 'Rental',
  open_day_pass: 'Day pass'
};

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

function calculateScooterRentalQuote(offering, pickupDate, pickupTime, dropoffDate, dropoffTime, units) {
  const diffMs = wallMs(dropoffDate, dropoffTime) - wallMs(pickupDate, pickupTime);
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

  const qty = Math.max(1, Number(units || 1));
  const price = rentalPrice(offering, diffMs);
  return {
    isValid: true,
    totalHours,
    price,
    unitPrice: price.unit,
    totalPrice: price.unit * qty,
    tierLabel: { hourly: 'Hourly Rate', package: 'Package', daily: 'Day Rate' }[price.kind],
    breakdown: `${price.text} × ${qty}`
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
      body: JSON.stringify({ ...selection, holds: true, savesCard: true }) // this page can finish a deposit hold, and shows the saved-card consent
    });
  } catch {
    throw new Error('Could not reach the booking server. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.ok) throw new Error(data.error || 'Could not start checkout. Please try again.');
  return data;
}

/** A deposit hold has no charge yet, so the page tells the server; Stripe is asked before the booking is marked paid. */
const reportHold = (bookingId, paymentIntentId) =>
  fetch('/api/bookings', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: { bookingId, paymentIntentId } }) }).catch(() => {});

// ============================================================================
// STRIPE PAYMENT STEP (card, Apple Pay, Google Pay via Stripe Payment Element)
// Card numbers go straight to Stripe — they never touch Wheelz servers.
// ============================================================================
function StripePaymentStep({ session, guestName, guestEmail, accentColor, payLabel, consent, onPaid }) {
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
    if (paymentIntent && ['succeeded', 'processing', 'requires_capture'].includes(paymentIntent.status)) {
      if (paymentIntent.status === 'requires_capture') reportHold(session.bookingId, paymentIntent.id);
      onPaid(paymentIntent);
    } else {
      setError('Payment was not completed. Please try again.');
    }
  };

  return (
    <div className="space-y-3">
      <div className="p-4 rounded-2xl bg-[#F6F6F6] border-2 border-[#FEC008]/40">
        <PaymentElement options={{ layout: 'tabs' }} />
      </div>
      {error && (
        <div className="p-3 rounded-xl bg-[#FDEDEB] border-2 border-[#F96015] text-xs font-bold text-[#D9251C]">{error}</div>
      )}
      {consent && <p className="text-[11px] leading-snug text-[#636368]">{consent}</p>}
      <button
        type="button"
        onClick={handlePay}
        disabled={!stripe || paying}
        className="w-full py-3.5 rounded-full text-white font-bold text-sm shadow-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
        style={{ backgroundColor: '#FEC008', color: '#3D3D40' }}
      >
        {paying ? 'Processing payment…' : payLabel}
      </button>
    </div>
  );
}

// ============================================================================
// CHECK-IN QR (same code as the confirmation email; staff scan it at the dock)
// ============================================================================
function CheckInQr({ bookingId, size = 88 }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    const url = `${window.location.origin}/?operator=1&checkin=${encodeURIComponent(bookingId)}`;
    QRCode.toDataURL(url, { width: size * 3, margin: 1, color: { dark: '#3D3D40', light: '#FFFFFF' } })
      .then(setSrc)
      .catch(() => setSrc(''));
  }, [bookingId, size]);
  if (!src) return null;
  return <img src={src} width={size} height={size} alt={`Check-in QR for ${bookingId}`} className="rounded-lg border border-[#ECECEC] bg-white" />;
}

// ============================================================================
// CALENDAR & QUANTITY COUNTER
// ============================================================================
function BoutiqueDateCalendar({ selectedDate, onSelectDate, today, accentColor = '#FEC008', lang = 'en', getDaySpotCount }) {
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
    <div className="bg-[#F6F6F6] p-4 rounded-2xl border-2 border-[#ECECEC]">
      <div className="flex items-center justify-between mb-3">
        <button
          type="button"
          onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))}
          className="w-8 h-8 rounded-full hover:bg-[#ECECEC] text-[#3D3D40] flex items-center justify-center cursor-pointer"
          aria-label="Previous month"
        >
          <IconChevronLeft />
        </button>
        <span className="text-xs font-bold tracking-wide uppercase text-[#3D3D40]">
          {viewMonth.toLocaleDateString(lang === 'es' ? 'es-PR' : 'en-US', { month: 'long', year: 'numeric' })}
        </span>
        <button
          type="button"
          onClick={() => setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))}
          className="w-8 h-8 rounded-full hover:bg-[#ECECEC] text-[#3D3D40] flex items-center justify-center cursor-pointer"
          aria-label="Next month"
        >
          <IconChevronRight />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold uppercase tracking-wider text-[#636368] mb-1.5">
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
                  ? 'text-[#B8B8BC] cursor-not-allowed'
                  : isSelected
                  ? 'text-[#3D3D40] font-bold shadow-sm cursor-pointer ring-2 ring-offset-1'
                  : 'bg-white text-[#3D3D40] hover:border-[#FEC008] border border-[#ECECEC] cursor-pointer'
              }`}
              style={
                isSelected && !disabled
                  ? { backgroundColor: accentColor, borderColor: accentColor, '--tw-ring-color': accentColor }
                  : undefined
              }
            >
              <span>{dateObj.getDate()}</span>
              {!disabled && getDaySpotCount && (
                <span className={`w-1.5 h-1.5 rounded-full mt-0.5 ${isSelected ? 'bg-[#3D3D40]' : spots <= 8 ? 'bg-[#F96015]' : 'bg-[#5F7F16]'}`} />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function BoutiqueQuantityCounter({ label, sublabel, value, max, onChange, accentColor = '#FEC008', min = 1 }) {
  return (
    <div
      className="bg-[#F6F6F6] p-4 rounded-2xl border-2 flex items-center justify-between"
      style={{ borderColor: `${accentColor}40` }}
    >
      <div>
        <div className="text-xs font-bold uppercase tracking-[0.12em] text-[#636368]">{label}</div>
        <div className="text-xs text-[#636368] tabular-nums mt-0.5">{sublabel}</div>
      </div>
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          className="w-9 h-9 rounded-full bg-white border-2 border-[#D9D9DB] font-bold text-[#3D3D40] hover:border-[#FEC008] cursor-pointer"
        >
          −
        </button>
        <span className="font-display font-bold text-lg w-6 text-center tabular-nums text-[#3D3D40]">{value}</span>
        <button
          type="button"
          onClick={() => onChange(Math.min(Math.max(min, max), value + 1))}
          className="w-9 h-9 rounded-full bg-white border-2 border-[#D9D9DB] font-bold text-[#3D3D40] hover:border-[#FEC008] cursor-pointer"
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
  locations,
  busy,
  quickRide = null, // the location, when the page was opened from its own link or QR code
  bookings,
  onCreateBooking,
  onOpenWaiverModal,
  affiliateId = 'direct',
  accentColor = '#FEC008',
  lang = 'en',
  compact = false,
  resume = null, // a saved cart opened from the reminder email
  shown = null // the experiences to choose from, when the page is about one of them (/<slug>) or a plan (/plan)
}) {
  const t = I18N[lang] || I18N.en;

  const today = useMemo(() => {
    const [y, m, d] = dateOf(nowWall()).split('-').map(Number); // today in Puerto Rico
    return new Date(y, m - 1, d);
  }, []);
  const todayKey = useMemo(() => formatDateKey(today), [today]);

  // Dates that passed since the cart was saved move to today
  const saved = (date) => (date && date >= todayKey ? date : todayKey);
  const resumeOk = Boolean(resume && config.offerings.some((o) => o.id === resume.offeringId));
  const ahead = (date, time) => Boolean(date && time) && wallMs(date, time) > nowWall();
  // A saved cart whose time has passed starts at the schedule instead of checkout
  const resumeFresh = resumeOk && (resume.leg1Date
    ? ahead(resume.leg1Date, resume.leg1Time) && ahead(resume.leg2Date, resume.leg2Time)
    : resume.time && resume.time !== 'Anytime' ? ahead(resume.date, resume.time) : resume.date >= todayKey);
  const savedRental = resumeFresh && resume.dropoffDate && isRentalTime(resume.time) ? resume : null;

  const cards = shown || config.offerings;
  const [selectedOfferingId, setSelectedOfferingId] = useState(resumeOk ? resume.offeringId : cards[0]?.id || 'tour-catano');

  useEffect(() => {
    if (!cards.some((o) => o.id === selectedOfferingId)) {
      setSelectedOfferingId(cards[0]?.id || '');
    }
  }, [cards, selectedOfferingId]);

  const [singleDate, setSingleDate] = useState(saved(resume?.date));
  const [singleTime, setSingleTime] = useState(resume?.time || DAILY_LAUNCH_TIMES[0]);
  const [passDate, setPassDate] = useState(saved(resume?.date));
  const [leg1Date, setLeg1Date] = useState(saved(resume?.leg1Date));
  const [leg1Time, setLeg1Time] = useState(resume?.leg1Time || '10:00 AM');
  const [leg2Date, setLeg2Date] = useState(saved(resume?.leg2Date));
  const [leg2Time, setLeg2Time] = useState(resume?.leg2Time || '2:00 PM');
  const [hoursPick, setHoursPick] = useState(() => {
    if (!savedRental) return 2;
    const h = (wallMs(resume.dropoffDate, resume.dropoffTime) - wallMs(resume.date, resume.time)) / 3600000;
    return [1, 2, 4, 24].includes(h) ? h : 0;
  }); // 0 = custom return
  const [pickup, setPickup] = useState(() => (savedRental ? { date: resume.date, time: resume.time } : nextPickup(2)));
  const [customReturn, setCustomReturn] = useState(() => (savedRental ? { date: resume.dropoffDate, time: resume.dropoffTime } : null));
  const [quantity, setQuantity] = useState(resume?.quantity || (quickRide ? 1 : 2));
  const [jumpSeatPick, setJumpSeatPick] = useState(resume?.jumpSeats || 0); // scooters booked with a jump seat (second rider)
  const [place, setPlace] = useState(resume?.pickup || ''); // where to pick up, when a rental offers more than one place

  const [step, setStep] = useState(resumeFresh ? 'checkout' : 'select');
  const [guestName, setGuestName] = useState(resume?.guestName || '');
  const [guestEmail, setGuestEmail] = useState(resume?.guestEmail || '');
  const [guestPhone, setGuestPhone] = useState(resume?.guestPhone || '');
  const [codeInput, setCodeInput] = useState(resume?.promoCode || '');
  const [applied, setApplied] = useState(null); // { code, promo, partner } once checked
  const [codeError, setCodeError] = useState('');
  const promo = applied?.promo || null;
  const [refCode] = useState(() => resume?.partnerCode || savedReferral()); // the link that brought them; credited without asking
  // The unpaid checkout this one replaces, so going back to change something never holds seats twice
  const [replaces, setReplaces] = useState(resume ? { id: resume.id, token: resume.token } : null);

  /** Checks a code. `quiet` is for the link's own code: shown only when it takes money off. */
  const applyCode = async (raw = codeInput, quiet = false) => {
    setCodeError('');
    if (!raw.trim()) return;
    try {
      const found = await checkCode(raw.trim());
      if (quiet && !found.promo) return;
      setApplied(found);
      setCodeInput(found.code);
    } catch (err) {
      if (!quiet) setCodeError(t.promoBad || err.message);
    }
  };
  useEffect(() => {
    if (resume?.promoCode) applyCode();
    else if (refCode) applyCode(refCode, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [payMethod, setPayMethod] = useState('card'); // 'card' | 'cash'
  const payCash = payMethod === 'cash' && config.cashEnabled !== false;
  const [paymentSession, setPaymentSession] = useState(null);
  const [returnNotice, setReturnNotice] = useState('');

  // Customers sent to a bank/3-D Secure page come back with ?booking=…&redirect_status=…
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const status = params.get('redirect_status');
    const id = params.get('booking');
    if (!status || !id) return;
    if (status === 'succeeded' && params.get('payment_intent')) reportHold(id, params.get('payment_intent'));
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

  const selectedOffering = cards.find((o) => o.id === selectedOfferingId) || cards[0];
  const getOfferingTitle = (item) => (lang === 'es' ? item.titleEs : item.titleEn);

  const confirmedBooking = useMemo(
    () => bookings.find((b) => b.id === confirmedBookingId) || null,
    [bookings, confirmedBookingId]
  );
  const waiversDone = Boolean(confirmedBooking) && confirmedBooking.waiversSigned >= confirmedBooking.quantity && (confirmedBooking.secondRidersSigned || 0) >= (confirmedBooking.jumpSeats || 0);

  // Same availability rules as the server (shared/capacity.js)
  const taken = useMemo(() => busy.flatMap((b) => usesOf(b, config.offerings)), [busy, config.offerings]);
  const left = (selection) => unitsLeft(selection, { offerings: config.offerings, locations, taken });
  const seatsLeft = (selection) => jumpSeatsLeft(selection, { offerings: config.offerings, locations, taken });
  const places = (selectedOffering?.pickups || []).map((id) => locations.find((l) => l.id === id)).filter(Boolean);
  const placeId = places.some((l) => l.id === place) ? place : '';
  const tourById = (id) => config.offerings.find((o) => o.id === id);
  const getTourSlotRemaining = (tourId, date, time) =>
    ahead(date, time) ? left({ offering_id: tourId, booking_date: date, booking_time: time }) : 0;
  const getDayPassRemaining = (passId, date) => left({ offering_id: passId, booking_date: date, booking_time: 'Anytime' });
  const openTimes = (tourId, date) => timesFor(tourById(tourId)).filter((time) => ahead(date, time));
  const daySpots = (tourId, date) => openTimes(tourId, date).reduce((sum, time) => sum + getTourSlotRemaining(tourId, date, time), 0);

  // Rentals: 1, 2, 4 or 24 hours set the return automatically; custom lets the guest pick it
  const rates = selectedOffering?.type === 'duration_rental' ? rentalRates(selectedOffering) : null;
  const durations = rates?.packages.length ? [...rates.packages.map((p) => p.hours), 24] : rates && !rates.hourly.on ? [24] : [1, 2, 4, 24];
  const hours = hoursPick && !durations.includes(hoursPick) ? durations[0] : hoursPick;
  // Under "Custom": the rate that the fixed choices do not show
  const customHint = !rates ? '' : !rates.packages.length && rates.hourly.on ? rentalHeadline(selectedOffering) : rates.extraDay.on ? `+$${rates.extraDay.rate}${t.perDay}` : '';
  const returnAt = wallMs(pickup.date, pickup.time) + hours * 3600000;
  const pickupDate = pickup.date;
  const pickupTime = pickup.time;
  const { date: dropoffDate, time: dropoffTime } = hours || !customReturn ? { date: dateOf(returnAt), time: timeOf(returnAt, true) } : customReturn;
  const pickupOptions = (date, h, current = '') => {
    const next = nextPickup(h || 2);
    return [...new Set([...pickupTimes(date, h, current), ...(next.date === date ? pickupTimes(date, h, next.time) : [])])].sort((a, b) => parseTimeToMinutes(a) - parseTimeToMinutes(b));
  };
  const changePickup = (date, h = hours) => {
    const options = pickupOptions(date, h, pickup.time);
    const next = options.includes(pickup.time) ? { date, time: pickup.time } : options.length ? { date, time: options[0] } : nextPickup(h || 2);
    setPickup(next);
    if (!h && customReturn && customReturn.date < next.date) setCustomReturn({ ...customReturn, date: next.date });
  };
  const changeHours = (h) => {
    if (!h) setCustomReturn({ date: dropoffDate, time: dropoffTime });
    setHoursPick(h);
    changePickup(pickup.date, h);
  };

  // Keep the chosen departure bookable: skip times that passed, sold out or were removed
  useEffect(() => {
    if (step !== 'select' || !selectedOffering) return;
    const pick = (tourId, date, time, after = 0) => {
      const free = (d, x) => getTourSlotRemaining(tourId, d, x) > 0 && wallMs(d, x) > after;
      if (openTimes(tourId, date).includes(time) && getTourSlotRemaining(tourId, date, time) > 0) return { date, time };
      for (let n = 0; n < 60; n++) {
        const day = dateOf(wallMs(date, '12:00 AM') + n * 86400000);
        const slot = timesFor(tourById(tourId)).find((x) => free(day, x));
        if (slot) return { date: day, time: slot };
      }
      return { date, time };
    };
    if (selectedOffering.type === 'fixed_slot_activity') {
      const next = pick(selectedOffering.id, singleDate, singleTime);
      setSingleDate(next.date);
      setSingleTime(next.time);
    } else if (selectedOffering.type === 'multi_leg_bundle') {
      const one = pick('tour-catano', leg1Date, leg1Time);
      const two = pick('tour-osj', leg2Date, leg2Time, wallMs(one.date, one.time));
      setLeg1Date(one.date);
      setLeg1Time(one.time);
      setLeg2Date(two.date);
      setLeg2Time(two.time);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, selectedOffering, taken, singleDate, singleTime, leg1Date, leg1Time, leg2Date, leg2Time]);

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

    const taxable = selectedOffering?.taxable !== false;
    const t1Rate = taxable && config.tax1?.enabled ? Number(config.tax1.ratePercent || 0) : 0;
    const t2Rate = taxable && config.tax2?.enabled ? Number(config.tax2.ratePercent || 0) : 0;
    const combinedTaxRate = Number((t1Rate + t2Rate).toFixed(3));

    const activeFees = feesFor(selectedOffering, quantity);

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
    let jumpSeatsFree = 0;

    if (selectedOffering.type === 'fixed_slot_activity') {
      const spots = getTourSlotRemaining(selectedOffering.id, singleDate, singleTime);
      jumpSeatsFree = seatsLeft({ offering_id: selectedOffering.id, booking_date: singleDate, booking_time: singleTime });
      baseSubtotal = Number((selectedOffering.pricePerGuest * quantity).toFixed(2));
      canProceed = spots >= quantity && quantity >= 1;
      maxAllowed = spots;
      scheduleLine = `${formatDisplayDate(singleDate, lang)} • ${singleTime}`;
      subLine = `${quantity} × $${selectedOffering.pricePerGuest}`;
    } else if (selectedOffering.type === 'open_day_pass') {
      const spots = getDayPassRemaining(selectedOffering.id, passDate);
      baseSubtotal = Number((selectedOffering.pricePerGuest * quantity).toFixed(2));
      canProceed = spots >= quantity && quantity >= 1;
      maxAllowed = spots;
      scheduleLine = `${formatDisplayDate(passDate, lang)} • ${lang === 'es' ? 'Entrada Flexible' : 'Anytime Day Entry'}`;
      subLine = `${quantity} × $${selectedOffering.pricePerGuest}`;
    } else if (selectedOffering.type === 'multi_leg_bundle') {
      const leg1Spots = getTourSlotRemaining('tour-catano', leg1Date, leg1Time);
      const leg2Spots = getTourSlotRemaining('tour-osj', leg2Date, leg2Time);
      const minSpots = Math.min(leg1Spots, leg2Spots);
      sameScheduleWarning = leg1Date === leg2Date && leg1Time === leg2Time;
      baseSubtotal = Number((selectedOffering.pricePerGuest * quantity).toFixed(2));
      canProceed = !sameScheduleWarning && minSpots >= quantity && quantity >= 1;
      maxAllowed = minSpots;
      scheduleLine = `Cataño: ${formatDisplayDate(leg1Date, lang)} (${leg1Time}) + Old San Juan: ${formatDisplayDate(leg2Date, lang)} (${leg2Time})`;
      subLine = `${quantity} × $${selectedOffering.pricePerGuest.toFixed(2)} (${t.ferryIncluded})`;
    } else {
      const rentalPick = { offering_id: selectedOffering.id, booking_date: pickupDate, booking_time: pickupTime, dropoff_date: dropoffDate, dropoff_time: dropoffTime, pickup: placeId };
      const free = left(rentalPick);
      jumpSeatsFree = scooterQuote?.isValid ? seatsLeft(rentalPick) : 0;
      baseSubtotal = Number((scooterQuote?.totalPrice || 0).toFixed(2));
      canProceed = Boolean(scooterQuote?.isValid && free >= quantity && quantity >= 1 && (placeId || !places.length));
      maxAllowed = free;
      scheduleLine = `${formatDisplayDate(pickupDate, lang)} ${pickupTime} → ${formatDisplayDate(dropoffDate, lang)} ${dropoffTime}`;
      subLine = scooterQuote?.breakdown || '';
    }

    // Jump seat add-on: part of the ride price (discounted by codes, taxed like it); same as the server
    const listSubtotal = baseSubtotal;
    const jumpSeatMax = Math.max(0, Math.min(quantity, jumpSeatsFree));
    const jumpSeats = Math.min(jumpSeatPick, jumpSeatMax);
    const jumpSeatAmount = jumpSeatTotal(selectedOffering, jumpSeats);
    baseSubtotal = Number((baseSubtotal + jumpSeatAmount).toFixed(2));

    // Promo codes come off the ride price before taxes, exactly like on the server
    const promoResult = promo ? promoDiscount(promo, { offeringId: selectedOffering.id, subtotal: baseSubtotal, quantity, rental: scooterQuote?.price }) : {};
    const discountAmount = promoResult.amount || 0;
    baseSubtotal = Number((baseSubtotal - discountAmount).toFixed(2));

    // Rounded the way the server rounds, so the total shown is the total charged
    const tax1Amount = Math.round(((baseSubtotal * t1Rate) / 100) * 100) / 100;
    const tax2Amount = Math.round(((baseSubtotal * t2Rate) / 100) * 100) / 100;
    const taxAmount = Number((tax1Amount + tax2Amount).toFixed(2));
    const totalAmount = Number((baseSubtotal + taxAmount + nonRefundableFeeTotal + refundableTotal).toFixed(2));

    return {
      canProceed,
      sameScheduleWarning,
      maxAllowed,
      baseSubtotal,
      listSubtotal,
      jumpSeats,
      jumpSeatMax,
      jumpSeatAmount,
      discountAmount,
      promoProblem: promoResult.error || '',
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
  }, [config.tax1, config.tax2, selectedOffering, singleDate, singleTime, passDate, leg1Date, leg1Time, leg2Date, leg2Time, pickupDate, pickupTime, dropoffDate, dropoffTime, quantity, jumpSeatPick, scooterQuote, taken, locations, lang, t.ferryIncluded, promo, placeId, places.length]);

  useEffect(() => {
    if (step === 'select' && selectionSummary.maxAllowed > 0 && quantity > selectionSummary.maxAllowed) setQuantity(selectionSummary.maxAllowed);
  }, [step, quantity, selectionSummary.maxAllowed]);

  // "Ride now": switched on per rental in Offerings; books that many hours from the next pickup
  const rideNow = cards.find((o) => o.type === 'duration_rental' && o.rideNow > 0 && !(o.pickups || []).length);
  const rideHours = rideNow?.rideNow || 2;
  const ridePickup = nextPickup(rideHours);
  const rideEnd = wallMs(ridePickup.date, ridePickup.time) + rideHours * 3600000;
  const rideLeft = rideNow ? left({ offering_id: rideNow.id, booking_date: ridePickup.date, booking_time: ridePickup.time, dropoff_date: dateOf(rideEnd), dropoff_time: timeOf(rideEnd) }) : 0;
  const ridePlace = rideNow && !quickRide ? locations.find((l) => l.id === scootersFrom(rideNow))?.name : '';
  const startRideNow = () => {
    setSelectedOfferingId(rideNow.id);
    setHoursPick(rideHours);
    setPickup(ridePickup);
    setQuantity(Math.min(quantity, rideLeft));
    setCheckoutError('');
    setStep('checkout');
    trackBooking('booking_start', slugOf(rideNow));
  };

  // Step A: guest details submitted → server prices the booking and returns a Stripe clientSecret
  const handleConfirmCheckout = async (e) => {
    e.preventDefault();
    setCheckoutError('');
    if (!guestName.trim() || !guestEmail.trim() || !selectionSummary.canProceed) return;
    if (payCash && guestPhone.replace(/\D/g, '').length < 7) {
      setCheckoutError(t.cashPhoneNeeded);
      return;
    }
    if (!payCash && !stripePromise) {
      setCheckoutError('Payments are not configured yet (missing VITE_STRIPE_PUBLISHABLE_KEY).');
      return;
    }

    const type = selectedOffering.type;
    const selection = {
      offeringId: selectedOffering.id,
      quantity,
      jumpSeats: selectionSummary.jumpSeats,
      lang,
      affiliateId,
      source: savedSource(),
      code: applied && !selectionSummary.promoProblem ? applied.code : '',
      ref: applied?.partner ? applied.code : refCode,
      replaces,
      paymentMethod: payCash ? 'cash' : 'card',
      guestName: guestName.trim(),
      guestEmail: guestEmail.trim(),
      guestPhone: guestPhone.trim(),
      date: type === 'open_day_pass' ? passDate : singleDate,
      time: singleTime,
      leg1Date, leg1Time, leg2Date, leg2Time,
      pickupDate, pickupTime, dropoffDate, dropoffTime,
      pickup: placeId
    };

    setIsSubmittingPayment(true);
    try {
      const session = await createPaymentSession(selection);
      if (Math.abs(session.totalAmount - selectionSummary.totalAmount) > 0.01) {
        console.warn('Server total differs from on-screen total', session.totalAmount, selectionSummary.totalAmount);
      }
      if (session.paymentMethod === 'cash') finalizeBooking(session, { id: null, status: 'cash_due' });
      else {
        setPaymentSession({ ...session, selection });
        setReplaces({ id: session.bookingId, token: session.waiverToken });
      }
    } catch (err) {
      setCheckoutError(err.message);
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  // Step B: Stripe confirmed the payment → show confirmation (the webhook sends the emails)
  const handlePaymentSucceeded = (paymentIntent) => finalizeBooking(paymentSession, paymentIntent);

  const finalizeBooking = (s, paymentIntent) => {
    const type = selectedOffering.type;
    const finalizedBooking = {
      id: s.bookingId,
      offeringId: selectedOffering.id,
      offeringType: type,
      title: s.title,
      meetingPoint: s.meetingPoint,
      quantity,
      jumpSeats: s.jumpSeats || 0,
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
      paymentMethod: s.paymentMethod || 'card',
      paymentIntentId: paymentIntent.id,
      paymentStatus: paymentIntent.status === 'cash_due' ? 'cash_due' : ['succeeded', 'requires_capture'].includes(paymentIntent.status) ? 'paid' : 'processing',
      waiverToken: s.waiverToken,
      waiversSigned: 0,
      affiliateId,
      emailDispatched: true,
      dispatchChannel: 'Confirmation email on its way',
      dispatchDetail: ''
    };
    onCreateBooking(finalizedBooking);
    trackBooking('booking_completed', slugOf(selectedOffering));
    setConfirmedBookingId(finalizedBooking.id);
    setPaymentSession(null);
    setReplaces(null);
    setApplied(null);
    setCodeInput('');
    setCodeError('');
    setStep('confirmed');
  };

  const formatMoney = (val) =>
    Number.isInteger(val) ? `${config.currency}${val}` : `${config.currency}${val.toFixed(2)}`;

  if (!selectedOffering) return null;

  return (
    <div
      className={`bg-white border-2 shadow-[0_14px_40px_-14px_rgba(61,61,64,0.14)] overflow-hidden ${compact ? 'rounded-2xl' : 'rounded-3xl'}`}
      style={{ borderColor: `${accentColor}45` }}
    >
      {affiliateId !== 'direct' && (
        <div className="px-5 py-3 text-[#3D3D40] flex items-center justify-between text-xs" style={{ backgroundColor: accentColor }}>
          <span className="font-bold tracking-wide">{config.brandName} • {t.locationSub}</span>
          <span className="uppercase tracking-widest text-[10px] bg-black/20 px-2.5 py-0.5 rounded-full font-semibold">{affiliateId}</span>
        </div>
      )}

      {returnNotice && (
        <div className="m-4 p-3 rounded-xl bg-[#F3F8E6] border-2 border-[#5F7F16] text-xs font-bold text-[#3D3D40]">
          {returnNotice}
        </div>
      )}

      {step === 'select' && (
        <div className="p-5 sm:p-7 space-y-6">
          {rideNow && (
            <section aria-label={t.rideNow} className="p-5 rounded-2xl bg-[#FFFBEA] border-2 border-[#FEC008] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="font-display text-xl font-bold">{t.rideNow}</div>
                <div className="text-sm tabular-nums">{t.hoursOpt(rideHours)} • {formatMoney(rentalPrice(rideNow, rideHours * 3600000).unit * Math.max(1, Math.min(quantity, rideLeft)))}</div>
                <div className="text-xs text-[#636368] tabular-nums mt-0.5">
                  {rideLeft > 0 ? `${t.pickupAt} ${ridePlace ? `${ridePlace} • ` : ''}${ridePickup.date === todayKey ? '' : `${formatDisplayDate(ridePickup.date, lang)} `}${ridePickup.time.replace(/^0/, '')}` : t.soldOut}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <button type="button" aria-label="−" onClick={() => setQuantity(Math.max(1, quantity - 1))} className="w-10 h-10 rounded-full bg-white border-2 border-[#D9D9DB] font-bold cursor-pointer">−</button>
                <span className="font-display font-bold text-lg w-6 text-center tabular-nums">{Math.max(1, Math.min(quantity, rideLeft))}</span>
                <button type="button" aria-label="+" onClick={() => setQuantity(Math.max(1, Math.min(rideLeft, quantity + 1)))} className="w-10 h-10 rounded-full bg-white border-2 border-[#D9D9DB] font-bold cursor-pointer">+</button>
                <button type="button" disabled={rideLeft < 1} onClick={startRideNow} className="ml-1 px-6 py-3 rounded-full bg-[#FEC008] font-bold text-sm cursor-pointer disabled:opacity-40">{t.bookNow}</button>
              </div>
            </section>
          )}
          <div>
            <label className="block text-xs font-bold uppercase tracking-[0.14em] text-[#636368] mb-3">
              01 • {t.step1Title}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {cards.map((item, cardIndex) => {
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
                        ? 'border-[#FEC008] ring-4 ring-[#FEC008]/30 bg-[#FFFBEA] shadow-md'
                        : 'border-[#ECECEC] hover:border-[#FEC008] bg-white'
                    }`}
                  >
                    <div className="h-20 px-4 py-3 flex flex-col justify-between" style={{ background: wheelzHead(cardIndex).bg, color: wheelzHead(cardIndex).fg }}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-widest bg-white/25 px-2.5 py-0.5 rounded-full">
                          {lang === 'es' ? item.badgeEs : item.badgeEn}
                        </span>
                        <span className="text-[10px] font-semibold tracking-widest opacity-80">{item.tagPattern}</span>
                      </div>
                      <div className="flex items-end justify-between">
                        <span className="text-xs font-medium opacity-90">{lang === 'es' ? item.durationEs : item.durationEn}</span>
                        <div className="font-display text-xl font-bold tabular-nums leading-none">
                          {item.type === 'duration_rental' ? rentalHeadline(item) : formatMoney(item.pricePerGuest)}
                          {item.type !== 'duration_rental' && (
                            <span className="font-sans text-[11px] font-normal opacity-80 ml-1">{t.perGuest}</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-2.5">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-display font-bold text-[#3D3D40] text-base leading-snug">{getOfferingTitle(item)}</h3>
                          <span
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5 ${
                              active ? 'bg-[#FEC008] border-[#FEC008] text-[#3D3D40]' : 'border-[#CFCFD2]'
                            }`}
                          >
                            {active && <IconCheck />}
                          </span>
                        </div>
                        <p className="text-xs text-[#636368] mt-1 leading-relaxed">{lang === 'es' ? item.highlightEs : item.highlightEn}</p>
                      </div>

                      {visibleFees.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {visibleFees.map((f) => (
                            <span
                              key={f.id}
                              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border tabular-nums ${
                                f.refundable
                                  ? 'text-[#3D3D40] bg-[#F3F8E6] border-[#D9E8B0]'
                                  : 'text-[#D9251C] bg-[#FDEDEB] border-[#F5C2BE]'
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
                <label className="block text-xs font-bold uppercase tracking-[0.14em] text-[#636368] mb-2.5">02 • {t.step2Date}</label>
                <BoutiqueDateCalendar
                  selectedDate={singleDate}
                  onSelectDate={setSingleDate}
                  today={today}
                  accentColor={accentColor}
                  lang={lang}
                  getDaySpotCount={(dateKey) => daySpots(selectedOffering.id, dateKey)
                  }
                />
              </div>
              <div className="md:col-span-5 flex flex-col justify-between space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-[0.14em] text-[#636368] mb-2.5">03 • {t.step3Time}</label>
                  <div className="grid grid-cols-2 gap-2.5">
                    {openTimes(selectedOffering.id, singleDate).map((slot) => {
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
                              ? 'bg-[#F2F2F2] border-[#ECECEC] text-[#B8B8BC] cursor-not-allowed'
                              : active
                              ? 'border-[#FEC008] bg-[#FEC008] text-[#3D3D40] shadow-sm ring-2 ring-[#FEC008]/40 cursor-pointer'
                              : 'bg-white border-[#ECECEC] hover:border-[#FEC008] text-[#3D3D40] cursor-pointer'
                          }`}
                        >
                          <div className="text-sm font-bold tabular-nums">{slot}</div>
                          <div className={`text-[11px] mt-0.5 tabular-nums ${
                            soldOut ? 'text-[#F96015] font-semibold' : active ? 'text-[#3D3D40]/75' : spots <= 3 ? 'text-[#F96015] font-semibold' : 'text-[#5F7F16]'
                          }`}>
                            {soldOut ? t.soldOut : `${spots} ${t.spotsLeft}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {openTimes(selectedOffering.id, singleDate).length === 0 && <div className="text-xs text-[#636368]">{t.noTimes}</div>}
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
              <div className="bg-[#F6F6F6] border-2 border-[#FEC008]/25 rounded-2xl p-3.5 flex items-center gap-3 text-xs text-[#3D3D40]">
                <div className="w-8 h-8 rounded-xl bg-[#FEC008] text-[#3D3D40] flex items-center justify-center shrink-0">
                  <IconShip />
                </div>
                <span>{t.ferryBanner}</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl border-2 border-[#FEC008]/35 bg-white space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#3D3D40]">{t.leg1Title}</span>
                    <span className="text-xs font-semibold text-[#636368]">{formatDisplayDate(leg1Date, lang)}</span>
                  </div>
                  <BoutiqueDateCalendar
                    selectedDate={leg1Date}
                    onSelectDate={(d) => {
                      setLeg1Date(d);
                      if (leg2Date < d) setLeg2Date(d);
                    }}
                    today={today}
                    accentColor="#FEC008"
                    lang={lang}
                    getDaySpotCount={(dateKey) => daySpots('tour-catano', dateKey)
                    }
                  />
                  <div className="grid grid-cols-2 gap-2">
                    {openTimes('tour-catano', leg1Date).map((slot) => {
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
                              ? 'bg-[#F2F2F2] text-[#B8B8BC] cursor-not-allowed'
                              : active
                              ? 'border-[#FEC008] bg-[#FEC008] text-[#3D3D40] font-bold cursor-pointer'
                              : 'bg-white border-[#ECECEC] text-[#3D3D40] cursor-pointer'
                          }`}
                        >
                          <div>{slot}</div>
                          <div className={`text-[10px] ${active ? 'text-[#3D3D40]/75' : 'text-[#5F7F16]'}`}>{spots} {t.spotsLeft}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-4 rounded-2xl border-2 border-[#F96015]/40 bg-white space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-[#F96015]">{t.leg2Title}</span>
                    <span className="text-xs font-semibold text-[#636368]">{formatDisplayDate(leg2Date, lang)}</span>
                  </div>
                  <BoutiqueDateCalendar
                    selectedDate={leg2Date}
                    onSelectDate={setLeg2Date}
                    today={today}
                    accentColor="#F96015"
                    lang={lang}
                    getDaySpotCount={(dateKey) => daySpots('tour-osj', dateKey)
                    }
                  />
                  <div className="grid grid-cols-2 gap-2">
                    {openTimes('tour-osj', leg2Date).map((slot) => {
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
                              ? 'bg-[#F2F2F2] text-[#B8B8BC] cursor-not-allowed'
                              : active
                              ? 'border-[#FEC008] bg-[#F96015] text-white font-bold cursor-pointer'
                              : 'bg-white border-[#ECECEC] text-[#3D3D40] cursor-pointer'
                          }`}
                        >
                          <div>{slot}</div>
                          <div className={`text-[10px] ${active ? 'text-white/85' : 'text-[#5F7F16]'}`}>{spots} {t.spotsLeft}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {selectionSummary.sameScheduleWarning && (
                <div className="text-xs font-semibold text-[#D9251C] bg-[#FDEDEB] border-2 border-[#F96015] rounded-xl px-4 py-3">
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
              {places.length > 0 && (
                <div role="group" aria-label={t.pickupAt}>
                  <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#636368] mb-2.5">{t.pickupAt}</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {places.map((l) => (
                      <button key={l.id} type="button" aria-pressed={placeId === l.id} onClick={() => setPlace(l.id)} className={`p-3 rounded-2xl border-2 text-left cursor-pointer ${placeId === l.id ? 'border-[#FEC008] bg-[#FEC008]' : 'border-[#ECECEC] bg-white hover:border-[#FEC008]'}`}>
                        <div className="text-sm font-bold">{l.name}</div>
                        <div className="text-xs mt-0.5">{l.address}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div>
                <div className="text-xs font-bold uppercase tracking-[0.14em] text-[#636368] mb-2.5">02 • {t.howLong}</div>
                <div className={`grid grid-cols-2 ${durations.length > 3 ? 'sm:grid-cols-5' : 'sm:grid-cols-4'} gap-2.5`}>
                  {[...durations, 0].map((h) => (
                    <button
                      key={h}
                      type="button"
                      aria-pressed={hours === h}
                      onClick={() => changeHours(h)}
                      className={`p-3 rounded-2xl border-2 text-left cursor-pointer ${hours === h ? 'border-[#FEC008] bg-[#FEC008]' : 'border-[#ECECEC] bg-white hover:border-[#FEC008]'}`}
                    >
                      <div className="text-sm font-bold">{h ? t.hoursOpt(h) : t.customOpt}</div>
                      <div className="text-xs tabular-nums mt-0.5">{h ? formatMoney(rentalPrice(selectedOffering, h * 3600000).unit) : customHint || '\u00a0'}</div>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-4 rounded-2xl border-2 border-[#FEC008]/40 bg-white space-y-2.5">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#3D3D40]">03 • {t.pickupTitle}</div>
                  <input
                    type="date"
                    aria-label={t.pickupTitle}
                    min={todayKey}
                    value={pickupDate}
                    onChange={(e) => e.target.value && changePickup(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#D9D9DB] text-xs font-semibold text-[#3D3D40] bg-[#F6F6F6]"
                  />
                  <select
                    aria-label={t.pickupTitle}
                    value={pickupTime}
                    onChange={(e) => setPickup({ date: pickupDate, time: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#D9D9DB] text-xs font-semibold text-[#3D3D40] bg-white tabular-nums"
                  >
                    {pickupOptions(pickupDate, hours, pickupTime).map((hr) => <option key={hr} value={hr}>{hr}</option>)}
                  </select>
                </div>

                <div className="p-4 rounded-2xl border-2 border-[#F96015]/40 bg-white space-y-2.5">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#F96015]">{hours ? t.returnBy : t.dropoffTitle}</div>
                  {hours ? (
                    <div className="font-display font-bold text-lg tabular-nums">{formatDisplayDate(dropoffDate, lang)} • {dropoffTime.replace(/^0/, '')}</div>
                  ) : (
                    <>
                      <input
                        type="date"
                        aria-label={t.dropoffTitle}
                        min={pickupDate}
                        value={dropoffDate}
                        onChange={(e) => e.target.value && setCustomReturn({ date: e.target.value, time: dropoffTime })}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#D9D9DB] text-xs font-semibold text-[#3D3D40] bg-[#F6F6F6]"
                      />
                      <select
                        aria-label={t.dropoffTitle}
                        value={dropoffTime}
                        onChange={(e) => setCustomReturn({ date: dropoffDate, time: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-[#D9D9DB] text-xs font-semibold text-[#3D3D40] bg-white tabular-nums"
                      >
                        {[...new Set([...RENTAL_HOURS, dropoffTime])].sort((a, b) => parseTimeToMinutes(a) - parseTimeToMinutes(b)).map((hr) => <option key={hr} value={hr}>{hr}</option>)}
                      </select>
                    </>
                  )}
                </div>
              </div>

              {scooterQuote && (
                <div className={`p-3.5 rounded-2xl border-2 text-xs flex items-center justify-between gap-3 ${
                  scooterQuote.isValid ? 'bg-[#F3F8E6] border-[#5F7F16] text-[#3D3D40]' : 'bg-[#FDEDEB] border-[#F96015] text-[#D9251C]'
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
                label={`04 • ${t.unitsTitle}`}
                sublabel={selectionSummary.maxAllowed > 0 ? `${selectionSummary.maxAllowed} ${t.available}` : t.soldOut}
                value={quantity}
                max={selectionSummary.maxAllowed}
                onChange={setQuantity}
                accentColor={accentColor}
              />
            </div>
          )}

          {selectedOffering.type === 'open_day_pass' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-1">
              <div className="md:col-span-7">
                <label className="block text-xs font-bold uppercase tracking-[0.14em] text-[#636368] mb-2.5">02 • {t.step2Date}</label>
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
                <div className="bg-[#F6F6F6] p-4 rounded-2xl border-2 border-[#FEC008]/30 space-y-2">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#3D3D40]">
                    {lang === 'es' ? 'Entrada Flexible' : 'Flexible Day Entry'}
                  </div>
                  <p className="text-xs text-[#636368] leading-relaxed">
                    {lang === 'es'
                      ? 'Válido en cualquier momento durante el horario operativo en la fecha seleccionada.'
                      : 'Valid anytime during operating hours on your selected date—no strict launch slot required.'}
                  </p>
                  <div className="text-[11px] font-semibold text-[#5F7F16] tabular-nums">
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

          {selectedOffering.jumpSeatOn && selectionSummary.jumpSeatMax > 0 && (
            <BoutiqueQuantityCounter
              label={t.jumpSeat}
              sublabel={`+$${selectedOffering.jumpSeatPrice} × ${selectionSummary.jumpSeats}`}
              value={selectionSummary.jumpSeats}
              min={0}
              max={selectionSummary.jumpSeatMax}
              onChange={setJumpSeatPick}
              accentColor={accentColor}
            />
          )}

          <div className="pt-4 border-t border-[#ECECEC] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-medium text-[#636368] tabular-nums">{selectionSummary.scheduleLine}</div>
              <div className="flex items-baseline gap-2">
                <span className="font-display text-2xl font-bold text-[#3D3D40] tabular-nums">{formatMoney(selectionSummary.totalAmount)}</span>
                <span className="text-xs text-[#636368] tabular-nums">{selectionSummary.subLine}</span>
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-semibold tabular-nums">
                {selectionSummary.activeFees.map((f) => (
                  <span key={f.id} className={f.refundable ? 'text-[#3D3D40]' : 'text-[#D9251C]'}>
                    {formatMoney(f.amount)} {feeLabel(f)}, {(f.refundable ? t.refundableTag : t.nonRefundableTag).toLowerCase()}
                  </span>
                ))}
              </div>
            </div>
            <button
              type="button"
              disabled={!selectionSummary.canProceed}
              onClick={() => {
                setCheckoutError('');
                setStep('checkout');
                trackBooking('booking_start', slugOf(selectedOffering));
              }}
              className="px-7 py-3.5 rounded-full text-white font-bold text-sm shadow-sm hover:opacity-95 disabled:opacity-40 transition-all cursor-pointer flex items-center justify-center gap-2 shrink-0 border-2 border-transparent"
              style={{ backgroundColor: '#FEC008', color: '#3D3D40' }}
            >
              <span>{t.checkoutCta}</span>
              <IconArrowRight />
            </button>
          </div>
        </div>
      )}

      {step === 'checkout' && (
        <form onSubmit={handleConfirmCheckout} className="p-5 sm:p-7 space-y-5">
          <div className="flex items-center justify-between border-b border-[#ECECEC] pb-3.5">
            <button type="button" onClick={() => { setPaymentSession(null); setStep('select'); }} className="text-xs font-bold text-[#3D3D40] hover:underline cursor-pointer">
              ← {t.backToSchedule}
            </button>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#5F7F16] bg-[#F3F8E6] border border-[#5F7F16]/30 px-3 py-1 rounded-full">
              {t.expressBadge}
            </span>
          </div>

          <div className="bg-[#F6F6F6] p-4 rounded-2xl border-2 border-[#FEC008]/25 space-y-2.5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-display font-bold text-base text-[#3D3D40]">{getOfferingTitle(selectedOffering)}</div>
                <div className="text-xs text-[#636368] tabular-nums">{selectionSummary.scheduleLine}</div>
              </div>
              <div className="font-display text-xl font-bold text-[#3D3D40] tabular-nums shrink-0">
                {formatMoney(selectionSummary.totalAmount)}
              </div>
            </div>

            <div className="pt-2 border-t border-dashed border-[#D9D9DB] space-y-1.5 text-xs tabular-nums">
              <div className="flex justify-between text-[#636368]">
                <span>{t.baseSubtotal} ({selectionSummary.subLine})</span>
                <span>{formatMoney(selectionSummary.listSubtotal)}</span>
              </div>
              {selectionSummary.jumpSeats > 0 && (
                <div className="flex justify-between text-[#636368]">
                  <span>{t.jumpSeat} ({selectionSummary.jumpSeats} × ${selectedOffering.jumpSeatPrice})</span>
                  <span>{formatMoney(selectionSummary.jumpSeatAmount)}</span>
                </div>
              )}
              {selectionSummary.discountAmount > 0 && (
                <div className="flex justify-between font-semibold text-[#4D6A10]">
                  <span>{t.discount} {promo.code}</span>
                  <span>−{formatMoney(selectionSummary.discountAmount)}</span>
                </div>
              )}
              {selectionSummary.tax1Amount > 0 && (
                <div className="flex justify-between text-[#636368]">
                  <span>{selectionSummary.tax1Label} ({selectionSummary.tax1Rate}%)</span>
                  <span>{formatMoney(selectionSummary.tax1Amount)}</span>
                </div>
              )}
              {selectionSummary.tax2Amount > 0 && (
                <div className="flex justify-between text-[#636368]">
                  <span>{selectionSummary.tax2Label} ({selectionSummary.tax2Rate}%)</span>
                  <span>{formatMoney(selectionSummary.tax2Amount)}</span>
                </div>
              )}

              {selectionSummary.activeFees.map((f) => (
                <div key={f.id} className={`flex items-center justify-between gap-2 ${f.refundable ? 'text-[#3D3D40]' : 'text-[#D9251C]'}`}>
                  <span className="flex items-center gap-1.5">
                    <span>{feeLabel(f)}</span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${f.refundable ? 'bg-[#E8F2CF] text-[#3D3D40]' : 'bg-[#FAD9D6] text-[#D9251C]'}`}>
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
              <label className="block text-xs font-bold text-[#3D3D40] mb-1">{t.fullName} *</label>
              <input
                type="text"
                required
                placeholder="Camila Rivera"
                value={guestName}
                disabled={Boolean(paymentSession)}
                onChange={(e) => setGuestName(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border-2 border-[#D9D9DB] focus:border-[#FEC008] focus:outline-none text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#3D3D40] mb-1">{t.emailLabel} *</label>
              <input
                type="email"
                required
                placeholder="camila@example.com"
                value={guestEmail}
                disabled={Boolean(paymentSession)}
                onChange={(e) => setGuestEmail(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border-2 border-[#D9D9DB] focus:border-[#FEC008] focus:outline-none text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#3D3D40] mb-1">{t.phoneLabel}</label>
              <input
                type="tel"
                placeholder="+1 (787) 555-0192"
                value={guestPhone}
                disabled={Boolean(paymentSession)}
                onChange={(e) => setGuestPhone(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl border-2 border-[#D9D9DB] focus:border-[#FEC008] focus:outline-none text-sm"
              />
            </div>
            <div>
              <label htmlFor="promo-code" className="block text-xs font-bold text-[#3D3D40] mb-1">{t.codeLabel}</label>
              <div className="flex gap-2">
                <input
                  id="promo-code"
                  type="text"
                  value={codeInput}
                  disabled={Boolean(paymentSession || applied)}
                  onChange={(e) => {
                    setCodeInput(e.target.value.toUpperCase());
                    setCodeError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault(); // apply the code instead of submitting the form
                    applyCode();
                  }}
                  className="min-w-0 flex-1 px-4 py-2.5 rounded-xl border-2 border-[#D9D9DB] focus:border-[#FEC008] focus:outline-none text-sm font-mono uppercase"
                />
                {!paymentSession && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!applied) return applyCode();
                      setApplied(null);
                      setCodeInput('');
                    }}
                    className="px-4 rounded-xl border-2 border-[#D9D9DB] hover:border-[#3D3D40] text-xs font-bold cursor-pointer"
                  >
                    {applied ? t.promoRemove : t.promoApply}
                  </button>
                )}
              </div>
              {applied && !selectionSummary.promoProblem && <p className="text-[11px] font-bold text-[#5F7F16] mt-1">{promo ? t.promoOk(describePromo(promoFor(promo, selectedOffering?.id) || promo)) : t.partnerOk(applied.partner)}</p>}
              {(codeError || selectionSummary.promoProblem) && (
                <p className="text-[11px] font-bold text-[#D9251C] mt-1">{codeError || t.promoNotHere || selectionSummary.promoProblem}</p>
              )}
            </div>
          </div>

          {checkoutError && (
            <div className="p-3 rounded-xl bg-[#FDEDEB] border-2 border-[#F96015] text-xs font-bold text-[#D9251C]">
              {checkoutError}
            </div>
          )}

          {!paymentSession && config.cashEnabled !== false && (
            <div>
              <label className="block text-xs font-bold text-[#3D3D40] mb-1.5">{t.paymentMethod} *</label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  ['card', t.payByCard, t.payByCardSub],
                  ['cash', t.payByCash, t.payByCashSub]
                ].map(([value, label, sub]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setPayMethod(value)}
                    aria-pressed={payMethod === value}
                    className={`p-3 rounded-2xl border-2 text-left cursor-pointer transition-colors ${
                      payMethod === value ? 'border-[#FEC008] bg-[#F3F8E6]' : 'border-[#ECECEC] bg-white hover:border-[#D9D9DB]'
                    }`}
                  >
                    <div className="text-sm font-bold text-[#3D3D40]">{label}</div>
                    <div className="text-[11px] text-[#636368]">{sub}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {!paymentSession ? (
            <button
              type="submit"
              disabled={isSubmittingPayment}
              className="w-full py-3.5 rounded-full text-white font-bold text-sm shadow-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
              style={{ backgroundColor: '#FEC008', color: '#3D3D40' }}
            >
              {isSubmittingPayment
                ? payCash ? t.reserving : 'Preparing secure checkout…'
                : payCash ? `${t.reserveCash} • ${formatMoney(selectionSummary.totalAmount)}` : `${lang === 'es' ? 'Continuar al pago' : 'Continue to payment'} • ${formatMoney(selectionSummary.totalAmount)}`}
            </button>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-[#3D3D40]">{t.paymentMethod} *</label>
                <button
                  type="button"
                  onClick={() => setPaymentSession(null)}
                  className="text-[11px] font-bold text-[#3D3D40] hover:underline cursor-pointer"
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
                  appearance: { theme: 'stripe', variables: { colorPrimary: '#3D3D40', borderRadius: '12px' } }
                }}
              >
                <StripePaymentStep
                  session={paymentSession}
                  guestName={guestName.trim()}
                  guestEmail={guestEmail.trim()}
                  accentColor={accentColor}
                  payLabel={`${t.payButton} • ${formatMoney(paymentSession.totalAmount)}`}
                  consent={paymentSession.savesCard ? t.lateCardConsent : ''}
                  onPaid={handlePaymentSucceeded}
                />
              </Elements>
            </div>
          )}

          <div className="flex items-center justify-center gap-1.5 text-[11px] text-[#636368]">
            <IconShield />
            <span>{t.trustNote}</span>
          </div>
        </form>
      )}

      {step === 'confirmed' && confirmedBooking && (
        <div className="p-6 sm:p-8 text-center space-y-5">
          <div className="w-14 h-14 rounded-full bg-[#F3F8E6] text-[#3D3D40] flex items-center justify-center mx-auto border-2 border-[#5F7F16]">
            <IconCheckCircle />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-widest text-[#3D3D40] bg-[#F3F8E6] border border-[#5F7F16]/30 px-3 py-1 rounded-full">
              {t.confirmedBadge} • {confirmedBooking.id}
            </span>
            <h3 className="font-display text-2xl font-bold text-[#3D3D40] mt-2.5">
              {t.confirmedTitle} {confirmedBooking.guestName}!
            </h3>
            <p className="text-xs text-[#636368] mt-1">
              {t.passSentTo} <strong>{confirmedBooking.guestEmail}</strong>:{' '}
              <span className="font-bold text-[#3D3D40]">{confirmedBooking.dispatchChannel}</span>
            </p>
            {!confirmedBooking.emailDispatched && confirmedBooking.dispatchDetail && (
              <div className="mt-2.5 max-w-md mx-auto p-3 rounded-xl bg-[#FDEDEB] border border-[#F5C2BE] text-[11px] text-[#D9251C] font-medium">
                {confirmedBooking.dispatchDetail}
              </div>
            )}
          </div>

          {confirmedBooking.paymentStatus === 'cash_due' && (
            <div className="max-w-md mx-auto mb-3 p-3 rounded-xl bg-[#FFF6D6] border border-[#FEC008] text-xs font-bold text-[#3D3D40] text-center">
              {t.cashDueNote(formatMoney(confirmedBooking.totalAmount))}
            </div>
          )}
          <div className="bg-[#F6F6F6] border-2 border-[#FEC008]/25 rounded-2xl p-4 text-left text-xs space-y-2.5 max-w-md mx-auto">
            <div className="flex items-center justify-between border-b border-dashed border-[#D9D9DB] pb-2.5">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#636368]">Experience</div>
                <div className="font-bold text-[#3D3D40] text-sm">{confirmedBooking.title}</div>
              </div>
              <CheckInQr bookingId={confirmedBooking.id} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#636368]">Schedule</div>
                <div className="font-semibold text-[#3D3D40] tabular-nums">{confirmedBooking.scheduleSummary}</div>
              </div>
              <div>
                <div className="text-[10px] uppercase tracking-wider text-[#636368]">Quantity</div>
                <div className="font-semibold text-[#3D3D40] tabular-nums">{confirmedBooking.quantity}{confirmedBooking.jumpSeats > 0 ? ` + ${confirmedBooking.jumpSeats} ${t.jumpSeat.toLowerCase()}` : ''}</div>
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[#636368]">Meeting Point</div>
              <div className="font-semibold text-[#3D3D40]">{confirmedBooking.meetingPoint || selectedOffering.meetingPoint}</div>
            </div>
            <div className="pt-2 border-t border-dashed border-[#D9D9DB] space-y-1 tabular-nums">
              <div className="flex justify-between text-[#636368]">
                <span>{t.baseSubtotal}</span>
                <span>{formatMoney(confirmedBooking.baseSubtotal)}</span>
              </div>
              {confirmedBooking.taxAmount > 0 && (
                <div className="flex justify-between text-[#636368]">
                  <span>Taxes ({confirmedBooking.taxRate}%)</span>
                  <span>{formatMoney(confirmedBooking.taxAmount)}</span>
                </div>
              )}
              {(confirmedBooking.activeFees || []).map((f) => (
                <div key={f.id} className="flex justify-between text-[#636368]">
                  <span>{feeLabel(f)} ({f.refundable ? t.refundableTag : t.nonRefundableTag})</span>
                  <span>{formatMoney(f.amount)}</span>
                </div>
              ))}
              <div className="pt-1 flex items-center justify-between">
                <span className="font-bold text-[#3D3D40]">{t.totalLabel}</span>
                <span className="font-display text-lg font-bold text-[#3D3D40]">{formatMoney(confirmedBooking.totalAmount)}</span>
              </div>
            </div>
          </div>

          <div className="max-w-md mx-auto pt-1 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onOpenWaiverModal({ id: confirmedBooking.id, token: confirmedBooking.waiverToken })}
              className={`px-5 py-2.5 rounded-full text-xs font-bold cursor-pointer flex items-center gap-2 border-2 ${
                waiversDone
                  ? 'bg-[#F3F8E6] text-[#3D3D40] border-[#5F7F16]'
                  : 'bg-[#F96015] text-white border-[#F96015] shadow-xs hover:opacity-95'
              }`}
            >
              <IconShield />
              <span>{waiversDone ? t.waiverDoneBadge : t.completeWaiverCta}</span>
            </button>

            <button
              type="button"
              onClick={() => { setStep('select'); setConfirmedBookingId(null); }}
              className="px-5 py-2.5 rounded-full border-2 border-[#D9D9DB] hover:border-[#FEC008] text-xs font-bold text-[#3D3D40] hover:bg-[#F6F6F6] cursor-pointer"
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
    <div className="pt-3 border-t border-[#ECECEC] space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[#3D3D40]">
          Fees & Deposits ({fees.filter((f) => f.active).length} active)
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => addFeeRow(true)}
            className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-[#F3F8E6] text-[#3D3D40] border border-[#D9E8B0] hover:bg-[#FEC008] hover:text-[#3D3D40] transition-colors cursor-pointer"
          >
            + Refundable Deposit
          </button>
          <button
            type="button"
            onClick={() => addFeeRow(false)}
            className="text-[10px] font-semibold px-2.5 py-1 rounded-full bg-[#FDEDEB] text-[#D9251C] border border-[#F5C2BE] hover:bg-[#D9251C] hover:text-white transition-colors cursor-pointer"
          >
            + Non-Refundable Fee
          </button>
        </div>
      </div>

      {fees.length === 0 ? (
        <div className="text-[11px] text-[#636368] bg-white/70 border border-dashed border-[#D9D9DB] rounded-xl p-2.5 text-center">
          No fees or deposits configured yet.
        </div>
      ) : (
        <div className="space-y-2">
          {fees.map((fee) => (
            <div
              key={fee.id}
              className={`p-2.5 rounded-xl border transition-all space-y-2 ${
                fee.active ? 'bg-white border-[#D9D9DB]' : 'bg-white/50 border-[#ECECEC] opacity-70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-[11px] font-semibold text-[#3D3D40]">
                  <input
                    type="checkbox"
                    checked={Boolean(fee.active)}
                    onChange={(e) => updateFee(fee.id, { active: e.target.checked })}
                    className="w-3.5 h-3.5 rounded accent-[#3D3D40]"
                  />
                  <span>{fee.active ? 'Active' : 'Off'}</span>
                </label>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateFee(fee.id, { refundable: !fee.refundable })}
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border cursor-pointer ${
                      fee.refundable ? 'bg-[#F3F8E6] text-[#3D3D40] border-[#D9E8B0]' : 'bg-[#FDEDEB] text-[#D9251C] border-[#F5C2BE]'
                    }`}
                  >
                    {fee.refundable ? '↻ Refundable' : '✕ Non-Refundable'}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeFee(fee.id)}
                    className="p-1 text-[#636368] hover:text-[#D9251C] rounded cursor-pointer"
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
                    className="w-full px-2.5 py-1.5 rounded-lg border border-[#D9D9DB] bg-[#F6F6F6] text-xs font-semibold text-[#3D3D40]"
                  />
                </div>
                <div className="col-span-4 relative">
                  <span className="absolute left-2.5 top-1.5 text-xs font-semibold text-[#636368]">$</span>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    value={fee.amount}
                    onChange={(e) => updateFee(fee.id, { amount: Math.max(0, Number(e.target.value)) })}
                    className="w-full pl-6 pr-2 py-1.5 rounded-lg border border-[#D9D9DB] bg-[#F6F6F6] text-xs font-medium tabular-nums text-[#3D3D40]"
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
function OperatorSignIn({ notice, available = true }) {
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
    <div className="max-w-md mx-auto bg-white p-6 sm:p-8 rounded-3xl border-2 border-[#FEC008]/25 space-y-5">
      <div className="space-y-1.5 text-center">
        <div className="w-11 h-11 rounded-full bg-[#F3F8E6] text-[#3D3D40] flex items-center justify-center mx-auto border-2 border-[#5F7F16]">
          <IconLock className="w-4 h-4" />
        </div>
        <span className="block text-[10px] font-bold uppercase tracking-widest text-[#F96015]">Wheelz Back-Office</span>
        <h2 className="font-display text-2xl font-bold text-[#3D3D40]">Operator sign-in</h2>
      </div>

      {!available ? (
        <div className="p-3 rounded-xl bg-[#FDEDEB] border-2 border-[#F96015] text-xs font-bold text-[#D9251C]">
          Sign-in is not configured (missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY).
        </div>
      ) : status === 'sent' ? (
        <div className="p-4 rounded-2xl bg-[#F3F8E6] border-2 border-[#5F7F16] text-sm text-[#3D3D40] text-center space-y-1">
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
            className="w-full px-4 py-3 rounded-xl border-2 border-[#D9D9DB] focus:border-[#FEC008] focus:outline-none text-sm"
          />
          {message && (
            <div className="p-3 rounded-xl bg-[#FDEDEB] border-2 border-[#F96015] text-xs font-bold text-[#D9251C]">{message}</div>
          )}
          <button
            type="submit"
            disabled={status === 'sending'}
            className="w-full py-3 rounded-full bg-[#FEC008] text-[#3D3D40] font-bold text-sm hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            {status === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
          </button>
        </form>
      )}
    </div>
  );
}

// ============================================================================
// CHANGE REQUEST CARD (operator suggestion → admin approval)
// ============================================================================
function ChangeRequestCard({ request: r, isAdmin, liveOfferings, busy, onReview }) {
  const [note, setNote] = useState('');
  const statusStyle = {
    pending: 'bg-[#FDEDEB] text-[#D9251C]',
    approved: 'bg-[#5F7F16] text-white',
    rejected: 'bg-[#ECECEC] text-[#636368]'
  }[r.status];
  // What approving would change compared with the prices live right now
  const vsLive = r.status === 'pending' && liveOfferings ? describeCatalogChanges(liveOfferings, r.proposedOfferings) : r.summary;
  return (
    <div className="bg-white p-4 rounded-2xl border border-[#ECECEC] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs">
          <strong className="text-[#3D3D40]">{r.requestedBy}</strong>
          <span className="text-[#636368]"> • {new Date(r.createdAt).toLocaleString()}</span>
        </div>
        <span className={`text-[11px] font-semibold uppercase px-2.5 py-0.5 rounded-full ${statusStyle}`}>{r.status}</span>
      </div>
      {r.note && <div className="text-xs text-[#3D3D40] bg-[#F6F6F6] border border-[#ECECEC] rounded-xl p-2.5">“{r.note}”</div>}
      <ul className="list-disc pl-5 text-xs text-[#3D3D40] space-y-0.5">
        {(vsLive.length ? vsLive : ['Already matches the live catalog']).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {r.status !== 'pending' && (
        <div className="text-[11px] text-[#636368]">
          {r.status === 'approved' ? 'Approved' : 'Declined'} by {r.reviewedBy}
          {r.reviewedAt && ` • ${new Date(r.reviewedAt).toLocaleString()}`}
          {r.reviewNote && ` • “${r.reviewNote}”`}
        </div>
      )}
      {isAdmin && r.status === 'pending' && (
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Reply (optional)"
            className="flex-1 px-3 py-2 rounded-xl border border-[#D9D9DB] text-xs"
          />
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => onReview(r.id, 'reject', note)}
              className="px-4 py-2 rounded-full border border-[#D9D9DB] text-xs font-semibold text-[#636368] disabled:opacity-50 cursor-pointer"
            >
              Decline
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onReview(r.id, 'approve', note)}
              className="px-4 py-2 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Saving…' : 'Approve & publish'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// OPERATOR BOOKINGS TABLE (wheelz): filters, search, one row per booking
// ============================================================================
function bookingDateKey(b) {
  return b.leg1Date || b.date || '';
}

function bookingTime(b) {
  return b.leg1Time || b.time || '';
}

function formatDayHeading(dateKey) {
  if (!dateKey) return 'No date';
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

function StatusChip({ tone = 'muted', children }) {
  const tones = {
    due: 'bg-[#FFF6D6] text-[#7A5A00]',
    alert: 'bg-[#F96015] text-white font-bold shadow-sm',
    ok: 'bg-[#F3F8E6] text-[#4D6A10]',
    muted: 'bg-[#F2F2F2] text-[#636368]',
    bad: 'bg-[#FDEDEB] text-[#D9251C]',
    warn: 'bg-[#FDEDEB] text-[#D9251C] border border-[#D9251C]',
    in: 'bg-[#5F7F16] text-white',
    done: 'bg-[#3D3D40] text-white'
  };
  const dots = { due: 'bg-[#F96015]', alert: 'bg-white', ok: 'bg-[#5F7F16]', muted: 'bg-[#B8B8BC]', bad: 'bg-[#D9251C]', warn: 'bg-[#D9251C]', in: 'bg-white', done: 'bg-white' };
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-full whitespace-nowrap ${tones[tone]}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dots[tone]}`} />
      {children}
    </span>
  );
}

// `manifest`: the row sits under a departure heading (day and week views), which already gives the time and the experience
function BookingRow({ booking: b, manifest = false, isCheckin, busy, canRun, operatorNames, onClearCheckin, onCollect, onCancel, onCancelPaid, onOpenWaivers, onMarkTest }) {
  const closed = b.paymentStatus === 'refunded' || b.paymentStatus === 'canceled';
  const back = moneyBack(b); // deposit returned vs. revenue refunded
  const canCancelPaid = b.paymentStatus === 'paid' && (canRun || !b.cancelRequestedBy);
  const servedBy = (b.operatorCodes || []).map((c) => operatorNames[c]).filter(Boolean).join(', ');
  const origin = [b.createdAt && `Booked ${bookedAt(b.createdAt)}`, b.bookedDevice, b.bookedLocation].filter(Boolean).join(' · ');
  const [confirming, setConfirming] = useState(''); // '' | 'collect' | 'cancel'
  const [menuOpen, setMenuOpen] = useState(false);
  const waivers = b.waivers || [];
  const signed = waivers.length;
  const verified = waivers.filter((w) => w.dockVerifiedAt).length;
  const seats = b.jumpSeats || 0;
  const seconds = (b.secondRiders || []).length;
  const seatNote = seats ? ` · jump seat ${seconds} / ${seats}` : '';
  const cashDueNow = b.paymentStatus === 'cash_due';
  const amount = `$${Number(b.totalAmount || 0).toFixed(2)}`;
  const depositDue = !cashDueNow && !closed && b.depositHeld > 0;

  const payment = cashDueNow
    ? { tone: 'alert', label: 'Cash due' }
    : closed
    ? { tone: 'bad', label: b.paymentStatus === 'refunded' ? 'Refunded' : 'Canceled' }
    : b.paymentStatus === 'processing'
    ? { tone: 'muted', label: 'Processing' }
    : { tone: 'ok', label: b.paymentMethod === 'cash' ? 'Cash paid' : 'Card paid' };

  const waiver =
    signed >= b.quantity && seconds >= seats
      ? { tone: 'ok', label: (verified >= b.quantity && !manifest ? `${signed} / ${b.quantity} · dock ✓` : `${signed} / ${b.quantity} signed`) + seatNote }
      : { tone: manifest ? 'warn' : 'muted', label: `${signed} / ${b.quantity} signed${seatNote}` };
  const openLabel = manifest ? 'Check In & Out' : depositDue && signed > 0 && !b.returnedAt ? 'Return' : signed > 0 ? 'View IDs' : 'Check In & Out';
  const openButton = (
    <button type="button" onClick={() => onOpenWaivers(b.id)} className="px-3.5 py-1.5 rounded-full border border-[#D9D9DB] bg-white text-xs font-medium cursor-pointer hover:border-[#3D3D40]">
      {openLabel}
    </button>
  );
  const cells = (
    <>
        <div className="text-[13px] tabular-nums">
          <span className="md:hidden text-[#636368]">Qty </span>
          {manifest && <span className="hidden md:inline text-[#636368]">× </span>}
          {b.quantity}
        </div>

        <div><StatusChip tone={payment.tone}>{payment.label}</StatusChip></div>
        <div className={manifest ? 'flex flex-wrap items-center gap-1.5' : ''}>
          {!closed && <StatusChip tone={waiver.tone}>{waiver.label}</StatusChip>}
          {manifest && !closed && (isCompleted(b) ? <StatusChip tone="done">Completed</StatusChip> : verified >= b.quantity && <StatusChip tone="in">Checked in</StatusChip>)}
        </div>

        <div className="text-sm font-semibold tabular-nums md:text-right">{amount}</div>
    </>
  );
  // The ⋯ menu only holds what no button on the row already does
  const menuView = cashDueNow && !manifest;
  const hasMenu = menuView || cashDueNow || canCancelPaid || Boolean(onMarkTest); // admins can mark any booking, canceled ones too

  return (
    <div
      className={`px-4 md:px-5 py-3.5 border-b border-[#F0F0F0] last:border-0 flex flex-col gap-2 md:grid md:items-center md:gap-3 ${
        manifest ? 'md:grid-cols-[minmax(0,1.5fr)_minmax(0,1.8fr)_40px_112px_214px_84px_236px]' : 'md:grid-cols-[84px_minmax(0,1.5fr)_minmax(0,1.8fr)_40px_112px_136px_84px_168px]'
      } ${isCheckin ? 'bg-[#FFFBEA]' : 'bg-white'}`}
    >
      {!manifest && <div className="text-sm font-semibold tabular-nums">{bookingTime(b) || '—'}</div>}

      <div className="min-w-0">
        <div className="text-sm font-semibold truncate">{b.guestName}</div>
        <div className="text-[11px] text-[#636368] break-words">
          <span className="font-mono">{b.id}</span>
          {b.affiliateId && b.affiliateId !== 'direct' ? ` · via ${b.affiliateId}` : ''}
          {servedBy ? ` · ${servedBy}` : ''}
          {b.promoCode ? ` · promo ${b.promoCode}` : ''}
          {b.transfer ? ` · ${operatorNames[b.transfer.from] ? `from ${operatorNames[b.transfer.from]}` : 'transfer'} #${b.transfer.ref}` : ''}
        </div>
        {b.isTest && <span className="mt-1 mr-1 inline-flex text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#3D3D40] text-white">Test</span>}
        {b.cancelRequestedBy && !closed && (
          <span title={b.cancelRequestNote || ''} className="mt-1 inline-flex text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#FDEDEB] text-[#D9251C]">Cancellation requested</span>
        )}
        {isCheckin && (
          <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-[#FEC008] text-[#3D3D40]">
            Scanned check-in
            <button type="button" onClick={onClearCheckin} className="cursor-pointer" aria-label="Clear check-in">
              ✕
            </button>
          </span>
        )}
      </div>

      <div className="min-w-0 text-[13px]">
        {manifest ? b.jumpSeats > 0 && <div className="truncate">{b.jumpSeats} jump seat</div> : <div className="truncate">{b.title}{b.jumpSeats > 0 ? ` · ${b.jumpSeats} jump seat` : ''}</div>}
        <div className="text-[11px] text-[#636368] truncate">{b.guestEmail}{b.guestPhone ? ` · ${formatPhone(b.guestPhone)}` : ''}</div>
        {origin && <div className="text-[11px] text-[#636368] break-words">{origin}</div>}
        {(b.returnedAt || b.depositSettledAt) && (
          <div className="text-[11px] text-[#4D6A10]">
            {[b.returnedAt && `Returned ${bookedAt(b.returnedAt)}`, b.depositSettledAt && (b.depositReturned > 0 ? `Deposit $${b.depositReturned.toFixed(2)} back` : 'Deposit kept')].filter(Boolean).join(' · ')}
          </div>
        )}
        {(closed || back.refunded > 0 || (!b.depositSettledAt && back.deposit > 0)) && (
          <div className="text-[11px] text-[#D9251C]">
            {[!b.depositSettledAt && back.deposit > 0 && `Deposit $${back.deposit.toFixed(2)} back`, back.refunded > 0 && `Refunded $${back.refunded.toFixed(2)}`, b.canceledBy && `by ${b.canceledBy}`, b.cancelReason].filter(Boolean).join(' · ')}
          </div>
        )}
      </div>

      {manifest ? <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 md:contents">{cells}</div> : cells}

      <div className="relative flex items-center gap-2 md:justify-end">
        {confirming === 'collect' ? (
          <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
            <span className="text-[11px] text-[#636368]">Received {amount}?</span>
            <button type="button" disabled={busy} onClick={() => onCollect(b.id).then(() => setConfirming(''))} className="px-3 py-1.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-[11px] font-semibold cursor-pointer disabled:opacity-50">
              {busy ? 'Saving…' : 'Yes, paid'}
            </button>
            <button type="button" onClick={() => setConfirming('')} className="px-2.5 py-1.5 rounded-full border border-[#D9D9DB] text-[11px] font-medium cursor-pointer">Back</button>
          </div>
        ) : confirming === 'cancel' ? (
          <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
            <span className="text-[11px] text-[#D9251C]">Cancel &amp; free seats?</span>
            <button type="button" disabled={busy} onClick={() => onCancel(b.id).then(() => setConfirming(''))} className="px-3 py-1.5 rounded-full bg-[#D9251C] text-white text-[11px] font-semibold cursor-pointer disabled:opacity-50">
              {busy ? 'Saving…' : 'Yes, cancel'}
            </button>
            <button type="button" onClick={() => setConfirming('')} className="px-2.5 py-1.5 rounded-full border border-[#D9D9DB] text-[11px] font-medium cursor-pointer">Back</button>
          </div>
        ) : (
          <>
            {closed ? null : cashDueNow ? (
              <button type="button" onClick={() => setConfirming('collect')} className="px-4 py-1.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold cursor-pointer hover:opacity-95">
                Collect
              </button>
            ) : (
              openButton
            )}
            {cashDueNow && manifest && openButton}
            {hasMenu && <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="w-8 h-8 rounded-full border border-[#D9D9DB] bg-white text-[#636368] flex items-center justify-center cursor-pointer hover:border-[#3D3D40]"
              aria-label="More actions"
            >
              ⋯
            </button>}
            {menuOpen && (
              <>
                <button type="button" className="fixed inset-0 z-10 cursor-default" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
                <div className="absolute right-0 top-10 z-20 w-52 bg-white border border-[#ECECEC] rounded-xl shadow-lg py-1 text-left">
                  {menuView && (
                    <button type="button" onClick={() => { setMenuOpen(false); onOpenWaivers(b.id); }} className="block w-full text-left px-3.5 py-2 text-xs hover:bg-[#F6F6F6] cursor-pointer">
                      View reservation
                    </button>
                  )}
                  {cashDueNow && (
                    <button type="button" onClick={() => { setMenuOpen(false); setConfirming('cancel'); }} className="block w-full text-left px-3.5 py-2 text-xs text-[#D9251C] hover:bg-[#FDEDEB] cursor-pointer">
                      No-show / cancel booking
                    </button>
                  )}
                  {canCancelPaid && (
                    <button type="button" onClick={() => { setMenuOpen(false); onCancelPaid(b); }} className="block w-full text-left px-3.5 py-2 text-xs text-[#D9251C] hover:bg-[#FDEDEB] cursor-pointer">
                      {canRun ? 'Cancel & refund' : 'Request cancellation'}
                    </button>
                  )}
                  {onMarkTest && (
                    <button type="button" onClick={() => { setMenuOpen(false); onMarkTest(b.id, !b.isTest); }} className="block w-full text-left px-3.5 py-2 text-xs hover:bg-[#F6F6F6] cursor-pointer">
                      {b.isTest ? 'Remove test mark' : 'Mark as test'}
                    </button>
                  )}
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function BookingsTable({ bookings, closedBookings, offerings, operatorNames, isAdmin, canRun, checkinId, liveStatus, busyKey, onRefresh, onCheckStripe, onClearCheckin, onCollect, onCancel, onCancelPaid, onOpenWaivers, onMarkTest }) {
  const todayKey = prDate();
  const [view, setView] = useState(checkinId ? 'list' : 'day'); // list | day | week. Opens on today's departures; a check-in link opens the list at that booking
  const [day, setDay] = useState(todayKey);
  const capacityFor = (offeringId, label) => {
    const o = offerings.find((x) => x.id === offeringId);
    const served = o?.type === 'multi_leg_bundle' ? offerings.find((x) => x.id === (label === 'Old San Juan leg' ? 'tour-osj' : 'tour-catano')) : o;
    return served?.maxCapacityPerSlot || null;
  };
  const [filter, setFilter] = useState(null); // null = automatic (today if there is anything today)
  const [query, setQuery] = useState('');
  const [issue, setIssue] = useState(null); // { key: 'cash' | 'waivers', at }: a tile was clicked, so the bookings behind its number come first
  const at = `${view}|${day}|${filter}|${query}`; // changing the view, date, filter or search drops the tile choice

  const isToday = (b) => bookingDateKey(b) === todayKey;
  const isPast = (b) => bookingDateKey(b) && bookingDateKey(b) < todayKey;
  const isUpcoming = (b) => !bookingDateKey(b) || bookingDateKey(b) > todayKey;
  // Finished: returned, or its last day has passed, with no cash due, deposit held or cancellation request. Finished bookings leave "All active" and stay under Past.
  const lastDay = (b) => b.dropoffDate || b.leg2Date || bookingDateKey(b);
  const isDone = (b) => Boolean((b.returnedAt || (lastDay(b) && lastDay(b) < todayKey)) && b.paymentStatus !== 'cash_due' && !(b.depositHeld > 0) && !b.cancelRequestedBy);

  const counts = {
    today: bookings.filter(isToday).length,
    upcoming: bookings.filter(isUpcoming).length,
    past: bookings.filter(isPast).length,
    cash: bookings.filter((b) => b.paymentStatus === 'cash_due').length,
    closed: closedBookings.length,
    all: bookings.filter((b) => !isDone(b)).length
  };
  const active = filter || (checkinId ? 'all' : counts.today > 0 ? 'today' : 'all');

  const money = (n) => `$${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const q = query.trim().toLowerCase();
  const digits = q.replace(/\D/g, '');
  // Searching looks everywhere, including canceled bookings
  const listed = (q ? [...bookings, ...closedBookings] : active === 'closed' ? closedBookings : bookings)
    .filter((b) =>
      q || active === 'closed' ? true : active === 'today' ? isToday(b) : active === 'upcoming' ? isUpcoming(b) : active === 'past' ? isPast(b) : active === 'cash' ? b.paymentStatus === 'cash_due' : !isDone(b) || b.id === checkinId
    )
    .filter((b) => !q || [b.guestName, b.guestEmail, b.guestPhone, b.id, b.title, b.partnerCode, b.promoCode].some((v) => String(v || '').toLowerCase().includes(q)) || (digits.length >= 3 && String(b.guestPhone || '').replace(/\D/g, '').includes(digits)));

  // The tiles count what is on screen: the list as filtered, or the day or week picked
  const week = weekStart(day);
  const scope = view === 'list' || q ? listed : view === 'week' ? bookingsBetween(bookings, week, addDays(week, 6)) : bookingsBetween(bookings, day, day);
  const open = scope.filter((b) => !['canceled', 'refunded'].includes(b.paymentStatus) && !b.isTest); // test bookings owe no cash and no waivers
  const qty = (b) => Number(b.quantity || 0);
  const signedOf = (b) => Math.min((b.waivers || []).length, qty(b));
  const owing = { cash: open.filter((b) => b.paymentStatus === 'cash_due'), waivers: open.filter((b) => signedOf(b) < qty(b)) };
  const real = scope.filter((b) => !b.isTest); // test bookings stay on the list and out of every tile
  const guests = real.reduce((s, b) => s + qty(b), 0);
  const riders = open.reduce((s, b) => s + qty(b), 0);
  const unsigned = riders - open.reduce((s, b) => s + signedOf(b), 0);
  const focus = issue?.at === at && !q && owing[issue.key].length > 0 ? issue.key : null;
  const collected = real.reduce((s, b) => { const c = collectedOf(b); return { card: s.card + c.card, cash: s.cash + c.cash }; }, { card: 0, cash: 0 });
  const tiles = [
    { label: 'Bookings', value: real.length, sub: `${guests} ${guests === 1 ? 'guest' : 'guests'}` },
    { label: 'Collected', value: money(collected.card + collected.cash), sub: `Card ${money(collected.card)} • Cash ${money(collected.cash)}` },
    { key: 'cash', label: 'Cash due', value: money(owing.cash.reduce((s, b) => s + Number(b.totalAmount || 0), 0)), sub: `${owing.cash.length} ${owing.cash.length === 1 ? 'booking' : 'bookings'} to collect` },
    { key: 'waivers', label: 'Waivers signed', value: `${riders - unsigned} / ${riders}`, sub: `${unsigned} ${unsigned === 1 ? 'rider' : 'riders'} still to sign` }
  ];

  // A clicked tile puts the bookings behind its number first; completed rentals go last within their day
  const needs = focus ? new Set(owing[focus].map((b) => b.id)) : null;
  const visible = [...(focus ? scope : listed)]
    .sort((a, b) => {
      if (a.id === checkinId) return -1;
      if (b.id === checkinId) return 1;
      if (needs && needs.has(a.id) !== needs.has(b.id)) return needs.has(a.id) ? -1 : 1;
      const byDate = bookingDateKey(a).localeCompare(bookingDateKey(b));
      const order = active === 'past' || active === 'closed' ? -1 : 1;
      if (byDate !== 0) return byDate * order;
      if (isCompleted(a) !== isCompleted(b)) return isCompleted(a) ? 1 : -1;
      return (parseTimeToMinutes(bookingTime(a)) - parseTimeToMinutes(bookingTime(b))) * order;
    });

  const groups = [];
  visible.forEach((b) => {
    const date = b.id === checkinId ? '__checkin' : bookingDateKey(b);
    const key = `${needs?.has(b.id) ? 'first|' : ''}${date}`; // the bookings a tile put first keep their own day headings
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(b);
    else groups.push({ key, date, items: [b] });
  });

  // One row for every view, so the day and week views carry everything the list does
  const bookingRow = (b, manifest = false) => (
    <BookingRow
      key={b.id}
      booking={b}
      manifest={manifest}
      isCheckin={!manifest && b.id === checkinId}
      busy={busyKey === `cash-${b.id}`}
      canRun={canRun && (isAdmin || offerings.some((o) => o.id === b.offeringId))}
      operatorNames={operatorNames}
      onCancelPaid={onCancelPaid}
      onClearCheckin={onClearCheckin}
      onCollect={onCollect}
      onCancel={onCancel}
      onOpenWaivers={onOpenWaivers}
      onMarkTest={isAdmin ? onMarkTest : null}
    />
  );
  const manifestRow = (b) => bookingRow(b, true);

  const tabs = [
    ['today', 'Today'],
    ['upcoming', 'Upcoming'],
    ['past', 'Past'],
    ['cash', 'Cash due'],
    ['closed', 'Canceled'],
    ['all', 'All active']
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {tiles.map(({ key, label, value, sub }) => {
          const due = key && owing[key].length > 0; // something to act on: the tile opens those bookings
          const Tile = due ? 'button' : 'div';
          return (
            <Tile
              key={label}
              {...(due ? { type: 'button', onClick: () => setIssue(focus === key ? null : { key, at }), 'aria-pressed': focus === key } : {})}
              className={`text-left bg-white p-4 sm:p-5 rounded-2xl border ${focus === key ? 'border-[#FEC008] ring-1 ring-[#FEC008]' : 'border-[#ECECEC]'} ${due ? 'cursor-pointer hover:border-[#FEC008]' : ''}`}
            >
              <div className="text-[11px] font-medium uppercase tracking-wider text-[#636368]">{label}</div>
              <div className="text-2xl font-semibold tabular-nums mt-1">{value}</div>
              <div className="text-xs text-[#636368] mt-0.5">{sub}</div>
            </Tile>
          );
        })}
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-1">
          <div className="flex bg-white p-0.5 rounded-full border border-[#ECECEC] mr-1">
            {['list', 'day', 'week'].map((v) => (
              <button key={v} type="button" onClick={() => { setView(v); setQuery(''); }} className={`px-3 py-1 rounded-full text-xs capitalize cursor-pointer ${view === v ? 'bg-[#FEC008] font-semibold' : 'text-[#636368] font-medium'}`}>
                {v}
              </button>
            ))}
          </div>
          {view !== 'list' && !q && (
            <>
              <button type="button" onClick={() => setDay(addDays(day, view === 'week' ? -7 : -1))} className="px-3 py-1.5 rounded-full border border-[#D9D9DB] bg-white text-xs cursor-pointer" aria-label="Earlier">‹</button>
              <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="px-3 py-1 rounded-full border border-[#D9D9DB] bg-white text-xs" aria-label="Pick a date" />
              <button type="button" onClick={() => setDay(addDays(day, view === 'week' ? 7 : 1))} className="px-3 py-1.5 rounded-full border border-[#D9D9DB] bg-white text-xs cursor-pointer" aria-label="Later">›</button>
              {view === 'week' && <span className="text-[11px] text-[#636368]">Week of {dayLabel(weekStart(day), { month: 'short', day: 'numeric' })}</span>}
            </>
          )}
          {view === 'list' && tabs.map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3.5 py-1.5 rounded-full text-xs cursor-pointer border ${
                active === key ? 'bg-white border-[#D9D9DB] font-semibold text-[#3D3D40]' : 'border-transparent font-medium text-[#636368] hover:text-[#3D3D40]'
              }`}
            >
              {label} · {counts[key]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, phone or ID"
            className="flex-1 min-w-[220px] max-w-md px-4 py-2 rounded-full border border-[#D9D9DB] bg-white text-xs focus:outline-none focus:border-[#FEC008]"
          />
          <button
            type="button"
            onClick={onRefresh}
            disabled={liveStatus.loading}
            className="px-3.5 py-2 rounded-full border border-[#D9D9DB] bg-white text-xs font-medium cursor-pointer disabled:opacity-50 shrink-0"
          >
            {liveStatus.loading ? 'Refreshing…' : '↻ Refresh'}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={onCheckStripe}
              disabled={busyKey === 'sync'}
              title="Finds card payments from the last 30 days that Stripe took but are missing here"
              className="px-3.5 py-2 rounded-full border border-[#D9D9DB] bg-white text-xs font-medium cursor-pointer disabled:opacity-50 shrink-0"
            >
              {busyKey === 'sync' ? 'Checking…' : 'Check Stripe'}
            </button>
          )}
        </div>
      </div>

      {liveStatus.error && (
        <div className="p-3 rounded-xl bg-[#FDEDEB] border border-[#F5C2BE] text-xs font-medium text-[#D9251C]">{liveStatus.error}</div>
      )}

      {view === 'day' && !q && <DayManifest bookings={bookings} day={day} capacityFor={capacityFor} renderRow={manifestRow} first={needs} />}
      {view === 'week' && !q && <WeekManifest bookings={bookings} start={weekStart(day)} today={todayKey} capacityFor={capacityFor} renderRow={manifestRow} first={needs} onPickDay={(d) => { setDay(d); setView('day'); }} />}

      <div className={`bg-white rounded-2xl border border-[#ECECEC] overflow-visible ${view === 'list' || q ? '' : 'hidden'}`}>
        <div className="hidden md:grid md:grid-cols-[84px_minmax(0,1.5fr)_minmax(0,1.8fr)_40px_112px_136px_84px_168px] gap-3 px-5 py-2.5 text-[11px] font-medium uppercase tracking-wider text-[#636368] border-b border-[#ECECEC]">
          <div>Time</div>
          <div>Guest</div>
          <div>Experience</div>
          <div>Qty</div>
          <div>Payment</div>
          <div>Waivers</div>
          <div className="text-right">Total</div>
          <div />
        </div>

        {visible.length === 0 && (
          <div className="p-8 text-center text-xs text-[#636368]">
            {liveStatus.loading ? 'Loading bookings…' : q ? 'No bookings match your search.' : 'No bookings here.'}
          </div>
        )}

        {groups.map((g) => (
          <div key={g.key}>
            <div className="px-4 md:px-5 py-2 bg-[#FAFAFA] border-b border-[#ECECEC] flex justify-between text-[11px] font-semibold uppercase tracking-wider text-[#636368]">
              <span>{g.date === '__checkin' ? 'Scanned at the dock' : formatDayHeading(g.date)}</span>
              <span>
                {g.items.length} {g.items.length === 1 ? 'booking' : 'bookings'} · {g.items.reduce((s, b) => s + Number(b.quantity || 0), 0)} guests
              </span>
            </div>
            {g.items.map((b) => bookingRow(b))}
          </div>
        ))}

        <div className="px-5 py-3 border-t border-[#ECECEC] flex justify-between text-xs text-[#636368]">
          <span>Showing {visible.length} of {bookings.length + (q || active === 'closed' ? closedBookings.length : 0)} bookings</span>
          <span>{liveStatus.loadedAt ? `Updated ${liveStatus.loadedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}</span>
        </div>
      </div>
    </div>
  );
}

const EMPTY_PORTAL = { carts: [], codes: [], payouts: [], operators: [], fleet: [], locations: [], team: null, emails: null, reminders: null };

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
  const { session: operatorSession, linkError, available: signInAvailable } = useOperatorSession(operatorMode);
  const [panels, setPanels] = useState(null);
  useEffect(() => {
    if (operatorMode && !panels) loadOperatorPanels().then(setPanels, (err) => console.error('The Operator Portal could not load:', err));
  }, [operatorMode, panels]);
  const { CodesPanel, ReportsPanel, CartsPanel, FleetPanel, LocationsPanel, ReturnPanel, ScannerModal, TeamPanel, EmailsPanel, TransferModal, CancelBookingModal, PlaceSettings, RentalRatesEditor, ServiceSettings, TimesEditor, ListingSettings } = panels || NO_PANELS;
  const [liveStatus, setLiveStatus] = useState({ loading: false, error: '', loadedAt: null });
  const [signInNotice, setSignInNotice] = useState('');
  // Links from emails: ?waiver=ID&t=TOKEN (rider form), ?checkin=ID (QR scan), ?tab=requests (approvals), ?resume=ID&t=TOKEN (saved cart)
  const [deepLink] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    const checkin = p.get('checkin');
    try {
      if (checkin) window.sessionStorage.setItem('wheelz_checkin', checkin); // survives the sign-in redirect
    } catch {
      // Ignore storage errors
    }
    return { waiverId: p.get('waiver'), waiverToken: p.get('t'), tab: p.get('tab'), resumeId: p.get('resume') };
  });
  const [operatorTab, setOperatorTab] = useState(deepLink.tab === 'requests' ? 'requests' : 'manifest');
  const [checkinId, setCheckinId] = useState(() => {
    try {
      return window.sessionStorage.getItem('wheelz_checkin');
    } catch {
      return null;
    }
  });
  const [role, setRole] = useState(null); // 'admin' | 'operator' | 'staff'
  const [liveOfferings, setLiveOfferings] = useState(null);
  const [changeRequests, setChangeRequests] = useState([]);
  const [draftNote, setDraftNote] = useState('');
  const [portalNotice, setPortalNotice] = useState({ type: '', text: '' });
  const [portalBusy, setPortalBusy] = useState('');
  const [waiverSign, setWaiverSign] = useState(() =>
    deepLink.waiverId && deepLink.waiverToken ? { id: deepLink.waiverId, token: deepLink.waiverToken } : null
  );
  const [waiverReviewId, setWaiverReviewId] = useState(null);
  const t = I18N[lang] || I18N.en;

  // What customers see. Kept apart from config.offerings, which is the portal's (possibly unsaved) draft.
  const [storeOfferings, setStoreOfferings] = useState(DEFAULT_OFFERINGS);
  const [resumeCart, setResumeCart] = useState(null);
  const [storeNotice, setStoreNotice] = useState('');
  const [storeStock, setStoreStock] = useState({ locations: DEFAULT_LOCATIONS, busy: [] });
  // "/" is Cataño, /srpr is Loíza + Old San Juan, /all is everything
  const [pageSlug] = useState(() => {
    const slug = window.location.pathname.slice(1);
    if (!(slug in MOVED)) return slug;
    window.history.replaceState({}, '', `/${MOVED[slug]}${window.location.search}`); // old addresses keep working
    return MOVED[slug];
  });
  const pagePlaces = PAGES[pageSlug];
  const pageLocation = (pagePlaces?.length === 1 && storeStock.locations.find((l) => l.id === pagePlaces[0])) || null;
  const storeConfig = useMemo(() => {
    const here = pagePlaces ? storeOfferings.filter((o) => o.type !== 'multi_leg_bundle' && placesOf(o).some((p) => pagePlaces.includes(p))) : [];
    return { ...config, offerings: here.length ? here : storeOfferings };
  }, [config, storeOfferings, pagePlaces]);
  const applyStore = (d) => {
    setStoreOfferings(d.offerings);
    setStoreStock({ locations: d.locations || DEFAULT_LOCATIONS, busy: d.busy || [] });
  };
  // /<slug> is one experience on sale; /plan is the visitor's saved ones. Any other address shows the list, as before.
  const [storeLoaded, setStoreLoaded] = useState(false);
  const [plan, setPlan] = useState(readPlan);
  const ownPage = Boolean(pageSlug) && !pagePlaces && pageSlug !== 'all';
  const linked = useMemo(() => (ownPage && pageSlug !== 'plan' && storeOfferings.find((o) => slugOf(o) === pageSlug)) || null, [ownPage, pageSlug, storeOfferings]);
  const shown = useMemo(() => {
    if (linked) return [linked];
    const planned = pageSlug === 'plan' ? plan.map((slug) => storeOfferings.find((o) => slugOf(o) === slug)).filter(Boolean) : [];
    return planned.length ? planned : null;
  }, [linked, pageSlug, plan, storeOfferings]);

  const [operatorScope, setOperatorScope] = useState(null); // partner operator's name, or null for the Wheelz team
  const [closedBookings, setClosedBookings] = useState([]);
  const [portal, setPortal] = useState(EMPTY_PORTAL);
  const [cancelTarget, setCancelTarget] = useState(null);
  const [transferOpen, setTransferOpen] = useState(false);
  const [rides, setRides] = useState([]); // what an operator can move their guests to
  const operatorNames = useMemo(() => Object.fromEntries(portal.operators.map((o) => [o.code, o.name])), [portal.operators]);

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
    return [];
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

  useEffect(() => {
    if (deepLink.waiverId || deepLink.resumeId) window.history.replaceState({}, '', window.location.pathname);
  }, [deepLink]);

  // Storefront shows the live catalog — the same prices the server charges
  useEffect(() => {
    const loadStore = async () => {
      const d = await fetchCatalog();
      applyStore(d);
      setConfig((prev) => ({ ...prev, cashEnabled: d.cashEnabled !== false }));
      if (!deepLink.resumeId) return;
      try {
        const { cart } = await fetchCart(deepLink.resumeId, deepLink.waiverToken || '');
        if (cart.lang) setLang(cart.lang);
        setResumeCart(cart);
      } catch (err) {
        setStoreNotice(err.message);
      }
    };
    loadStore().catch(() => {}).finally(() => setStoreLoaded(true));
  }, [deepLink]);

  const waiverReviewBooking = useMemo(() => bookings.find((b) => b.id === waiverReviewId) || null, [bookings, waiverReviewId]);

  // Edits in Offerings are a draft until published (admin, operator) or approved (staff request)
  const draftChanges = useMemo(
    () => (liveOfferings ? describeCatalogChanges(liveOfferings, config.offerings) : []),
    [liveOfferings, config.offerings]
  );

  const notify = (type, text) => {
    setPortalNotice({ type, text });
    if (type === 'ok') setTimeout(() => setPortalNotice((n) => (n.text === text ? { type: '', text: '' } : n)), 5000);
  };

  const runPortalAction = async (key, action, payload) => {
    setPortalBusy(key);
    try {
      return await portalAction(operatorSession.access_token, action, payload);
    } catch (err) {
      notify('error', err.message);
      return null;
    } finally {
      setPortalBusy('');
    }
  };

  const applyLiveCatalog = (offerings) => {
    setLiveOfferings(offerings);
    setConfig((prev) => ({ ...prev, offerings }));
  };
  const refreshStore = () => fetchCatalog().then(applyStore).catch(() => {});

  const handlePublishDraft = async () => {
    const res = await runPortalAction('publish', 'publishCatalog', { offerings: config.offerings });
    if (!res) return;
    applyLiveCatalog(res.catalog.offerings);
    refreshStore();
    notify('ok', 'Published. Customers now see and pay the new prices.');
  };

  const handleSubmitDraft = async () => {
    const res = await runPortalAction('suggest', 'suggestChanges', { offerings: config.offerings, note: draftNote });
    if (!res) return;
    setChangeRequests((prev) => [res.request, ...prev]);
    setDraftNote('');
    applyLiveCatalog(liveOfferings);
    notify('ok', 'Sent for approval.');
  };

  const handleDiscardDraft = () => liveOfferings && applyLiveCatalog(liveOfferings);

  const handleCollectCash = async (bookingId) => {
    const data = await runPortalAction(`cash-${bookingId}`, 'collectCash', { bookingId });
    if (!data) return;
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? { ...b, ...data.booking } : b)));
    notify('ok', `Cash recorded for ${bookingId}. The guest was emailed a receipt.`);
  };

  const handleCancelCash = async (bookingId) => {
    const data = await runPortalAction(`cash-${bookingId}`, 'cancelCashBooking', { bookingId });
    if (!data) return;
    moveToClosed(data.canceled);
    notify('ok', `Booking ${bookingId} canceled. Its seats are open again.`);
  };

  const moveToClosed = (update) => {
    const b = bookings.find((x) => x.id === update.id);
    if (b) setClosedBookings((prev) => [{ ...b, ...update }, ...prev]);
    setBookings((prev) => prev.filter((x) => x.id !== update.id));
    if (waiverReviewId === update.id) setWaiverReviewId(null);
  };

  // Admins and operators cancel and refund; staff send a request
  const handleCancelBooking = async ({ refund, expectedRefund, reason }) => {
    const { id } = cancelTarget;
    if (role !== 'staff') {
      const data = await runPortalAction('cancel', 'cancelPaidBooking', { bookingId: id, refund, expectedRefund, reason });
      if (!data) return;
      moveToClosed({ ...data.canceled, cancelReason: reason });
      notify('ok', `Booking ${id} canceled. The guest was emailed.`);
    } else {
      const data = await runPortalAction('cancel', 'requestCancel', { bookingId: id, note: reason });
      if (!data) return;
      setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, ...data.cancelRequest } : b)));
      notify('ok', 'Request sent.');
    }
    setCancelTarget(null);
  };

  const handleDeclineCancel = async (bookingId) => {
    const data = await runPortalAction(`decline-${bookingId}`, 'declineCancel', { bookingId });
    if (!data) return;
    setBookings((prev) => prev.map((b) => (b.id === bookingId ? { ...b, ...data.cancelRequest } : b)));
    notify('ok', 'Request declined. The booking stays active.');
  };

  // Admin: a test booking stays on the list and is left out of reports, the Collected tile, commissions and operator shares
  const handleMarkTest = async (bookingId, test) => {
    const data = await runPortalAction(`test-${bookingId}`, 'markTest', { bookingId, test });
    if (!data) return;
    const patch = (list) => list.map((b) => (b.id === bookingId ? { ...b, ...data.booking } : b));
    setBookings(patch);
    setClosedBookings(patch);
    setPortal((prev) => ({ ...prev, codes: data.codes, payouts: data.payouts }));
    notify('ok', test ? `${bookingId} marked as test.` : `${bookingId} is no longer a test.`);
  };

  const handleCheckStripe = async () => {
    const data = await runPortalAction('sync', 'syncPayments', {});
    if (!data) return;
    if (data.fixed.length) await loadLiveBookings();
    const failed = data.failed ? ` ${data.failed} could not be checked (usually old test bookings).` : '';
    notify('ok', (data.fixed.length ? `Recovered paid bookings: ${data.fixed.join(', ')}.` : 'No missing payments found.') + failed);
  };

  /** Saves from the codes, scooter and team tabs all return the refreshed list. */
  const savePortal = async (action, payload, message) => {
    const data = await runPortalAction(action, action, payload);
    if (!data) return false;
    const { catalog, ...lists } = data;
    setPortal((prev) => ({ ...prev, ...lists }));
    if (catalog) applyLiveCatalog(catalog.offerings);
    if (catalog || lists.locations) refreshStore();
    notify('ok', message);
    return true;
  };

  const patchBooking = (patch) => setBookings((prev) => prev.map((b) => (b.id === patch.id ? { ...b, ...patch } : b)));

  const handleReturn = async (payload) => {
    const data = await runPortalAction('recordReturn', 'recordReturn', payload);
    if (!data) return false;
    patchBooking(data.patch);
    setPortal((prev) => ({ ...prev, fleet: data.fleet }));
    if (data.lateFailed) notify('error', data.lateFailed);
    else if (data.photosFailed) notify('error', `The return was saved, but ${data.photosFailed} photo(s) were not.`);
    else notify('ok', `${payload.bookingId} returned.`);
    return data;
  };

  const handleLateCash = async (payload) => {
    const data = await runPortalAction('lateCash', 'lateCash', payload);
    if (!data) return;
    patchBooking(data.patch);
    notify('ok', `Late charge collected for ${payload.bookingId}.`);
  };

  const handleSettleDeposit = async (payload) => {
    const data = await runPortalAction('settleDeposit', 'settleDeposit', payload);
    if (!data) return;
    patchBooking(data.patch);
    notify('ok', payload.amount > 0 ? `Deposit returned for ${payload.bookingId}.` : `Deposit kept for ${payload.bookingId}.`);
  };

  const [scannerOpen, setScannerOpen] = useState(false);
  const handleScanned = async (id) => {
    const match = (b) => b.id === id;
    let open = bookings;
    let closed = closedBookings;
    if (![...open, ...closed].some(match)) {
      const data = await loadLiveBookings(); // it may be minutes old
      open = data?.bookings || [];
      closed = data?.closedBookings || [];
    }
    if (open.some(match)) {
      setPortalNotice({ type: '', text: '' });
      setScannerOpen(false);
      setWaiverReviewId(id);
      return '';
    }
    return closed.some(match) ? `Booking ${id} was canceled.` : `Booking ${id} not found.`;
  };

  const handleRecordPayout = async (code, reference) => {
    const data = await runPortalAction('saveCode', 'recordPayout', { partnerCode: code.code, expectedAmount: code.owed, reference });
    if (!data) return false;
    setPortal((prev) => ({ ...prev, ...data }));
    notify('ok', code.email ? 'Paid. Statement emailed.' : 'Paid.');
    return true;
  };

  const handleSendOffer = async (cart, percent) => {
    const data = await runPortalAction(`offer-${cart.id}`, 'sendOffer', { cartId: cart.id, percent });
    if (!data) return;
    setPortal((prev) => ({ ...prev, ...data }));
    notify('ok', `${percent}% offer sent to ${cart.guestEmail}.`);
  };

  const handleReviewRequest = async (requestId, decision, note) => {
    const res = await runPortalAction(`review-${requestId}`, 'reviewRequest', { requestId, decision, note });
    if (!res) return;
    setChangeRequests((prev) => prev.map((r) => (r.id === requestId ? res.request : r)));
    if (res.catalog) {
      applyLiveCatalog(res.catalog.offerings);
      refreshStore();
    }
    notify('ok', decision === 'approve' ? 'Approved and published.' : 'Request declined.');
  };

  const handleToggleDockVerify = async (waiverId, verified) => {
    const res = await runPortalAction(waiverId, 'verifyDock', { waiverId, verified });
    if (!res) return;
    const stamp = verified ? { dockVerifiedAt: new Date().toISOString(), dockVerifiedBy: operatorSession.user?.email } : { dockVerifiedAt: null, dockVerifiedBy: null };
    setBookings((prev) =>
      prev.map((b) => ({ ...b, waivers: (b.waivers || []).map((w) => (w.id === waiverId ? { ...w, ...stamp } : w)) }))
    );
  };

  const handleWaiverSigned = (summary) => {
    setBookings((prev) => prev.map((b) => (b.id === summary.id ? { ...b, waiversSigned: summary.signedCount, secondRidersSigned: (summary.secondRiders || []).length } : b)));
  };

  const clearCheckin = () => {
    setCheckinId(null);
    try {
      window.sessionStorage.removeItem('wheelz_checkin');
    } catch {
      // Ignore storage errors
    }
  };

  const updateOffering = (idx, patch) =>
    setConfig((prev) => ({ ...prev, offerings: prev.offerings.map((o, i) => (i === idx ? { ...o, ...patch } : o)) }));

  const handleDeleteOffering = (offeringId) => {
    setConfig((prev) => {
      if (prev.offerings.length <= 1) return prev;
      return {
        ...prev,
        offerings: prev.offerings.filter((o) => o.id !== offeringId)
      };
    });
  };

  const [newTemplateType, setNewTemplateType] = useState('fixed_slot_activity');
  const [newTitleEn, setNewTitleEn] = useState('');
  const [newHighlightEn, setNewHighlightEn] = useState('');
  const [newBasePrice, setNewBasePrice] = useState(95);
  const [newCapacity, setNewCapacity] = useState(8);
  const [newTimes, setNewTimes] = useState(DAILY_LAUNCH_TIMES);
  const [newPlace, setNewPlace] = useState(DEFAULT_LOCATIONS[0].address);
  const [newRates, setNewRates] = useState({ hourlyRate: 0, firstDayRate: 0, additionalDayRate: 0 });
  const [newFees, setNewFees] = useState([
    createFee('draft-1', 'Security Deposit', 75, true, false),
    createFee('draft-2', 'Damage Waiver', 15, false, false)
  ]);
  const [templateAddedBanner, setTemplateAddedBanner] = useState('');
  const [openOffering, setOpenOffering] = useState(null); // offering id, or 'new'

  const handleCreateOfferingFromTemplate = (e) => {
    e.preventDefault();
    if (!newTitleEn.trim()) return;
    const preset = TEMPLATE_PRESETS.find((p) => p.type === newTemplateType) || TEMPLATE_PRESETS[0];

    const created = {
      id: `custom-${Date.now()}`,
      type: newTemplateType,
      status: 'draft', // not on the homepage or on sale until its status is switched
      titleEn: newTitleEn.trim(),
      titleEs: newTitleEn.trim(),
      durationEn: preset.defaultDuration,
      durationEs: preset.defaultDuration,
      pricePerGuest: Number(newBasePrice) || 50,
      maxCapacityPerSlot: Number(newCapacity) || 10,
      ...(newTemplateType === 'duration_rental' ? newRates : {}),
      maxFleetCount: Number(newCapacity) || 10,
      meetingPoint: newPlace.trim() || DEFAULT_LOCATIONS[0].address,
      ...(newTemplateType === 'fixed_slot_activity' ? { times: newTimes } : {}),
      highlightEn: newHighlightEn.trim(),
      highlightEs: newHighlightEn.trim(),
      badgeEn: preset.badgeEn,
      badgeEs: preset.badgeEs,
      visualGradient: preset.visualGradient,
      tagPattern: preset.tagPattern,
      fees: newFees.map((f, index) => ({ ...f, id: `fee-${Date.now()}-${index}` }))
    };

    setConfig((prev) => ({ ...prev, offerings: [...prev.offerings, created] }));
    setNewTitleEn('');
    setNewHighlightEn('');
    setTemplateAddedBanner(`Added "${created.titleEn}" to the draft.`);
    setOpenOffering(created.id);
    setTimeout(() => setTemplateAddedBanner(''), 5000);
  };


  // Load bookings, waivers, catalog and change requests once an operator is signed in
  const loadLiveBookings = async () => {
    if (!operatorSession) return;
    setLiveStatus((s) => ({ ...s, loading: true, error: '' }));
    try {
      const data = await fetchPortal(operatorSession.access_token);
      setRole(data.role);
      setBookings(data.bookings);
      setClosedBookings(data.closedBookings || []);
      setOperatorScope(data.operatorCode ? data.operatorName : null);
      setRides(data.rides || []);
      setPortal({ ...EMPTY_PORTAL, ...Object.fromEntries(Object.keys(EMPTY_PORTAL).filter((k) => data[k] != null).map((k) => [k, data[k]])) });
      setChangeRequests(data.requests);
      // Keep an unsaved draft; otherwise show the latest live catalog
      setConfig((prev) =>
        !liveOfferings || JSON.stringify(prev.offerings) === JSON.stringify(liveOfferings)
          ? { ...prev, offerings: data.catalog.offerings }
          : prev
      );
      setLiveOfferings(data.catalog.offerings);
      setLiveStatus({ loading: false, error: '', loadedAt: new Date() });
      return data;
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

  // A scanned check-in QR opens that booking's riders straight away
  const checkinOpenedRef = useRef(false);
  useEffect(() => {
    if (checkinOpenedRef.current || !checkinId) return;
    if (bookings.some((b) => b.id === checkinId && b.waivers)) {
      checkinOpenedRef.current = true;
      setWaiverReviewId(checkinId);
      try {
        window.sessionStorage.removeItem('wheelz_checkin'); // open once, not on every reload
      } catch {
        // Ignore storage errors
      }
    }
  }, [checkinId, bookings]);

  const handleOperatorSignOut = async () => {
    await signOutOperator();
    setBookings([]);
    setClosedBookings([]);
    setPortal(EMPTY_PORTAL);
    setOperatorScope(null);
    setLiveOfferings(null);
    setRole(null);
    setChangeRequests([]);
    setOperatorMode(false);
  };

  const isAdmin = role === 'admin';
  const cancelRequests = bookings.filter((b) => b.cancelRequestedBy && (isAdmin || (liveOfferings || []).some((o) => o.id === b.offeringId))); // a combo shared with another company stays with the admins
  const canRun = role === 'admin' || role === 'operator'; // staff ask, these two decide
  const pendingRequests = changeRequests.filter((r) => r.status === 'pending').length + (canRun ? cancelRequests.length : 0);
  const count = (n) => (n > 0 ? ` (${n})` : '');
  const portalTabs = [
    ['manifest', 'Bookings'],
    ...(canRun ? [['carts', `Carts${count(portal.carts.length)}`]] : []),
    ['params', `Offerings${draftChanges.length > 0 ? ' •' : ''}`],
    ['requests', `Requests${count(pendingRequests)}`],
    ['fleet', 'Scooters'],
    ...(canRun ? [['reports', 'Reports'], ['team', 'Team']] : []),
    ...(isAdmin ? [['codes', 'Codes']] : [])
  ];

  return (
    <div className="min-h-screen bg-[#F6F6F6] text-[#3D3D40] flex flex-col justify-between">
      <header className="bg-[#FEC008] sticky top-0 z-30">
        <div className={`${operatorMode ? 'max-w-6xl' : 'max-w-4xl'} mx-auto px-4 sm:px-6 h-16 flex items-center justify-between`}>
          <button type="button" onClick={() => setOperatorMode(false)} className="flex items-center gap-3 text-left cursor-pointer">
            <img src="/wheelz-logo.svg" alt="wheelz" className="h-9 w-auto" />
            <div className="hidden sm:block">
              <span className="text-[12px] font-medium text-[#3D3D40] block leading-none">by descubre cataño</span>
              <span className="text-[11px] text-[#3D3D40]/75 block mt-0.5">{t.locationSub}</span>
            </div>
          </button>

          <div className="flex items-center gap-4">
            {operatorMode && (
              <button
                type="button"
                onClick={() => setOperatorMode(false)}
                className="hidden sm:inline text-xs font-medium text-[#3D3D40]/85 hover:text-[#3D3D40] hover:underline cursor-pointer"
              >
                {lang === 'es' ? 'Ver tienda ↗' : 'Customer storefront ↗'}
              </button>
            )}
            {operatorMode && operatorSession && (
              <button
                type="button"
                onClick={handleOperatorSignOut}
                className="text-xs font-medium text-[#3D3D40]/85 hover:text-[#3D3D40] hover:underline cursor-pointer"
              >
                Sign out
              </button>
            )}
            <div className="inline-flex items-center bg-white border-2 border-[#ECECEC] rounded-full p-0.5">
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${lang === 'en' ? 'bg-[#3D3D40] text-white' : 'text-[#636368]'}`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang('es')}
                className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${lang === 'es' ? 'bg-[#3D3D40] text-white' : 'text-[#636368]'}`}
              >
                ES
              </button>
            </div>
          </div>
        </div>
      </header>

      <main className={`flex-1 ${operatorMode ? 'max-w-6xl' : 'max-w-4xl'} w-full mx-auto px-4 sm:px-6 py-7 sm:py-10`}>
        {!operatorMode ? (
          <div className={`space-y-6 ${ownPage && !shown && !storeLoaded ? 'invisible' : ''}`}>
            {linked ? <OfferingIntro offering={linked} lang={lang} /> : (
            <div className="max-w-2xl space-y-2">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.16em] text-[#F96015]">
                <IconCompass className="w-3.5 h-3.5" />
                <span>{pageLocation ? `${pageLocation.name} • ${pageLocation.address}` : t.heroEyebrow}</span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#3D3D40] leading-[1.12]">{t.heroTitle}</h1>
              <p className="text-sm text-[#636368] leading-relaxed">{t.heroSubtitle}</p>
            </div>
            )}

            {storeNotice && <div className="p-3 rounded-xl bg-[#FFF6D6] border border-[#FEC008] text-xs font-semibold">{storeNotice}</div>}

            <WheelzBookingWidget
              key={resumeCart?.id || 'new'}
              resume={resumeCart}
              config={storeConfig}
              shown={shown}
              locations={storeStock.locations}
              busy={storeStock.busy}
              quickRide={pageLocation}
              bookings={bookings}
              onCreateBooking={(b) => {
                setBookings((prev) => [b, ...prev]);
                refreshStore();
                setPlan(dropFromPlan(plan, slugOf(storeOfferings.find((o) => o.id === b.offeringId)))); // booked: off the plan
              }}
              onOpenWaiverModal={(ref) => setWaiverSign(ref)}
              affiliateId="direct"
              accentColor="#FEC008"
              lang={lang}
            />
          </div>
        ) : !operatorSession ? (
          <OperatorSignIn key={signInNotice || linkError} notice={signInNotice || linkError} available={signInAvailable} />
        ) : (
          <div className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#636368]">wheelz back-office</span>
                <h2 className="font-display text-2xl sm:text-[26px] font-semibold text-[#3D3D40] mt-0.5">Operator Portal</h2>
                <div className="text-xs text-[#636368] mt-1 flex flex-wrap items-center gap-2">
                  <span>{operatorSession.user?.email}</span>
                  {role && (
                    <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#ECECEC] text-[#3D3D40]">
                      {[operatorScope, { admin: 'Admin', operator: 'Operator', staff: 'Staff' }[role]].filter(Boolean).join(' • ')}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                {operatorScope && rides.length > 0 && (
                  <button type="button" onClick={() => setTransferOpen(true)} className="px-5 py-3 rounded-full border border-[#D9D9DB] bg-white text-sm font-semibold cursor-pointer hover:border-[#3D3D40]">
                    Transfer in
                  </button>
                )}
                <button type="button" onClick={() => setScannerOpen(true)} className="w-full sm:w-auto px-8 py-4 rounded-full bg-[#3D3D40] text-white text-base font-bold cursor-pointer hover:opacity-90">
                  Open scanner
                </button>
              </div>
            </div>
            <div>
              <div className="inline-flex flex-wrap bg-white p-1 rounded-2xl sm:rounded-full border border-[#ECECEC]">
                {portalTabs.map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setOperatorTab(key)}
                    className={`px-3.5 py-1.5 rounded-full text-xs cursor-pointer ${operatorTab === key ? 'bg-[#FEC008] text-[#3D3D40] font-semibold' : 'text-[#636368] font-medium hover:text-[#3D3D40]'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {portalNotice.text && (
              <div
                className={`p-3 rounded-xl border-2 text-xs font-bold flex items-center justify-between gap-3 ${
                  portalNotice.type === 'error' ? 'bg-[#FDEDEB] border-[#F96015] text-[#D9251C]' : 'bg-[#F3F8E6] border-[#5F7F16] text-[#3D3D40]'
                }`}
              >
                <span>{portalNotice.text}</span>
                <button type="button" onClick={() => setPortalNotice({ type: '', text: '' })} className="cursor-pointer" aria-label="Dismiss">
                  ✕
                </button>
              </div>
            )}

            {operatorTab === 'manifest' && (
              <BookingsTable
                isAdmin={isAdmin}
                canRun={canRun}
                closedBookings={closedBookings}
                offerings={liveOfferings || []}
                operatorNames={operatorNames}
                onCheckStripe={handleCheckStripe}
                onMarkTest={handleMarkTest}
                onCancelPaid={setCancelTarget}
                bookings={bookings}
                checkinId={checkinId}
                liveStatus={liveStatus}
                busyKey={portalBusy}
                onRefresh={loadLiveBookings}
                onClearCheckin={clearCheckin}
                onCollect={handleCollectCash}
                onCancel={handleCancelCash}
                onOpenWaivers={(id) => setWaiverReviewId(id)}
              />
            )}

            {operatorTab === 'params' && (
              <div className="bg-white p-6 rounded-2xl border border-[#ECECEC] space-y-6">
                {draftChanges.length > 0 && (
                  <div className="p-4 rounded-2xl border space-y-3 bg-[#FDEDEB] border-[#F96015]">
                    <div className="text-xs font-semibold text-[#D9251C]">
                      Unpublished changes ({draftChanges.length}).
                    </div>
                    <ul className="list-disc pl-5 text-xs text-[#3D3D40] space-y-0.5">
                      {draftChanges.map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                    {!canRun && (
                      <input
                        type="text"
                        value={draftNote}
                        onChange={(e) => setDraftNote(e.target.value)}
                        placeholder="Note (optional)"
                        className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs"
                      />
                    )}
                    <div className="flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={handleDiscardDraft}
                        className="px-4 py-2 rounded-full border border-[#D9D9DB] bg-white text-xs font-semibold text-[#636368] cursor-pointer"
                      >
                        Discard
                      </button>
                      {canRun ? (
                        <button
                          type="button"
                          onClick={handlePublishDraft}
                          disabled={portalBusy === 'publish'}
                          className="px-4 py-2 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {portalBusy === 'publish' ? 'Publishing…' : 'Publish live'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleSubmitDraft}
                          disabled={portalBusy === 'suggest'}
                          className="px-4 py-2 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold disabled:opacity-50 cursor-pointer"
                        >
                          {portalBusy === 'suggest' ? 'Sending…' : 'Send for approval'}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <button type="button" aria-expanded={openOffering === 'new'} onClick={() => setOpenOffering(openOffering === 'new' ? null : 'new')} className="px-4 py-2 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold cursor-pointer">
                    {openOffering === 'new' ? 'Close' : '+ New offering'}
                  </button>
                  {templateAddedBanner && <span className="text-xs font-semibold text-[#5F7F16]">{templateAddedBanner}</span>}
                </div>

                {openOffering === 'new' && (
                <form onSubmit={handleCreateOfferingFromTemplate} className="p-5 rounded-2xl bg-white border border-[#ECECEC] space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    {TEMPLATE_PRESETS.map((preset) => {
                      const active = newTemplateType === preset.type;
                      return (
                        <button
                          key={preset.type}
                          type="button"
                          onClick={() => setNewTemplateType(preset.type)}
                          className={`p-3 rounded-xl border text-left cursor-pointer ${
                            active ? 'border-[#FEC008] bg-[#FEC008] text-[#3D3D40]' : 'border-[#D9D9DB] bg-white text-[#3D3D40]'
                          }`}
                        >
                          <div className="text-xs font-semibold">{preset.label}</div>
                          <div className={`text-[10px] mt-0.5 ${active ? 'text-[#3D3D40]/75' : 'text-[#636368]'}`}>{preset.examples}</div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-medium uppercase tracking-wide text-[#636368] mb-1">Offering Title (EN) *</label>
                      <input
                        type="text"
                        required
                        placeholder="e.g., Guided Jet Ski Bay Tour or Museum Pass"
                        value={newTitleEn}
                        onChange={(e) => setNewTitleEn(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs font-medium"
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <label className="block text-[11px] font-medium uppercase tracking-wide text-[#636368] mb-1">Description / Highlight</label>
                      <input
                        type="text"
                        placeholder="What is included"
                        value={newHighlightEn}
                        onChange={(e) => setNewHighlightEn(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs"
                      />
                    </div>
                    {newTemplateType !== 'duration_rental' ? (
                      <>
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-medium uppercase tracking-wide text-[#636368] mb-1">Price / Guest ($)</label>
                          <input type="number" step="0.5" min="0" value={newBasePrice} onChange={(e) => setNewBasePrice(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs font-medium tabular-nums" />
                        </div>
                        <div className="sm:col-span-4">
                          <label className="block text-[11px] font-medium uppercase tracking-wide text-[#636368] mb-1">Capacity / Cap</label>
                          <input type="number" min="1" value={newCapacity} onChange={(e) => setNewCapacity(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs font-medium tabular-nums" />
                        </div>
                      </>
                    ) : (
                      <div className="sm:col-span-8"><RentalRatesEditor offering={newRates} onChange={(patch) => setNewRates((r) => ({ ...r, ...patch }))} /></div>
                    )}
                    <div className="sm:col-span-4 flex items-end">
                      <button type="submit" className="w-full py-2.5 px-4 rounded-xl bg-[#FEC008] text-[#3D3D40] font-semibold text-xs cursor-pointer">
                        + Add to Draft
                      </button>
                    </div>
                  </div>

                  {newTemplateType === 'fixed_slot_activity' && <TimesEditor times={newTimes} onChange={setNewTimes} />}
                  <div>
                    <label htmlFor="new-place" className="block text-[11px] font-medium uppercase tracking-wide text-[#636368] mb-1">{newTemplateType === 'duration_rental' ? 'Pickup address' : 'Meeting point'}</label>
                    <input id="new-place" required value={newPlace} onChange={(e) => setNewPlace(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs" />
                  </div>

                  <MultiFeeEditor fees={newFees} onChangeFees={setNewFees} />
                </form>
                )}

                <div className="divide-y divide-[#ECECEC] border-y border-[#ECECEC]">
                  {config.offerings.map((item, idx) => (
                    <div key={item.id}>
                      <button type="button" aria-expanded={openOffering === item.id} onClick={() => setOpenOffering(openOffering === item.id ? null : item.id)} className="w-full py-3 flex items-center justify-between gap-3 text-left cursor-pointer">
                        <span className="min-w-0">
                          <span className="block font-display font-semibold text-sm text-[#3D3D40] truncate">{item.titleEn}</span>
                          <span className="block text-[11px] text-[#636368]">{OFFERING_TYPE_LABELS[item.type] || item.type}{statusOf(item) !== 'bookable' && ` • ${STATUS_LABELS[statusOf(item)]}`}</span>
                        </span>
                        <span className="flex items-center gap-3 shrink-0 text-xs tabular-nums">
                          {item.type === 'duration_rental' ? rentalHeadline(item) : `$${item.pricePerGuest}`}
                          <span aria-hidden="true" className="text-[#636368]">{openOffering === item.id ? '−' : '+'}</span>
                        </span>
                      </button>
                      {openOffering === item.id && (
                    <div className="pb-5 space-y-3.5">
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 flex-1">
                            {[['titleEn', 'Title (EN)'], ['titleEs', 'Título (ES)']].map(([k, name]) => (
                              <label key={k} className="block text-[11px] font-medium uppercase tracking-wide text-[#636368]">
                                {name}
                                <input value={item[k] || ''} onChange={(e) => updateOffering(idx, { [k]: e.target.value })} className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs text-[#3D3D40] normal-case tracking-normal" />
                              </label>
                            ))}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {config.offerings.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDeleteOffering(item.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white hover:bg-[#FDEDEB] text-[#D9251C] border border-[#F5C2BE] text-[11px] font-medium transition-colors cursor-pointer"
                                aria-label={`Delete ${item.titleEn}`}
                              >
                                <IconTrash />
                                <span>Delete</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium uppercase tracking-wide text-[#636368] mb-1">Description (EN)</label>
                          <textarea
                            rows={2}
                            value={item.highlightEn || ''}
                            onChange={(e) => {
                              const updated = [...config.offerings];
                              updated[idx] = { ...item, highlightEn: e.target.value };
                              setConfig({ ...config, offerings: updated });
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs text-[#3D3D40]"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-medium uppercase tracking-wide text-[#636368] mb-1">Descripción (ES)</label>
                          <textarea
                            rows={2}
                            value={item.highlightEs || ''}
                            onChange={(e) => {
                              const updated = [...config.offerings];
                              updated[idx] = { ...item, highlightEs: e.target.value };
                              setConfig({ ...config, offerings: updated });
                            }}
                            className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs text-[#3D3D40]"
                          />
                        </div>

                        {item.type !== 'duration_rental' ? (
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-medium uppercase tracking-wide text-[#636368] mb-1">Price / Guest ($)</label>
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
                                className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs font-medium tabular-nums"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-medium uppercase tracking-wide text-[#636368] mb-1">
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
                                className="w-full px-3 py-2 rounded-xl border border-[#D9D9DB] bg-white text-xs font-medium tabular-nums"
                              />
                            </div>
                          </div>
                        ) : (
                          <RentalRatesEditor offering={item} onChange={(patch) => updateOffering(idx, patch)} />
                        )}
                      </div>

                      <PlaceSettings offering={item} onChange={(patch) => updateOffering(idx, patch)} />
                      {isAdmin && <ServiceSettings offering={item} operators={portal.operators} locations={portal.locations} onChange={(patch) => updateOffering(idx, patch)} />}
                      <ListingSettings offering={item} lang={lang} onChange={(patch) => updateOffering(idx, patch)} onUpload={canRun ? async (image) => (await runPortalAction('photo', 'uploadOfferingImage', { image }))?.url || '' : null} />

                      <MultiFeeEditor
                        fees={item.fees || []}
                        onChangeFees={(nextFees) => {
                          const updated = [...config.offerings];
                          updated[idx] = { ...item, fees: nextFees };
                          setConfig({ ...config, offerings: updated });
                        }}
                      />
                    </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {operatorTab === 'requests' && (
              <div className="space-y-3">
                {canRun && cancelRequests.map((b) => (
                  <div key={b.id} className="bg-white p-4 rounded-2xl border border-[#F5C2BE] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="text-xs space-y-0.5">
                      <div className="font-semibold">Cancel {b.id}? {b.guestName}, ${b.totalAmount.toFixed(2)} • {b.paymentMethod === 'cash' ? 'Cash paid' : 'Card paid'}</div>
                      <div className="text-[#636368]">{b.title} • {b.scheduleSummary}</div>
                      <div className="text-[#636368]">{b.cancelRequestedBy}: “{b.cancelRequestNote}”</div>
                    </div>
                    <div className="flex gap-2 shrink-0">
                      <button type="button" disabled={portalBusy === `decline-${b.id}`} onClick={() => handleDeclineCancel(b.id)} className="px-4 py-2 rounded-full border border-[#D9D9DB] text-xs font-semibold text-[#636368] disabled:opacity-50 cursor-pointer">
                        Keep booking
                      </button>
                      <button type="button" onClick={() => setCancelTarget(b)} className="px-4 py-2 rounded-full bg-[#D9251C] text-white text-xs font-semibold cursor-pointer">
                        Cancel &amp; refund
                      </button>
                    </div>
                  </div>
                ))}
                {changeRequests.length === 0 && !(canRun && cancelRequests.length) && (
                  <div className="p-6 rounded-2xl border border-dashed border-[#D9D9DB] bg-white text-center text-xs text-[#636368]">
                    No requests.
                  </div>
                )}
                {changeRequests.map((r) => (
                  <ChangeRequestCard
                    key={r.id}
                    request={r}
                    isAdmin={canRun}
                    liveOfferings={liveOfferings}
                    busy={portalBusy === `review-${r.id}`}
                    onReview={handleReviewRequest}
                  />
                ))}
              </div>
            )}

            {operatorTab === 'reports' && canRun && (
              <ReportsPanel
                isAdmin={isAdmin}
                generatedBy={operatorSession.user?.email}
                runReport={(from, to) => runPortalAction('report', 'report', { from, to })}
                operatorNames={operatorNames}
              />
            )}

            {operatorTab === 'carts' && canRun && <CartsPanel carts={portal.carts} reminders={portal.reminders} busyKey={portalBusy} onSend={handleSendOffer} />}

            {operatorTab === 'fleet' && isAdmin && (
              <LocationsPanel
                locations={portal.locations}
                operators={portal.operators}
                available={(id) => scootersAt(id, liveOfferings || [], portal.locations)}
                busy={portalBusy === 'saveLocation'}
                onSave={(location) => savePortal('saveLocation', { location }, `${location.name} saved.`)}
              />
            )}
            {operatorTab === 'fleet' && (
              <FleetPanel
                fleet={portal.fleet}
                locations={portal.locations}
                operators={portal.operators}
                isAdmin={isAdmin}
                canEdit={canRun}
                busy={portalBusy}
                onSave={(scooter) => savePortal('saveScooter', { scooter }, `Scooter ${scooter.id} saved.`)}
                onLog={(entry) => savePortal('logMaintenance', entry, 'Maintenance saved.')}
              />
            )}

            {operatorTab === 'team' && canRun && (
              <TeamPanel
                team={portal.team}
                operators={portal.operators}
                scope={operatorScope || (isAdmin ? null : 'Wheelz')}
                busy={Boolean(portalBusy)}
                onSave={(member) => savePortal('saveMember', { member }, `${member.email} saved.`)}
                onRemove={(email) => savePortal('removeMember', { email }, `${email} removed.`)}
                onSaveOperator={(operator) => savePortal('saveOperator', { operator }, `${operator.name} saved.`)}
              />
            )}
            {operatorTab === 'team' && isAdmin && (
              <EmailsPanel emails={portal.emails} team={portal.team} operators={portal.operators} locations={portal.locations} busy={Boolean(portalBusy)} onSave={(emails) => savePortal('saveEmails', { emails }, 'Emails saved.')} onSaveAlerts={(email, alerts) => savePortal('saveAlerts', { email, alerts }, 'Emails saved.')} onSavePlaces={(email, places) => savePortal('saveAlertPlaces', { email, places }, 'Emails saved.')} />
            )}

            {operatorTab === 'codes' && isAdmin && (
              <CodesPanel
                codes={portal.codes}
                payouts={portal.payouts}
                offerings={liveOfferings || []}
                origin={window.location.origin}
                busy={portalBusy === 'saveCode' || portalBusy === 'deleteCode'}
                onSave={(code) => savePortal('saveCode', { code }, `${code.code} saved.`)}
                onDelete={(code) => savePortal('deleteCode', { code: code.code }, `${code.code} deleted.`)}
                onPayout={handleRecordPayout}
              />
            )}
          </div>
        )}
      </main>

      <footer className="border-t border-[#ECECEC] bg-[#F6F6F6] py-6 mt-10">
        <div className={`${operatorMode ? 'max-w-6xl' : 'max-w-4xl'} mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#636368]`}>
          <div>© {new Date().getFullYear()} wheelz by descubre cataño • {t.locationSub}</div>
          <button
            type="button"
            onClick={() => setOperatorMode((prev) => !prev)}
            className="inline-flex items-center gap-1.5 text-[#636368] hover:text-[#3D3D40] cursor-pointer"
          >
            <IconLock />
            <span>{operatorMode ? t.exitOperator : t.operatorPortal}</span>
          </button>
        </div>
      </footer>

      {waiverSign && (
        <WaiverSignModal
          key={`${waiverSign.id}-${waiverSign.token}`}
          bookingId={waiverSign.id}
          token={waiverSign.token}
          lang={lang}
          onClose={() => {
            setWaiverSign(null);
            if (operatorMode && operatorSession) loadLiveBookings();
          }}
          onSigned={handleWaiverSigned}
        />
      )}

      {cancelTarget && (
        <CancelBookingModal
          booking={cancelTarget}
          isAdmin={canRun}
          busy={portalBusy === 'cancel'}
          error={portalNotice.type === 'error' ? portalNotice.text : ''}
          onClose={() => setCancelTarget(null)}
          onConfirm={handleCancelBooking}
        />
      )}

      {scannerOpen && <ScannerModal onFound={handleScanned} onClose={() => setScannerOpen(false)} />}
      {transferOpen && (
        <TransferModal
          rides={rides}
          name={operatorScope}
          locations={portal.locations}
          run={(payload) => portalAction(operatorSession.access_token, 'transferIn', payload)}
          onClose={() => setTransferOpen(false)}
          onDone={(data) => {
            setTransferOpen(false);
            loadLiveBookings();
            notify('ok', `${data.bookingId} booked.`);
          }}
        />
      )}

      {waiverReviewBooking && !waiverSign && (
        <WaiverReviewModal
          booking={waiverReviewBooking}
          busyId={portalBusy}
          onClose={() => setWaiverReviewId(null)}
          onToggleVerify={handleToggleDockVerify}
          onSignAtDock={() => setWaiverSign({ id: waiverReviewBooking.id, token: waiverReviewBooking.waiverToken })}
          onCollectCash={handleCollectCash}
          onCancelCash={handleCancelCash}
        >
          {waiverReviewBooking.paymentStatus === 'paid' && (
            <ReturnPanel booking={waiverReviewBooking} fleet={portal.fleet} busyKey={portalBusy} onReturn={handleReturn} onSettle={handleSettleDeposit} onLateCash={handleLateCash} />
          )}
          {portalNotice.type === 'error' && <div role="alert" className="p-3 rounded-xl bg-[#FDEDEB] text-xs font-bold text-[#D9251C]">{portalNotice.text}</div>}
        </WaiverReviewModal>
      )}
    </div>
  );
}