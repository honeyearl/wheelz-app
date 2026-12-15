// Waiver text shared by the browser form and the server record.
// Bump WAIVER_VERSION whenever the wording changes; each signature stores the exact text signed.
export const WAIVER_VERSION = 'pr-scooter-waiver-v1.0';

export const WAIVER_COPY = {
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

/** Plain-text snapshot of the terms the signer agreed to (stored with each waiver). */
export function waiverTermsText(lang = 'en') {
  const w = WAIVER_COPY[lang] || WAIVER_COPY.en;
  return [w.termsHeading, ...w.termsBody.map((line) => `- ${line}`), '', w.ruleCheckbox].join('\n');
}
