export type PdfUnsupportedReason =
  | 'encrypted' | 'signed' | 'xfa' | 'no-text-layer' | 'malformed' | 'unsupported-field' | 'unsupported-glyph';

export type PdfFailure =
  | { readonly kind: 'unsupported'; readonly reason: PdfUnsupportedReason; readonly message: string }
  | { readonly kind: 'invalid-input' | 'error'; readonly message: string };

export type PdfResult<T> = { readonly kind: 'ok'; readonly value: T } | PdfFailure;
export type PdfBytes = { readonly bytes: Uint8Array };
export type PdfValue = string | boolean | readonly string[] | null;

export interface PdfField {
  readonly name: string;
  readonly type: 'text' | 'checkbox' | 'radio' | 'dropdown' | 'list' | 'button' | 'signature' | 'unknown';
  readonly options: readonly string[];
  readonly optionLabels?: readonly string[];
  readonly value: PdfValue;
  readonly required: boolean;
  readonly readOnly: boolean;
  readonly multiple?: boolean;
  readonly maxLength?: number;
  readonly editable?: boolean;
}

export interface PdfStructure {
  readonly pageCount: number | null;
  readonly metadata: {
    readonly title?: string;
    readonly author?: string;
    readonly subject?: string;
    readonly keywords?: string;
    readonly creator?: string;
    readonly producer?: string;
    readonly createdAt?: string;
    readonly modifiedAt?: string;
  };
  readonly fields: readonly PdfField[];
  readonly encrypted: boolean;
  /** Presence of an applied signature, without validation of its trust or integrity. */
  readonly signed: boolean | null;
  readonly xfa: boolean | null;
  readonly acroFormFallback?: boolean;
}

export interface PdfInspection extends PdfStructure {
  /** An image was found and the document had no extractable text. Null when unreadable. */
  readonly scanned: boolean | null;
  readonly hasTextLayer: boolean | null;
}

/** Page numbers and inclusive range bounds are one-based. */
export interface PdfRange { readonly start: number; readonly end: number }
export interface PdfPageText { readonly page: number; readonly text: string }
export interface PdfTextInput extends PdfBytes { readonly pages?: readonly number[] }
export interface PdfFillInput extends PdfBytes {
  readonly values: Readonly<Record<string, PdfValue>>;
  readonly flatten?: boolean;
}
export interface PdfMergeInput { readonly files: readonly PdfBytes[] }
export interface PdfSplitInput extends PdfBytes { readonly ranges: readonly PdfRange[] }
export interface PdfPageInput extends PdfBytes { readonly pages: readonly number[] }
export interface PdfRotateInput extends PdfPageInput { readonly degrees: 90 | 180 | 270 | -90 | -180 | -270 }
export interface PdfImageInput extends PdfBytes {
  readonly image: Uint8Array;
  readonly format: 'png' | 'jpeg';
  readonly page: number;
  /** Coordinates in PDF points from the unrotated page's lower-left origin. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PdfEditPort {
  inspectStructure(input: PdfBytes): Promise<PdfResult<PdfStructure>>;
  fillForm(input: PdfFillInput): Promise<PdfResult<Uint8Array>>;
  merge(input: PdfMergeInput): Promise<PdfResult<Uint8Array>>;
  split(input: PdfSplitInput): Promise<PdfResult<Uint8Array[]>>;
  addImage(input: PdfImageInput): Promise<PdfResult<Uint8Array>>;
  rotate(input: PdfRotateInput): Promise<PdfResult<Uint8Array>>;
  reorder(input: PdfPageInput): Promise<PdfResult<Uint8Array>>;
  deletePages(input: PdfPageInput): Promise<PdfResult<Uint8Array>>;
}

export interface PdfTextPort {
  profile(input: PdfBytes): Promise<PdfResult<{ hasTextLayer: boolean; scanned: boolean }>>;
  extractText(input: PdfTextInput): Promise<PdfResult<PdfPageText[]>>;
}

export interface PdfApi extends Omit<PdfEditPort, 'inspectStructure'> {
  inspect(input: PdfBytes): Promise<PdfResult<PdfInspection>>;
  extractText(input: PdfTextInput): Promise<PdfResult<PdfPageText[]>>;
}

export interface PdfViewDocument<Surface> {
  readonly pageCount: number;
  text(input: { page: number }): Promise<PdfResult<PdfPageText>>;
  render(input: { page: number; surface: Surface; maxWidth: number; signal?: AbortSignal }): Promise<PdfResult<void>>;
  close(): Promise<void>;
}

export interface PdfViewerPort<Surface> {
  open(input: PdfBytes): Promise<PdfResult<PdfViewDocument<Surface>>>;
}

export function createPdf({ edits, text }: { edits: PdfEditPort; text: PdfTextPort }): PdfApi {
  return {
    inspect: async (input) => {
      const structure = await edits.inspectStructure(input);
      if (structure.kind !== 'ok') return structure;
      if (structure.value.encrypted || (structure.value.xfa && !structure.value.acroFormFallback)) {
        return { kind: 'ok', value: { ...structure.value, scanned: null, hasTextLayer: null } };
      }
      const profile = await text.profile(input);
      if (profile.kind !== 'ok') return profile;
      return { kind: 'ok', value: { ...structure.value, ...profile.value } };
    },
    extractText: async (input) => {
      const structure = await edits.inspectStructure(input);
      if (structure.kind !== 'ok') return structure;
      if (structure.value.encrypted) return unsupported({ reason: 'encrypted' });
      if (structure.value.xfa && !structure.value.acroFormFallback) return unsupported({ reason: 'xfa' });
      return text.extractText(input);
    },
    fillForm: (input) => edits.fillForm(input),
    merge: (input) => edits.merge(input),
    split: (input) => edits.split(input),
    addImage: (input) => edits.addImage(input),
    rotate: (input) => edits.rotate(input),
    reorder: (input) => edits.reorder(input),
    deletePages: (input) => edits.deletePages(input),
  };
}

const messages: Record<PdfUnsupportedReason, string> = {
  encrypted: 'This PDF is encrypted.',
  signed: 'Editing would invalidate the PDF’s digital signature.',
  xfa: 'This PDF contains an XFA form.',
  'no-text-layer': 'The selected pages have no extractable text layer. Image-only pages need OCR.',
  malformed: 'The PDF is malformed or truncated.',
  'unsupported-field': 'This PDF field cannot be edited.',
  'unsupported-glyph': 'The form appearance font does not cover all the supplied characters.',
};

export function unsupported({ reason }: { reason: PdfUnsupportedReason }): PdfFailure {
  return { kind: 'unsupported', reason, message: messages[reason] };
}
