// Camera scanner for the check-in QR on a guest's confirmation. Works on iPhone and Android.
import React, { useEffect, useRef, useState } from 'react';
import { ModalShell } from './WaiverModals.jsx';
import { inputCls, primaryBtn } from './ui.jsx';

/** Booking ID from the QR's link, or typed by hand ("wlz-abc123", "ABC123"). */
export function bookingIdFrom(text) {
  const raw = String(text || '').trim();
  const fromLink = /[?&]checkin=([^&#]+)/.exec(raw);
  const id = (fromLink ? decodeURIComponent(fromLink[1]) : raw).toUpperCase();
  if (/^[A-Z0-9]{6}$/.test(id)) return `WLZ-${id}`;
  return /^WLZ-[A-Z0-9-]{4,20}$/.test(id) ? id : null;
}

export default function ScannerModal({ onFound, onClose }) {
  const videoRef = useRef(null);
  const foundRef = useRef(onFound);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState('');
  const [cameraOff, setCameraOff] = useState(false);

  useEffect(() => {
    foundRef.current = onFound;
  });

  /** onFound returns an error message, or nothing when the booking was opened. */
  const open = async (text) => {
    const id = bookingIdFrom(text);
    const problem = id ? await foundRef.current(id) : 'This is not a Wheelz booking code.';
    setError(problem || '');
    return !problem;
  };

  useEffect(() => {
    let alive = true;
    let stream;
    let timer;
    const canvas = document.createElement('canvas');
    const start = async () => {
      try {
        const [{ default: jsQR }, media] = await Promise.all([
          import('jsqr'),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false })
        ]);
        stream = media;
        if (!alive) return stream.getTracks().forEach((track) => track.stop());
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        let lastText = '';
        const tick = async () => {
          if (!alive) return;
          if (video.videoWidth) {
            const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
            canvas.width = Math.round(video.videoWidth * scale);
            canvas.height = Math.round(video.videoHeight * scale);
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const hit = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
            if (hit?.data && hit.data !== lastText) {
              lastText = hit.data;
              if (await open(hit.data)) return;
            }
          }
          timer = setTimeout(tick, 150);
        };
        tick();
      } catch (err) {
        console.warn('Camera unavailable:', err);
        if (alive) setCameraOff(true);
      }
    };
    start();
    return () => {
      alive = false;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <ModalShell title="Scan check-in code" onClose={onClose}>
      <div className="space-y-4">
        {cameraOff ? (
          <div className="p-6 rounded-2xl bg-[#F6F6F6] text-center text-sm">Camera not available. Allow camera access or enter the booking ID.</div>
        ) : (
          <div className="relative rounded-2xl overflow-hidden bg-[#3D3D40] aspect-square max-h-[56vh] mx-auto">
            <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
            <div className="absolute inset-[18%] border-4 border-[#FEC008] rounded-3xl pointer-events-none" />
          </div>
        )}
        {error && <div role="alert" className="p-3 rounded-xl bg-[#FDEDEB] border border-[#F5C2BE] text-xs font-bold text-[#D9251C]">{error}</div>}
        <form onSubmit={(e) => { e.preventDefault(); open(typed); }} className="flex gap-2">
          <input aria-label="Booking ID" placeholder="WLZ-ABC123" autoCapitalize="characters" autoComplete="off" className={`${inputCls} font-mono uppercase`} value={typed} onChange={(e) => setTyped(e.target.value)} />
          <button type="submit" disabled={!typed.trim()} className={`${primaryBtn} shrink-0`}>Open booking</button>
        </form>
      </div>
    </ModalShell>
  );
}
