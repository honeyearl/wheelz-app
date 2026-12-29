// ============================================================================
// RIDER ID + SAFETY WAIVER (customer form) and WAIVER REVIEW (operator view)
// Signatures and ID photos are saved privately in Supabase via /api/waivers.
// ============================================================================
import React, { useEffect, useRef, useState } from 'react';
import { WAIVER_COPY } from '../shared/waiver.js';
import { AGREEMENTS, formOf, formVersion, agreementVersion } from '../shared/agreements.js';
import { formatPhone } from './Manifests.jsx';
import { ageOn, ADULT_AGE } from '../shared/age.js';
import { fetchWaiverBooking, submitWaiver } from './api.js';

const EXTRA = {
  en: {
    loading: 'Loading your booking…',
    progress: (n, q) => `${n} of ${q} riders signed`,
    allSigned: 'Every rider on this booking has signed. You are all set.',
    thanks: (name) => `Thank you, ${name}. Your waiver and ID were received.`,
    emailed: 'A copy was emailed to the booking contact.',
    another: 'Sign for another rider',
    close: 'Close',
    cancel: 'Cancel',
    sending: 'Saving…',
    photoError: 'We could not read that photo. Please take a new photo or use a JPG/PNG.',
    secondProgress: (n, q) => `${n} of ${q} second riders signed`,
    anotherSecond: 'Sign the second rider form',
    riderTab: 'Rider',
    secondTab: 'Second rider (jumpseat)',
    submitSecond: 'Submit Signed Form',
    // Field names as printed on the forms
    field: {
      name: 'Full legal name', secondName: 'Second rider full legal name', dob: 'Date of birth', bookingNo: 'Booking No.', wheelzPhone: 'WHEELZ phone',
      contact: 'Emergency contact', phone: 'Phone', rental: 'Rental', guided: 'Guided tour', jumpSeat: 'Second rider on jumpseat (Second Rider Form required)',
      primary: 'Primary rider', adult: 'Supervising adult', guardian: 'Parent or legal guardian name (if under 21)',
      signature: 'Rider signature', secondSignature: 'Second rider signature', guardianSignature: 'Parent or legal guardian signature (if under 21)'
    },
    err: {
      name: 'Please enter your full legal name.', dob: 'Please enter a valid date of birth.', contact: 'Please enter an emergency contact.',
      phone: 'Please enter a phone number for the emergency contact.', adult: 'Please enter the supervising adult.', guardian: 'Please enter the parent or legal guardian name.',
      agree: 'Please check the box to accept.', id: 'Please upload a photo of your ID.', sign: 'Please sign inside the signature box.',
      guardianSign: 'The parent or legal guardian must sign inside their signature box.'
    }
  },
  es: {
    loading: 'Cargando tu reserva…',
    progress: (n, q) => `${n} de ${q} participantes firmaron`,
    allSigned: 'Todos los participantes de esta reserva firmaron. ¡Listo!',
    thanks: (name) => `Gracias, ${name}. Recibimos tu relevo e identificación.`,
    emailed: 'Enviamos una copia al contacto de la reserva.',
    another: 'Firmar por otro participante',
    close: 'Cerrar',
    cancel: 'Cancelar',
    sending: 'Guardando…',
    photoError: 'No pudimos leer esa foto. Toma otra foto o usa JPG/PNG.',
    secondProgress: (n, q) => `${n} de ${q} segundos participantes firmaron`,
    anotherSecond: 'Firmar el formulario de segundo participante',
    riderTab: 'Participante',
    secondTab: 'Segundo participante (asiento auxiliar)',
    submitSecond: 'Enviar Formulario Firmado',
    field: {
      name: 'Nombre completo', secondName: 'Nombre completo del segundo participante', dob: 'Fecha de nacimiento', bookingNo: 'Reserva núm.', wheelzPhone: 'Tel. de WHEELZ',
      contact: 'Contacto de emergencia', phone: 'Teléfono', rental: 'Alquiler', guided: 'Recorrido guiado', jumpSeat: 'Segundo participante en asiento auxiliar (requiere Formulario de Segundo Participante)',
      primary: 'Participante principal', adult: 'Adulto supervisor', guardian: 'Nombre del padre, madre o tutor legal (si es menor de 21)',
      signature: 'Firma del participante', secondSignature: 'Firma del segundo participante', guardianSignature: 'Firma del padre, madre o tutor legal (si es menor de 21)'
    },
    err: {
      name: 'Escribe tu nombre legal completo.', dob: 'Escribe una fecha de nacimiento válida.', contact: 'Escribe un contacto de emergencia.',
      phone: 'Escribe un teléfono para el contacto de emergencia.', adult: 'Escribe el adulto supervisor.', guardian: 'Escribe el nombre del padre, madre o tutor legal.',
      agree: 'Marca la casilla para aceptar.', id: 'Sube una foto de tu identificación.', sign: 'Firma dentro del recuadro.',
      guardianSign: 'El padre, madre o tutor legal debe firmar en su recuadro.'
    }
  }
};

function IconX({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" className={className} aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function IconCamera({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
      <circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

// Shrinks phone photos (often 5–10 MB) to a sharp ~300 KB JPEG before upload.
export function toJpegDataUrl(src, maxDim = 1600, quality = 0.85) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      const scale = Math.min(1, maxDim / Math.max(w, h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(w * scale);
      canvas.height = Math.round(h * scale);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = reject;
    img.src = src;
  });
}

// Local testing only: a fake ID card so you don't need to photograph a real one.
function sampleIdSvg(name = 'Test Rider') {
  const safe = String(name).slice(0, 26).replace(/[<>&"]/g, '');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="260"><rect width="440" height="260" rx="18" fill="#3D3D40"/><rect x="16" y="16" width="408" height="228" rx="12" fill="#F6F6F6"/><text x="32" y="60" font-family="sans-serif" font-size="16" font-weight="bold" fill="#3D3D40">SAMPLE ID • TESTING ONLY</text><text x="32" y="130" font-family="sans-serif" font-size="22" fill="#3D3D40">${safe}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function ModalShell({ title, subtitle, eyebrow, onClose, children }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-5 overflow-y-auto">
      <div className="bg-white border-2 border-[#FEC008] rounded-3xl max-w-2xl w-full my-6 overflow-hidden shadow-2xl">
        <div className="px-5 py-4 bg-[#F6F6F6] border-b border-[#ECECEC] flex items-center justify-between gap-3">
          <div>
            {eyebrow && <div className="text-[10px] font-bold uppercase tracking-widest text-[#F96015]">{eyebrow}</div>}
            <h3 className="font-display text-xl font-bold text-[#3D3D40]">{title}</h3>
            {subtitle && <p className="text-xs text-[#636368]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white border border-[#D9D9DB] text-[#3D3D40] flex items-center justify-center hover:bg-[#ECECEC] cursor-pointer shrink-0"
            aria-label="Close"
          >
            <IconX />
          </button>
        </div>
        <div className="p-5 sm:p-6 max-h-[82vh] overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
// Customer forms: one person per submission.
// 'rider' = Rental Agreement & Waiver (one per scooter). 'second_rider' = Second Rider Form (one per jump seat).
// ----------------------------------------------------------------------------
export function WaiverSignModal({ bookingId, token, lang = 'en', onClose, onSigned }) {
  const w = WAIVER_COPY[lang] || WAIVER_COPY.en;
  const x = EXTRA[lang] || EXTRA.en;

  const [booking, setBooking] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [done, setDone] = useState(null); // signer name after success
  const [formKey, setFormKey] = useState(0);
  const [pick, setPick] = useState(''); // form chosen by the guest when both kinds are still open

  useEffect(() => {
    let alive = true;
    fetchWaiverBooking(bookingId, token)
      .then((d) => alive && setBooking(d.booking))
      .catch((err) => alive && setLoadError(err.message));
    return () => {
      alive = false;
    };
  }, [bookingId, token]);

  const seats = booking?.jumpSeats || 0;
  const seconds = booking?.secondRiders || [];
  const ridersLeft = booking ? booking.quantity - booking.signedCount : 0;
  const secondsLeft = booking ? seats - seconds.length : 0;
  const remaining = Math.max(0, ridersLeft) + Math.max(0, secondsLeft);
  const kind = ridersLeft <= 0 ? 'second_rider' : secondsLeft <= 0 ? 'rider' : pick || 'rider';
  const form = AGREEMENTS[formOf(kind)];
  const copy = form[lang === 'es' ? 'es' : 'en'];
  const again = (next) => {
    setPick(next);
    setDone(null);
    setFormKey((k) => k + 1);
  };

  return (
    <ModalShell
      eyebrow={`${x.field.bookingNo} ${bookingId} • ${lang.toUpperCase()} ${formVersion(kind, lang)}`}
      title={booking ? copy.title : w.title}
      subtitle={booking ? `${booking.title} • ${booking.scheduleSummary}` : w.subtitle}
      onClose={onClose}
    >
      {loadError ? (
        <div className="p-3 rounded-xl bg-[#FDEDEB] border border-[#F5C2BE] text-xs font-bold text-[#D9251C]">{loadError}</div>
      ) : !booking ? (
        <div className="text-sm text-[#636368]">{x.loading}</div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`font-bold px-3 py-1 rounded-full ${ridersLeft > 0 ? 'bg-[#FDEDEB] text-[#D9251C]' : 'bg-[#F3F8E6] text-[#3D3D40]'}`}>
              {x.progress(booking.signedCount, booking.quantity)}
            </span>
            {seats > 0 && (
              <span className={`font-bold px-3 py-1 rounded-full ${secondsLeft > 0 ? 'bg-[#FDEDEB] text-[#D9251C]' : 'bg-[#F3F8E6] text-[#3D3D40]'}`}>
                {x.secondProgress(seconds.length, seats)}
              </span>
            )}
            {booking.signers.length + seconds.length > 0 && <span className="text-[#636368]">{[...booking.signers, ...seconds].join(', ')}</span>}
          </div>

          {done ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#F3F8E6] border-2 border-[#5F7F16] text-sm text-[#3D3D40]">
                <div className="font-bold">{x.thanks(done)}</div>
                <div className="text-xs mt-1">{remaining > 0 ? '' : `${x.allSigned} `}{x.emailed}</div>
              </div>
              <div className="flex flex-wrap justify-end gap-3">
                {ridersLeft > 0 && (
                  <button type="button" onClick={() => again('rider')} className="px-5 py-2.5 rounded-full bg-[#F96015] text-white text-xs font-bold cursor-pointer">
                    {x.another}
                  </button>
                )}
                {secondsLeft > 0 && (
                  <button type="button" onClick={() => again('second_rider')} className="px-5 py-2.5 rounded-full bg-[#F96015] text-white text-xs font-bold cursor-pointer">
                    {x.anotherSecond}
                  </button>
                )}
                <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-bold cursor-pointer">
                  {x.close}
                </button>
              </div>
            </div>
          ) : remaining <= 0 ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#F3F8E6] border-2 border-[#5F7F16] text-sm font-bold text-[#3D3D40]">{x.allSigned}</div>
              <div className="flex justify-end">
                <button type="button" onClick={onClose} className="px-5 py-2.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-bold cursor-pointer">
                  {x.close}
                </button>
              </div>
            </div>
          ) : (
            <>
              {ridersLeft > 0 && secondsLeft > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  {[['rider', x.riderTab], ['second_rider', x.secondTab]].map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => again(k)}
                      className={`px-3 py-2 rounded-xl border-2 text-xs font-bold cursor-pointer ${kind === k ? 'border-[#FEC008] bg-[#FFF6D6] text-[#3D3D40]' : 'border-[#ECECEC] bg-white text-[#636368]'}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              <WaiverForm
                key={`${kind}-${formKey}`}
                kind={kind}
                copy={copy}
                booking={booking}
                token={token}
                lang={lang}
                defaultName={kind === 'rider' && booking.signedCount === 0 ? booking.guestName : ''}
                onCancel={onClose}
                onSaved={(updated, signerName) => {
                  setBooking(updated);
                  setDone(signerName);
                  onSigned?.(updated);
                }}
              />
            </>
          )}
        </div>
      )}
    </ModalShell>
  );
}

// A box to draw a signature in. `padRef.current` is the canvas (read with toDataURL); onChange(true) once something is drawn.
function SignaturePad({ label, clearLabel, padRef, signed, onChange }) {
  const drawingRef = useRef(false);
  const lastPointRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const ctx = padRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#3D3D40';
  }, [padRef]);

  const point = (e) => {
    const canvas = padRef.current;
    const rect = canvas.getBoundingClientRect();
    const t = e.touches?.[0];
    const cx = t ? t.clientX : e.clientX;
    const cy = t ? t.clientY : e.clientY;
    return { x: ((cx - rect.left) * canvas.width) / rect.width, y: ((cy - rect.top) * canvas.height) / rect.height };
  };
  const startDraw = (e) => {
    if (e.cancelable) e.preventDefault();
    drawingRef.current = true;
    lastPointRef.current = point(e);
  };
  const moveDraw = (e) => {
    if (!drawingRef.current) return;
    if (e.cancelable) e.preventDefault();
    const ctx = padRef.current.getContext('2d');
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    lastPointRef.current = p;
    onChange(true);
  };
  const endDraw = () => {
    drawingRef.current = false;
  };
  const clear = () => {
    const c = padRef.current;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    onChange(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-bold text-[#3D3D40]">{label} *</label>
        <button type="button" onClick={clear} className="text-xs font-bold text-[#D9251C] hover:underline cursor-pointer shrink-0">
          {clearLabel}
        </button>
      </div>
      <div className={`rounded-2xl border-2 bg-white overflow-hidden ${signed ? 'border-[#FEC008]' : 'border-[#D9D9DB]'}`}>
        <canvas
          ref={padRef}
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
  );
}

const fieldCls = 'w-full px-3.5 py-2.5 rounded-xl border-2 border-[#D9D9DB] focus:border-[#FEC008] focus:outline-none text-sm font-semibold bg-white';

function Field({ label, required = true, className = '', children }) {
  return (
    <label className={`block ${className}`}>
      <span className="block text-xs font-bold text-[#3D3D40] mb-1">{label}{required ? ' *' : ''}</span>
      {children}
    </label>
  );
}

function WaiverForm({ kind, copy, booking, token, lang, defaultName, onCancel, onSaved }) {
  const w = WAIVER_COPY[lang] || WAIVER_COPY.en;
  const x = EXTRA[lang] || EXTRA.en;
  const f = x.field;
  const second = kind === 'second_rider';
  const seats = booking.jumpSeats || 0;
  const everyScooter = seats >= booking.quantity; // each rider carries a second rider
  const seatsOpen = (booking.carrying || 0) < seats;

  const [legalName, setLegalName] = useState(defaultName || '');
  const [dob, setDob] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [jumpSeat, setJumpSeat] = useState(false);
  const [primaryRider, setPrimaryRider] = useState(booking.guestName || '');
  const [supervisingAdult, setSupervisingAdult] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [idPhoto, setIdPhoto] = useState('');
  const [idLabel, setIdLabel] = useState('');
  const [hasSignature, setHasSignature] = useState(false);
  const [hasGuardianSignature, setHasGuardianSignature] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const canvasRef = useRef(null);
  const guardianRef = useRef(null);
  const age = ageOn(dob);
  const minor = second && age !== null && age < ADULT_AGE;

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    try {
      setIdPhoto(await toJpegDataUrl(url));
      setIdLabel(file.name || 'ID photo');
      setErrorMsg('');
    } catch {
      setErrorMsg(x.photoError);
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  const applySampleId = async () => {
    setIdPhoto(await toJpegDataUrl(sampleIdSvg(legalName || booking.guestName)));
    setIdLabel('Sample ID (testing only)');
    setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (legalName.trim().length < 3) return setErrorMsg(x.err.name);
    if (age === null) return setErrorMsg(x.err.dob);
    if (emergencyContact.trim().length < 2) return setErrorMsg(x.err.contact);
    if (emergencyPhone.replace(/\D/g, '').length < 7) return setErrorMsg(x.err.phone);
    if (minor && supervisingAdult.trim().length < 3) return setErrorMsg(x.err.adult);
    if (minor && guardianName.trim().length < 3) return setErrorMsg(x.err.guardian);
    if (!agreed) return setErrorMsg(x.err.agree);
    if (!second && !idPhoto) return setErrorMsg(x.err.id);
    if (!hasSignature) return setErrorMsg(x.err.sign);
    if (minor && !hasGuardianSignature) return setErrorMsg(x.err.guardianSign);

    setSaving(true);
    setErrorMsg('');
    try {
      const { booking: updated } = await submitWaiver({
        bookingId: booking.id,
        token,
        kind,
        legalName: legalName.trim(),
        dob,
        emergencyContact: emergencyContact.trim(),
        emergencyPhone: emergencyPhone.trim(),
        agreed: true,
        lang,
        signature: canvasRef.current.toDataURL('image/png'),
        ...(second
          ? {
              primaryRider: primaryRider.trim(),
              supervisingAdult: supervisingAdult.trim(),
              guardianName: minor ? guardianName.trim() : '',
              guardianSignature: minor ? guardianRef.current.toDataURL('image/png') : ''
            }
          : { idPhoto, jumpSeat: everyScooter || jumpSeat })
      });
      onSaved(updated, legalName.trim());
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="text-[11px] text-[#636368]">{copy.note}</div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label={second ? f.secondName : f.name}>
          <input type="text" value={legalName} onChange={(e) => setLegalName(e.target.value)} autoComplete={second ? 'off' : 'name'} className={fieldCls} />
        </Field>
        <Field label={f.dob}>
          <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} className={fieldCls} />
        </Field>
        {second && (
          <Field label={f.primary}>
            <input type="text" value={primaryRider} onChange={(e) => setPrimaryRider(e.target.value)} list="wheelz-riders" className={fieldCls} />
            <datalist id="wheelz-riders">{[...new Set([...(booking.signers || []), booking.guestName])].filter(Boolean).map((n) => <option key={n} value={n} />)}</datalist>
          </Field>
        )}
        <Field label={f.bookingNo} required={false}>
          <input type="text" value={booking.id} readOnly className={`${fieldCls} bg-[#F6F6F6] text-[#636368]`} />
        </Field>
        {!second && (
          <Field label={f.wheelzPhone} required={false}>
            <input type="text" value={booking.wheelzPhone || ''} readOnly className={`${fieldCls} bg-[#F6F6F6] text-[#636368]`} />
          </Field>
        )}
        <Field label={f.contact}>
          <input type="text" value={emergencyContact} onChange={(e) => setEmergencyContact(e.target.value)} autoComplete="off" className={fieldCls} />
        </Field>
        <Field label={f.phone}>
          <input type="tel" value={emergencyPhone} onChange={(e) => setEmergencyPhone(e.target.value)} autoComplete="off" className={fieldCls} />
        </Field>
        {second && (
          <Field label={f.adult} required={minor}>
            <input type="text" value={supervisingAdult} onChange={(e) => setSupervisingAdult(e.target.value)} list="wheelz-riders" className={fieldCls} />
          </Field>
        )}
        {minor && (
          <Field label={f.guardian}>
            <input type="text" value={guardianName} onChange={(e) => setGuardianName(e.target.value)} className={fieldCls} />
          </Field>
        )}
      </div>

      {!second && (
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-semibold text-[#3D3D40]">
          {[['type_rental', f.rental], ['type_guided', f.guided]].map(([id, label]) => (
            <label key={id} className="flex items-center gap-2">
              <input type="checkbox" checked={booking.activity === id} readOnly disabled className="w-4 h-4 accent-[#3D3D40]" />
              <span>{label}</span>
            </label>
          ))}
          {seats > 0 && (
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={everyScooter || jumpSeat}
                disabled={everyScooter || !seatsOpen}
                onChange={(e) => setJumpSeat(e.target.checked)}
                className="w-4 h-4 accent-[#3D3D40]"
              />
              <span>{f.jumpSeat}</span>
            </label>
          )}
        </div>
      )}

      <div className="p-4 rounded-2xl bg-[#F6F6F6] border border-[#ECECEC] text-xs text-[#636368] leading-relaxed max-h-72 overflow-y-auto space-y-2" tabIndex={0}>
        {copy.blocks.map(([type, text], i) =>
          type === 'h' ? (
            <div key={i} className="font-bold text-[#3D3D40] pt-1">{text}</div>
          ) : (
            <p key={i}>{text}</p>
          )
        )}
      </div>

      <label
        className={`flex items-start gap-2.5 p-3 rounded-xl border-2 cursor-pointer text-xs font-semibold text-[#3D3D40] ${
          agreed ? 'border-[#FEC008] bg-[#F3F8E6]' : 'border-[#ECECEC] bg-white'
        }`}
      >
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[#3D3D40]" />
        <span>{copy.accept}</span>
      </label>

      {!second && (
        <div className="p-4 rounded-2xl bg-[#F6F6F6] border border-[#ECECEC] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold text-[#3D3D40]">{w.idLabel} *</label>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-bold cursor-pointer hover:opacity-95">
                <IconCamera />
                <span>{w.uploadCameraBtn}</span>
                <input type="file" accept="image/*" capture="environment" onChange={handleFile} className="hidden" />
              </label>
              {import.meta.env.DEV && (
                <button
                  type="button"
                  onClick={applySampleId}
                  className="px-3 py-1.5 rounded-full bg-white border border-[#D9D9DB] text-[11px] font-bold text-[#3D3D40] cursor-pointer"
                >
                  {w.sandboxIdBtn}
                </button>
              )}
            </div>
          </div>
          {idPhoto ? (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 bg-white p-3 rounded-xl border-2 border-[#5F7F16]">
              <img src={idPhoto} alt="ID preview" className="w-full sm:w-44 h-28 object-cover rounded-lg border border-[#ECECEC]" />
              <div className="text-xs">
                <div className="font-bold text-[#5F7F16]">ID image attached</div>
                <div className="text-[#636368] font-mono text-[11px] break-all">{idLabel}</div>
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-[#636368] bg-white/80 border border-dashed border-[#D9D9DB] rounded-xl p-3 text-center">
              Tap <strong>{w.uploadCameraBtn}</strong>. Make sure your name and photo are readable.
            </div>
          )}
        </div>
      )}

      <SignaturePad label={second ? f.secondSignature : f.signature} clearLabel={w.clearSig} padRef={canvasRef} signed={hasSignature} onChange={setHasSignature} />
      {minor && <SignaturePad label={f.guardianSignature} clearLabel={w.clearSig} padRef={guardianRef} signed={hasGuardianSignature} onChange={setHasGuardianSignature} />}

      <div className="p-3 rounded-xl bg-[#F3F8E6] border border-[#D9E8B0] text-[11px] text-[#3D3D40] font-mono">
        Version {agreementVersion(kind, lang)} • {lang.toUpperCase()} • Booking {booking.id} • time, IP and device are recorded on submit
      </div>

      {errorMsg && <div className="p-3 rounded-xl bg-[#FDEDEB] border border-[#F5C2BE] text-xs font-bold text-[#D9251C]">{errorMsg}</div>}

      <div className="flex items-center justify-end gap-3 pt-1">
        <button type="button" onClick={onCancel} className="px-5 py-2.5 rounded-full border border-[#D9D9DB] text-xs font-bold text-[#636368] cursor-pointer">
          {x.cancel}
        </button>
        <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-bold disabled:opacity-50 cursor-pointer">
          {saving ? x.sending : second ? x.submitSecond : w.submitBtn}
        </button>
      </div>
    </form>
  );
}

// ----------------------------------------------------------------------------
// Operator view: every rider's ID + signature, and the dock check
// ----------------------------------------------------------------------------
export function WaiverReviewModal({ booking, onClose, onToggleVerify, onSignAtDock, busyId, onCollectCash, onCancelCash, children }) {
  const riders = booking.waivers || [];
  const seconds = booking.secondRiders || [];
  const seats = booking.jumpSeats || 0;
  const waivers = [...riders, ...seconds];
  const open = riders.length < booking.quantity || seconds.length < seats;
  const born = (d) => String(d || '').replace(/^(\d{4})-(\d{2})-(\d{2})$/, '$2/$3/$1');
  const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' }) : '');
  return (
    <ModalShell
      eyebrow={`Booking ${booking.id}`}
      title="Check-in & return"
      subtitle={`${booking.guestName} • ${booking.title} • ${booking.scheduleSummary}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <CashDueBar booking={booking} busy={busyId === `cash-${booking.id}`} onCollect={onCollectCash} onCancel={onCancelCash} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="flex flex-wrap gap-2">
            <span
              className={`text-xs font-bold px-3 py-1 rounded-full ${
                riders.length >= booking.quantity ? 'bg-[#F3F8E6] text-[#3D3D40]' : 'bg-[#FDEDEB] text-[#D9251C]'
              }`}
            >
              {riders.length} of {booking.quantity} riders signed
            </span>
            {seats > 0 && (
              <span className={`text-xs font-bold px-3 py-1 rounded-full ${seconds.length >= seats ? 'bg-[#F3F8E6] text-[#3D3D40]' : 'bg-[#FDEDEB] text-[#D9251C]'}`}>
                {seconds.length} of {seats} second riders signed
              </span>
            )}
          </span>
          {open && booking.waiverToken && (
            <button type="button" onClick={onSignAtDock} className="px-3.5 py-1.5 rounded-full bg-[#F96015] text-white text-xs font-bold cursor-pointer">
              + Sign here (at the dock)
            </button>
          )}
        </div>

        {waivers.length === 0 && (
          <div className="p-4 rounded-2xl border border-dashed border-[#D9D9DB] text-xs text-[#636368] text-center">
            No waivers yet.
          </div>
        )}

        {waivers.map((wv) => (
          <div key={wv.id} className="p-4 rounded-2xl border-2 border-[#ECECEC] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-[#3D3D40] flex flex-wrap items-center gap-1.5">
                  <span>{wv.signerName}</span>
                  {wv.kind === 'second_rider' && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#ECECEC] text-[#3D3D40]">Second rider</span>}
                  {wv.form?.jumpSeat && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#ECECEC] text-[#3D3D40]">Jump seat</span>}
                  {wv.form?.under21 && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#FAD9D6] text-[#D9251C]">Under 21</span>}
                </div>
                <div className="text-[11px] text-[#636368]">
                  Signed {fmt(wv.signedAt)} • {wv.waiverVersion} • {String(wv.lang || 'en').toUpperCase()}
                  {wv.signedDevice ? ` • ${wv.signedDevice}` : ''}
                </div>
                {wv.form && (
                  <div className="text-[11px] text-[#636368]">
                    Born {born(wv.form.dob)} • Emergency: {wv.form.emergencyContact} {formatPhone(wv.form.emergencyPhone)}
                    {wv.kind === 'second_rider' ? ` • Rides with ${wv.form.primaryRider}` : ''}
                    {wv.form.supervisingAdult ? ` • Supervising adult: ${wv.form.supervisingAdult}` : ''}
                    {wv.form.guardianName ? ` • Guardian: ${wv.form.guardianName}` : ''}
                  </div>
                )}
                {wv.pdfUrl && (
                  <a href={wv.pdfUrl} target="_blank" rel="noreferrer" className="text-[11px] font-bold text-[#3D3D40] underline">
                    Signed form (PDF)
                  </a>
                )}
              </div>
              {wv.kind !== 'second_rider' && <button
                type="button"
                disabled={busyId === wv.id}
                onClick={() => onToggleVerify(wv.id, !wv.dockVerifiedAt)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer disabled:opacity-50 ${
                  wv.dockVerifiedAt ? 'bg-[#F3F8E6] text-[#3D3D40] border border-[#D9E8B0]' : 'bg-[#FEC008] text-[#3D3D40]'
                }`}
              >
                {wv.dockVerifiedAt ? 'Verified, undo' : 'Mark ID verified at dock'}
              </button>}
            </div>
            {wv.dockVerifiedAt && (
              <div className="text-[11px] font-bold text-[#5F7F16]">
                ID checked by {wv.dockVerifiedBy} • {fmt(wv.dockVerifiedAt)}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {wv.kind === 'second_rider' ? (
                wv.guardianSignatureUrl && (
                  <div>
                    <div className="text-[10px] font-bold uppercase text-[#636368] mb-1">Guardian signature</div>
                    <img src={wv.guardianSignatureUrl} alt={`Guardian signature for ${wv.signerName}`} className="w-full h-40 object-contain rounded-xl border border-[#ECECEC] bg-white" />
                  </div>
                )
              ) : (
              <a href={wv.idPhotoUrl || undefined} target="_blank" rel="noreferrer" className="block">
                <div className="text-[10px] font-bold uppercase text-[#636368] mb-1">ID photo</div>
                {wv.idPhotoUrl ? (
                  <img src={wv.idPhotoUrl} alt={`ID of ${wv.signerName}`} className="w-full h-40 object-cover rounded-xl border border-[#ECECEC]" />
                ) : (
                  <div className="h-40 rounded-xl bg-[#F6F6F6] border border-[#ECECEC]" />
                )}
              </a>
              )}
              <div>
                <div className="text-[10px] font-bold uppercase text-[#636368] mb-1">Signature</div>
                {wv.signatureUrl ? (
                  <img src={wv.signatureUrl} alt={`Signature of ${wv.signerName}`} className="w-full h-40 object-contain rounded-xl border border-[#ECECEC] bg-white" />
                ) : (
                  <div className="h-40 rounded-xl bg-[#F6F6F6] border border-[#ECECEC]" />
                )}
              </div>
            </div>
          </div>
        ))}
        {children}
      </div>
    </ModalShell>
  );
}

// Cash booking controls (manifest card + check-in window). Two taps so cash is never marked by accident.
export function CashDueBar({ booking, busy, onCollect, onCancel, compact = false }) {
  const [confirming, setConfirming] = useState('');
  if (booking.paymentStatus !== 'cash_due') return null;
  const amount = `$${Number(booking.totalAmount).toFixed(2)}`;
  return (
    <div className={`rounded-2xl border-2 border-[#FEC008] bg-[#FFF6D6] ${compact ? 'p-2.5' : 'p-3.5'} space-y-2`}>
      <div className="text-xs font-bold text-[#3D3D40]">Cash due at check-in: {amount}</div>
      {confirming === 'collect' ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[#3D3D40]">Received {amount} in cash?</span>
          <button type="button" disabled={busy} onClick={() => onCollect(booking.id).then(() => setConfirming(''))} className="px-3 py-1.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-[11px] font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Saving…' : 'Yes, mark paid'}
          </button>
          <button type="button" onClick={() => setConfirming('')} className="px-3 py-1.5 rounded-full border border-[#D9D9DB] bg-white text-[11px] font-bold cursor-pointer">Back</button>
        </div>
      ) : confirming === 'cancel' ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-[#D9251C]">Cancel this unpaid booking and free its seats?</span>
          <button type="button" disabled={busy} onClick={() => onCancel(booking.id).then(() => setConfirming(''))} className="px-3 py-1.5 rounded-full bg-[#D9251C] text-white text-[11px] font-bold cursor-pointer disabled:opacity-50">
            {busy ? 'Saving…' : 'Yes, cancel'}
          </button>
          <button type="button" onClick={() => setConfirming('')} className="px-3 py-1.5 rounded-full border border-[#D9D9DB] bg-white text-[11px] font-bold cursor-pointer">Back</button>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setConfirming('collect')} className="px-3.5 py-1.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-[11px] font-bold cursor-pointer">
            Collect {amount} cash
          </button>
          <button type="button" onClick={() => setConfirming('cancel')} className="px-3 py-1.5 rounded-full border border-[#D9D9DB] bg-white text-[11px] font-bold text-[#D9251C] cursor-pointer">
            No-show / cancel
          </button>
        </div>
      )}
    </div>
  );
}