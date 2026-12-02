export const pdfSigningKinds = ['signature', 'initials', 'date', 'name', 'text', 'checkbox'] as const;
export type PdfSigningKind = typeof pdfSigningKinds[number];
export const pdfSigningLabels: Record<PdfSigningKind, string> = {
  signature: 'Sign here', initials: 'Initial', date: 'Date signed', name: 'Name', text: 'Text', checkbox: 'Checkbox',
};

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
