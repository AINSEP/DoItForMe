export const pdfSigningKinds = ['signature', 'initials', 'date', 'name', 'text', 'checkbox', 'email'] as const;
export type PdfSigningKind = typeof pdfSigningKinds[number];
export const pdfSigningLabels: Record<PdfSigningKind, string> = {
  signature: 'Sign here', initials: 'Initial', date: 'Date signed', name: 'Name', text: 'Text', checkbox: 'Checkbox', email: 'Email',
};

export const pdfSigningDateFormats = ['YYYY-MM-DD', 'MM/DD/YYYY', 'DD/MM/YYYY'] as const;
export type PdfSigningDateFormat = typeof pdfSigningDateFormats[number];

const invalidDate = 'Enter a valid calendar date in YYYY-MM-DD or the field’s date format.';

function calendarParts(input: string, format: PdfSigningDateFormat) {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(input);
  if (iso) return [iso[1], iso[2], iso[3]];
  const slash = format === 'YYYY-MM-DD' ? null : /^(\d{2})\/(\d{2})\/(\d{4})$/u.exec(input);
  if (!slash) throw new Error(invalidDate);
  return format === 'MM/DD/YYYY' ? [slash[3], slash[1], slash[2]] : [slash[3], slash[2], slash[1]];
}

/** Accept ISO calendar dates, or a date already written in this field's format. */
export function formatPdfSigningDate(input: string, format: PdfSigningDateFormat = 'YYYY-MM-DD') {
  const [y, m, d] = calendarParts(input, format);
  const date = new Date(`${y}-${m}-${d}T00:00:00Z`);
  if (!Number(y) || date.getUTCFullYear() !== Number(y) || date.getUTCMonth() + 1 !== Number(m) || date.getUTCDate() !== Number(d)) {
    throw new Error(invalidDate);
  }
  return format === 'MM/DD/YYYY' ? `${m}/${d}/${y}` : format === 'DD/MM/YYYY' ? `${d}/${m}/${y}` : `${y}-${m}-${d}`;
}

export const pdfSignatureFonts = ['Great Vibes', 'Allura', 'Sacramento'] as const;
export type PdfSignatureFont = typeof pdfSignatureFonts[number];

/** Fractions of the visible, rotated page, measured from the top-left corner. */
export interface PdfSigningRect { x: number; y: number; width: number; height: number }
export interface PdfSigningPosition extends PdfSigningRect { page: number }
export interface PdfSigningSuggestion extends PdfSigningPosition {
  source: 'widget' | 'text';
  label: string;
}
export type PdfSignatureImage = { kind: 'image'; png: string };
export type PdfSignatureAppearance =
  | { kind: 'type'; name: string; initials: string; font: PdfSignatureFont }
  | { kind: 'draw' | 'upload'; name: string; signature: PdfSignatureImage; initials: PdfSignatureImage };

export type PdfSigningValue =
  | { kind: 'mark'; appearanceId: string; at: string }
  | { kind: 'text'; text: string; at: string }
  | { kind: 'checkbox'; checked: boolean; at: string };

export interface PdfSigningFieldInput extends PdfSigningPosition {
  kind: PdfSigningKind;
  label?: string;
  dateFormat?: PdfSigningDateFormat;
  signer: string;
  required: boolean;
}
export interface PdfSigningField extends PdfSigningFieldInput {
  id: string;
  value?: PdfSigningValue;
}
export interface PdfSigningCertificate {
  id: string;
  finalizedAt: string;
  sourceHash: string;
}
export interface PdfSignInput {
  bytes: Uint8Array;
  fields: readonly PdfSigningField[];
  appearances: Readonly<Record<string, PdfSignatureAppearance>>;
  certificate: PdfSigningCertificate;
}
