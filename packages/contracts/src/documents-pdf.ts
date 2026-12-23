export const PDF_CHANNELS = {
  list: 'difm:pdf:list',
  changed: 'difm:pdf:changed',
  import: 'difm:pdf:import',
  read: 'difm:pdf:read',
  open: 'difm:pdf:open',
  find: 'difm:pdf:find',
  view: 'difm:pdf:view',
  viewState: 'difm:pdf:view-state',
  viewChanged: 'difm:pdf:view-changed',
  startSigning: 'difm:pdf:sign-start',
  share: 'difm:pdf:share',
  rename: 'difm:pdf:rename',
  preview: 'difm:pdf:preview',
  save: 'difm:pdf:save',
  loadAsset: 'difm:pdf:load-asset',
} as const;

export const PDF_SIGNING_CHANNELS = {
  state: 'difm:pdf:sign-state',
  detect: 'difm:pdf:sign-detect',
  update: 'difm:pdf:sign-update',
  adopt: 'difm:pdf:sign-adopt',
  finish: 'difm:pdf:sign-finish',
} as const;

// The PDF shapes themselves are Jini's; only the channel names above belong to this app.

/** A PDF as the PDFs page and `pdf.list` show it: page count and signing progress included. */
// PdfListEntry

/** Null when the PDF is too large to count quickly, encrypted or unreadable. */
// PdfListEntry.pages

/** Signing fields placed on this PDF and how many still wait for a value. */
// PdfListEntry.signing

/** `ocr` matches come from reading an image-only page and carry a 0 to 1 `confidence`. `ocr-skipped` marks a page OCR did not read, with the `reason`. */
// PdfFindMatch
export {
  fileDetailsTabs, initialPdfView, maxSignatureImageLength, maxSigningFields, pdfFileIdPattern, pdfIdFromHash, pdfIdsInMessage,
  pdfsHash, pdfSigningPanels, pdfViewerTabs, selectedPdfSigner, viewerSheetSizing,
} from '@jini-ai/office/pdf';
export type {
  FileDetailsTab, PdfBridge, PdfEdits, PdfFillDraftInput, PdfFillDraftResult, PdfFindInput, PdfFindMatch, PdfFormTarget,
  PdfLibraryEntry, PdfListEntry, PdfPageObservation, PdfSignatureRequest, PdfSignatureResponse, PdfSigningBridge, PdfSigningChange,
  PdfSigningDraft, PdfSigningFillValue, PdfSigningPanel, PdfSigningTarget, PdfViewChanges, PdfViewerTab, PdfViewState, ViewerFileSheet,
} from '@jini-ai/office/pdf';
