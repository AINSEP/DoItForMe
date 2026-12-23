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
export {
  fileDetailsTabs, initialPdfView, maxSignatureImageLength, maxSigningFields, pdfFileIdPattern, pdfIdFromHash, pdfIdsInMessage,
  pdfsHash, pdfSigningPanels, pdfViewerTabs, selectedPdfSigner, viewerSheetSizing,
} from '@jini-ai/office/pdf';
export type {
  FileDetailsTab, PdfBridge, PdfEdits, PdfFillDraftInput, PdfFillDraftResult, PdfFindInput, PdfFindMatch, PdfFormTarget,
  PdfLibraryEntry, PdfListEntry, PdfPageObservation, PdfSignatureRequest, PdfSignatureResponse, PdfSigningBridge, PdfSigningChange,
  PdfSigningDraft, PdfSigningFillValue, PdfSigningPanel, PdfSigningTarget, PdfViewChanges, PdfViewerTab, PdfViewState, ViewerFileSheet,
} from '@jini-ai/office/pdf';
