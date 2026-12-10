import { lazy, type ComponentProps } from 'react';
import { useT } from '@jini-ai/ui';
import { formatSize, libraryError, useLibraryAction, useLibraryQuery, ViewerSheet } from '@difm/library-media/react';
import { loadPdfFile, loadPdfsPage, loadSlidesPage, type DocumentsUi } from '@difm/documents/react';
import { pageContextMarks } from './page-context.ts';
import { clearAssistantObject, selectAssistantObject } from '../assistant-context.ts';
import { deliverDownload, dropLibraryFiles, invoke, pickPdfFiles } from '../bridge.ts';
import { FileDropHint, useFileDrop } from '../components/FileDrop.tsx';
import { TabBar, TabPanel } from '../components/SectionTabs.tsx';
import { useFormats } from '../i18n/index.ts';
import { diagnostic } from '../i18n/diagnostics.ts';
import { ColorFields, DesignModal, DialogActions, ShapeFields } from './design-dialogs.tsx';
import { useSave } from '@difm/views-design/react';
import { composeForAssistant } from './command-effects.ts';
import { Glyph, IconButton } from '../shared/IconButton.tsx';
import { importMessage } from '../shared/library-ui.ts';
import { usePageHash } from '../shared/page-hash.ts';
import { EmptyState, PageHeading } from '../shared/PageLayout.tsx';
import { DialogX } from '../shared/WorkspaceDialog.tsx';
import { signatureFontStacks, signatureInitialsFont, signatureInk } from '../theme/difm-theme.ts';
import { PageDialog } from '../views/PageDialog.tsx';
import { slideAssets } from './documents-export.ts';
import { RecordBacklinks } from './notes-task-links.tsx';

export const documentsUi: DocumentsUi = {
  ViewerSheet, bindPdfViewer: ({ bridge }) => ({
    open: async (input) => {
      const { bindPdfViewer } = await import('../pages/pdf/adapter.ts');
      return bindPdfViewer({ bridge }).open(input);
    },
  }),
  deliverDownload, slideAssets,
  readPdfView: (id) => invoke('pdf.view_state', { id }),
  pickPdfs: pickPdfFiles,
  renamePdf: (input) => invoke('pdf.rename', input),
  sharePdf: (input) => invoke('pdf.share', input),
  trashLibraryFile: (id) => invoke('library.delete', { id }),
  exportLibraryFile: (id) => invoke('library.export', { id }),
  createDeck: (title) => invoke('deck.create', { title }),
  editDeck: ({ type, ...input }) => invoke(`deck.${type}`, input),
  exportDeck: (input) => invoke('deck.export', input),
  useT, useFormats, usePageHash, useLibraryAction, useLibraryQuery, useFileDrop, useSave, invoke,
  diagnostic, pageEntity: pageContextMarks.entity, pageTab: pageContextMarks.tab, clearAssistantObject, selectAssistantObject, composeForAssistant,
  importMessage, formatSize, libraryError, dropLibraryFiles, signatureFontStacks, signatureInitialsFont, signatureInk,
  IconButton, Glyph, DialogX, FileDropHint, RecordBacklinks, PageHeading, EmptyState, PageDialog, TabBar, TabPanel,
  DesignModal, DialogActions, ShapeFields, ColorFields,
};

const File = lazy(loadPdfFile);
const Pdfs = lazy(loadPdfsPage);
const Slides = lazy(loadSlidesPage);
export function PdfFile(props: Omit<ComponentProps<typeof File>, 'ui'>) {
  return <File {...props} ui={documentsUi} />;
}
export function PdfsPage(props: Omit<ComponentProps<typeof Pdfs>, 'ui'>) {
  return <Pdfs {...props} ui={documentsUi} />;
}
export function SlidesPage(props: Omit<ComponentProps<typeof Slides>, 'ui'>) {
  return <Slides {...props} ui={documentsUi} />;
}
