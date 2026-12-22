// ============================================================================
// RIDER ID + SAFETY WAIVER (customer form) and WAIVER REVIEW (operator view)
// Signatures and ID photos are saved privately in Supabase via /api/waivers.
// ============================================================================
import React, { useEffect, useRef, useState } from 'react';
import { WAIVER_VERSION, WAIVER_COPY } from '../shared/waiver.js';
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
    shareHint: 'Riding with a group? Each rider signs once. Forward the link from your confirmation email.'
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
    shareHint: '¿Vienes en grupo? Cada participante firma una vez. Reenvía el enlace de tu correo de confirmación.'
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
function toJpegDataUrl(src, maxDim = 1600, quality = 0.85) {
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

function ModalShell({ title, subtitle, eyebrow, onClose, children }) {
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
// Customer form: one rider per submission
// ----------------------------------------------------------------------------
export function WaiverSignModal({ bookingId, token, lang = 'en', onClose, onSigned }) {
  const w = WAIVER_COPY[lang] || WAIVER_COPY.en;
  const x = EXTRA[lang] || EXTRA.en;

  const [booking, setBooking] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [done, setDone] = useState(null); // signer name after success
  const [formKey, setFormKey] = useState(0);

  useEffect(() => {
    let alive = true;
    fetchWaiverBooking(bookingId, token)
      .then((d) => alive && setBooking(d.booking))
      .catch((err) => alive && setLoadError(err.message));
    return () => {
      alive = false;
    };
  }, [bookingId, token]);

  const remaining = booking ? booking.quantity - booking.signedCount : 0;

  return (
    <ModalShell
      eyebrow={`Booking ${bookingId} • ${WAIVER_VERSION}`}
      title={w.title}
      subtitle={booking ? `${booking.title} • ${booking.scheduleSummary}` : w.subtitle}
      onClose={onClose}
    >
      {loadError ? (
        <div className="p-3 rounded-xl bg-[#FDEDEB] border border-[#F5C2BE] text-xs font-bold text-[#D9251C]">{loadError}</div>
      ) : !booking ? (
        <div className="text-sm text-[#636368]">{x.loading}</div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className={`font-bold px-3 py-1 rounded-full ${remaining > 0 ? 'bg-[#FDEDEB] text-[#D9251C]' : 'bg-[#F3F8E6] text-[#3D3D40]'}`}>
              {x.progress(booking.signedCount, booking.quantity)}
            </span>
            {booking.signers.length > 0 && <span className="text-[#636368]">{booking.signers.join(', ')}</span>}
          </div>

          {done ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-[#F3F8E6] border-2 border-[#5F7F16] text-sm text-[#3D3D40]">
                <div className="font-bold">{x.thanks(done)}</div>
                <div className="text-xs mt-1">{remaining > 0 ? x.shareHint : x.allSigned} {x.emailed}</div>
              </div>
              <div className="flex justify-end gap-3">
                {remaining > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setDone(null);
                      setFormKey((k) => k + 1);
                    }}
                    className="px-5 py-2.5 rounded-full bg-[#F96015] text-white text-xs font-bold cursor-pointer"
                  >
                    {x.another}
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
            <WaiverForm
              key={formKey}
              booking={booking}
              token={token}
              lang={lang}
              defaultName={booking.signedCount === 0 ? booking.guestName : ''}
              onCancel={onClose}
              onSaved={(updated, signerName) => {
                setBooking(updated);
                setDone(signerName);
                onSigned?.(updated);
              }}
            />
          )}
        </div>
      )}
    </ModalShell>
  );
}

function WaiverForm({ booking, token, lang, defaultName, onCancel, onSaved }) {
  const w = WAIVER_COPY[lang] || WAIVER_COPY.en;
  const x = EXTRA[lang] || EXTRA.en;

  const [legalName, setLegalName] = useState(defaultName || '');
  const [agreed, setAgreed] = useState(false);
  const [idPhoto, setIdPhoto] = useState('');
  const [idLabel, setIdLabel] = useState('');
  const [hasSignature, setHasSignature] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const canvasRef = useRef(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#3D3D40';
  }, []);

  const point = (e) => {
    const canvas = canvasRef.current;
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
    const ctx = canvasRef.current.getContext('2d');
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    lastPointRef.current = p;
    setHasSignature(true);
  };
  const endDraw = () => {
    drawingRef.current = false;
  };
  const clearSignature = () => {
    const c = canvasRef.current;
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
    setHasSignature(false);
  };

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
    if (legalName.trim().length < 3) return setErrorMsg('Please enter your full legal name.');
    if (!agreed) return setErrorMsg('Please check the box acknowledging the safety waiver terms.');
    if (!idPhoto) return setErrorMsg('Please upload a photo of your ID.');
    if (!hasSignature) return setErrorMsg('Please sign inside the signature box.');

    setSaving(true);
    setErrorMsg('');
    try {
      const { booking: updated } = await submitWaiver({
        bookingId: booking.id,
        token,
        legalName: legalName.trim(),
        agreed: true,
        lang,
        signature: canvasRef.current.toDataURL('image/png'),
        idPhoto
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
      <div className="p-4 rounded-2xl bg-[#F6F6F6] border border-[#ECECEC] space-y-2 text-xs text-[#3D3D40]">
        <div className="font-bold text-[#3D3D40] uppercase tracking-wider text-[11px]">{w.termsHeading}</div>
        <ul className="space-y-1.5 list-disc pl-4 text-[#636368] leading-relaxed">
          {w.termsBody.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </div>

      <label
        className={`flex items-start gap-2.5 p-3 rounded-xl border-2 cursor-pointer text-xs font-semibold text-[#3D3D40] ${
          agreed ? 'border-[#FEC008] bg-[#F3F8E6]' : 'border-[#ECECEC] bg-white'
        }`}
      >
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 w-4 h-4 accent-[#3D3D40]" />
        <span>{w.ruleCheckbox}</span>
      </label>

      <div>
        <label className="block text-xs font-bold text-[#3D3D40] mb-1">{w.legalNameLabel} *</label>
        <input
          type="text"
          value={legalName}
          onChange={(e) => setLegalName(e.target.value)}
          placeholder="Full legal name"
          autoComplete="name"
          className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#D9D9DB] focus:border-[#FEC008] focus:outline-none text-sm font-semibold"
        />
      </div>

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

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-xs font-bold text-[#3D3D40]">{w.signatureLabel} *</label>
          <button type="button" onClick={clearSignature} className="text-xs font-bold text-[#D9251C] hover:underline cursor-pointer">
            {w.clearSig}
          </button>
        </div>
        <div className={`rounded-2xl border-2 bg-white overflow-hidden ${hasSignature ? 'border-[#FEC008]' : 'border-[#D9D9DB]'}`}>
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

      <div className="p-3 rounded-xl bg-[#F3F8E6] border border-[#D9E8B0] text-[11px] text-[#3D3D40] font-mono">
        Version {WAIVER_VERSION} • {lang.toUpperCase()} • Booking {booking.id} • time, IP and device are recorded on submit
      </div>

      {errorMsg && <div className="p-3 rounded-xl bg-[#FDEDEB] border border-[#F5C2BE] text-xs font-bold text-[#D9251C]">{errorMsg}</div>}

      <div className="flex items-center justify-end gap-3 pt-1">
        <button type="button" onClick={onCancel} className="px-5 py-2.5 rounded-full border border-[#D9D9DB] text-xs font-bold text-[#636368] cursor-pointer">
          {x.cancel}
        </button>
        <button type="submit" disabled={saving} className="px-6 py-2.5 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-bold disabled:opacity-50 cursor-pointer">
          {saving ? x.sending : w.submitBtn}
        </button>
      </div>
    </form>
  );
}

// ----------------------------------------------------------------------------
// Operator view: every rider's ID + signature, and the dock check
// ----------------------------------------------------------------------------
export function WaiverReviewModal({ booking, onClose, onToggleVerify, onSignAtDock, busyId, onCollectCash, onCancelCash }) {
  const waivers = booking.waivers || [];
  const fmt = (iso) => (iso ? new Date(iso).toLocaleString('en-US', { timeZone: 'America/Puerto_Rico' }) : '');
  return (
    <ModalShell
      eyebrow={`Booking ${booking.id}`}
      title="Rider IDs & Waivers"
      subtitle={`${booking.guestName} • ${booking.title} • ${booking.scheduleSummary}`}
      onClose={onClose}
    >
      <div className="space-y-4">
        <CashDueBar booking={booking} busy={busyId === `cash-${booking.id}`} onCollect={onCollectCash} onCancel={onCancelCash} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            className={`text-xs font-bold px-3 py-1 rounded-full ${
              waivers.length >= booking.quantity ? 'bg-[#F3F8E6] text-[#3D3D40]' : 'bg-[#FDEDEB] text-[#D9251C]'
            }`}
          >
            {waivers.length} of {booking.quantity} riders signed
          </span>
          {waivers.length < booking.quantity && booking.waiverToken && (
            <button type="button" onClick={onSignAtDock} className="px-3.5 py-1.5 rounded-full bg-[#F96015] text-white text-xs font-bold cursor-pointer">
              + Sign a rider here (at the dock)
            </button>
          )}
        </div>

        {waivers.length === 0 && (
          <div className="p-4 rounded-2xl border border-dashed border-[#D9D9DB] text-xs text-[#636368] text-center">
            No waivers yet. The guest received a link in their confirmation email, or sign them in person above.
          </div>
        )}

        {waivers.map((wv) => (
          <div key={wv.id} className="p-4 rounded-2xl border-2 border-[#ECECEC] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-bold text-sm text-[#3D3D40]">{wv.signerName}</div>
                <div className="text-[11px] text-[#636368]">
                  Signed {fmt(wv.signedAt)} • {wv.waiverVersion} • {String(wv.lang || 'en').toUpperCase()}
                  {wv.signedDevice ? ` • ${wv.signedDevice}` : ''}
                </div>
              </div>
              <button
                type="button"
                disabled={busyId === wv.id}
                onClick={() => onToggleVerify(wv.id, !wv.dockVerifiedAt)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer disabled:opacity-50 ${
                  wv.dockVerifiedAt ? 'bg-[#F3F8E6] text-[#3D3D40] border border-[#D9E8B0]' : 'bg-[#FEC008] text-[#3D3D40]'
                }`}
              >
                {wv.dockVerifiedAt ? 'Verified, undo' : 'Mark ID verified at dock'}
              </button>
            </div>
            {wv.dockVerifiedAt && (
              <div className="text-[11px] font-bold text-[#5F7F16]">
                ID checked by {wv.dockVerifiedBy} • {fmt(wv.dockVerifiedAt)}
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <a href={wv.idPhotoUrl || undefined} target="_blank" rel="noreferrer" className="block">
                <div className="text-[10px] font-bold uppercase text-[#636368] mb-1">ID photo</div>
                {wv.idPhotoUrl ? (
                  <img src={wv.idPhotoUrl} alt={`ID of ${wv.signerName}`} className="w-full h-40 object-cover rounded-xl border border-[#ECECEC]" />
                ) : (
                  <div className="h-40 rounded-xl bg-[#F6F6F6] border border-[#ECECEC]" />
                )}
              </a>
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