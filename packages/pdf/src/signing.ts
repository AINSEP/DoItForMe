export const pdfSigningKinds = ['signature', 'initials', 'date', 'name', 'text', 'checkbox', 'email'] as const;
export type PdfSigningKind = typeof pdfSigningKinds[number];
export const pdfSigningLabels: Record<PdfSigningKind, string> = {
  signature: 'Sign here', initials: 'Initial', date: 'Date signed', name: 'Name', text: 'Text', checkbox: 'Checkbox', email: 'Email',
};

export const pdfSigningDateFormats = ['YYYY-MM-DD', 'MM/DD/YYYY', 'DD/MM/YYYY'] as const;
export type PdfSigningDateFormat = typeof pdfSigningDateFormats[number];

/** Accept ISO calendar dates, or a date already written in this field's format. */
export function formatPdfSigningDate(input: string, format: PdfSigningDateFormat = 'YYYY-MM-DD') {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(input);
  const slash = format === 'YYYY-MM-DD' ? null : /^(\d{2})\/(\d{2})\/(\d{4})$/u.exec(input);
  if (!iso && !slash) throw new Error('Enter a valid calendar date in YYYY-MM-DD or the field’s date format.');
  const [, y, m, d] = iso ?? ['', slash![3], slash![format === 'MM/DD/YYYY' ? 1 : 2], slash![format === 'MM/DD/YYYY' ? 2 : 1]];
  const date = new Date(`${y}-${m}-${d}T00:00:00Z`);
  if (!Number(y) || date.getUTCFullYear() !== Number(y) || date.getUTCMonth() + 1 !== Number(m) || date.getUTCDate() !== Number(d)) {
    throw new Error('Enter a valid calendar date in YYYY-MM-DD or the field’s date format.');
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
