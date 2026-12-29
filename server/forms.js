// Fills the rider agreements in /forms (fillable one-page PDFs) with booking and signer data.
// The PDFs are the legal text; a new version is a new file, and the old file stays for records signed on it.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { formVersion } from '../shared/agreements.js';

// The version in each file name comes from shared/agreements.js, so the PDF always matches the text shown on screen
export const FORMS = {
  agreement: { file: (lang) => `WHEELZ-Agreement-${lang.toUpperCase()}-${formVersion('agreement', lang)}.pdf`, signatures: ['rider_signature'] },
  second_rider: { file: (lang) => `WHEELZ-SecondRider-${lang.toUpperCase()}-${formVersion('second_rider', lang)}.pdf`, signatures: ['sr_signature', 'guardian_signature'] }
};

/** Printed in the "WHEELZ phone" box of every agreement. */
export const WHEELZ_PHONE = '913-439-9707';

const langOf = (lang) => (lang === 'es' ? 'es' : 'en');
// On Vercel the PDFs ship with the function through "includeFiles" in vercel.json
const load = (name) => {
  try {
    return readFileSync(new URL(`../forms/${name}`, import.meta.url));
  } catch {
    return readFileSync(path.join(process.cwd(), 'forms', name));
  }
};
// The forms use the standard PDF font: letters outside Western European are written without their accent marks
const plain = (v) => String(v ?? '').normalize('NFC').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, (c) => c.normalize('NFD').replace(/[^\x20-\x7E]/g, '') || '?').slice(0, 100);

/** Which activity box to tick on the agreement, from the kind of offering booked. */
export const activityOf = (offeringType) => (offeringType === 'duration_rental' ? 'type_rental' : ['fixed_slot_activity', 'multi_leg_bundle'].includes(offeringType) ? 'type_guided' : '');

/**
 * Returns the filled PDF as bytes.
 * kind: 'agreement' | 'second_rider'. text: { field: value }. checks: [field]. signatures: { field: PNG bytes }.
 * final = true locks the form (a signed record); false leaves the empty boxes fillable (printing at the dock).
 */
export async function fillForm(kind, lang, { text = {}, checks = [], signatures = {}, final = true } = {}) {
  const spec = FORMS[kind];
  if (!spec) throw new Error(`Unknown form: ${kind}`);
  const pdf = await PDFDocument.load(load(spec.file(langOf(lang))));
  const form = pdf.getForm();
  const page = pdf.getPage(0);
  for (const [name, value] of Object.entries(text)) if (value) form.getTextField(name).setText(plain(value));
  for (const name of checks) form.getCheckBox(name).check();
  // The boxes are read before the form is locked; the signatures are drawn after, so they sit on top
  const boxes = Object.entries(signatures)
    .filter(([name, png]) => png && spec.signatures.includes(name))
    .map(([name, png]) => [form.getTextField(name).acroField.getWidgets()[0].getRectangle(), png]);
  if (final) form.flatten();
  for (const [box, png] of boxes) {
    const image = await pdf.embedPng(png);
    const size = image.scaleToFit(box.width - 6, box.height - 2);
    page.drawImage(image, { x: box.x + 3, y: box.y + (box.height - size.height) / 2, width: size.width, height: size.height });
  }
  return pdf.save();
}
