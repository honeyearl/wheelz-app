// A drawn signature and a photo ID, as the waiver form sends them (data: URLs).
import zlib from 'node:zlib';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const sum = Buffer.alloc(4); sum.writeUInt32BE(crc(body));
  return Buffer.concat([length, body, sum]);
};

/** A real transparent PNG with a dark squiggle. */
function signaturePng(w = 540, h = 145) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let x = 20; x < w - 20; x += 1) {
    const y = Math.round(h / 2 + Math.sin(x / 30) * 40);
    for (let d = -2; d <= 2; d += 1) { const o = (y + d) * (w * 4 + 1) + 1 + x * 4; raw[o] = 61; raw[o + 1] = 61; raw[o + 2] = 64; raw[o + 3] = 255; }
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(w, 0); header.writeUInt32BE(h, 4); header[8] = 8; header[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const dataUrl = (buf, type) => `data:${type};base64,${buf.toString('base64')}`;
export const SIGNATURE = dataUrl(signaturePng(), 'image/png');
export const ID_PHOTO = dataUrl(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]), 'image/jpeg');
