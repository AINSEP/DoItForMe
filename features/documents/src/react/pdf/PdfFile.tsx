import type { DocumentsUi } from '../ports.js';
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import type { PdfInspection, PdfResult, PdfValue } from '@difm/pdf';
import { fileDetailsTabs, pdfSigningPanels, pdfViewerTabs, pdfsHash, type FileDetailsTab, type PdfBridge, type PdfViewState,
  type PdfViewerTab, type ViewerFileSheet } from '@difm/contracts';
import { formWidgets, PdfFields, PdfFormPage } from './PdfFields.js';
import { PdfSigningWorkspace } from './PdfSigningWorkspace.js';
import { PdfViewer } from './PdfViewer.js';
import { usePdfView, type PdfView } from './view-state.js';
import './pdf.css';

type PdfSource = Awaited<ReturnType<PdfBridge['read']>>;

function displayError({ error }: { error: unknown }) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /u, '') : 'The PDF operation failed.';
}

function usePdfFile({ bridge, id }: { bridge: PdfBridge; id: string }) {
  const [file, setFile] = useState<PdfSource>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void bridge.read({ id }).then((result) => { if (active) setFile(result); })
      .catch((error: unknown) => { if (active) setError(displayError({ error })); });
    return () => { active = false; };
  }, [bridge, id]);
  return { file, error };
}

function pdfNotice({ inspection }: { inspection: PdfResult<PdfInspection> }) {
  if (inspection.kind !== 'ok') return inspection.message;
  const { encrypted, xfa, signed, acroFormFallback } = inspection.value;
  if (encrypted) return 'This PDF is encrypted.';
  if (xfa && !acroFormFallback) return 'This document uses XFA forms.';
  if (acroFormFallback && !signed) return 'Draft copies use this PDF’s AcroForm fields.';
  if (signed) return 'This copy is read-only because the PDF has a digital signature.';
  return '';
}

function useFormEdits({ bridge, id, invoke }: { bridge: PdfBridge; id: string; invoke: DocumentsUi['invoke'] }) {
  const [values, setValues] = useState<Readonly<Record<string, PdfValue>>>({});
  const [preview, setPreview] = useState<Uint8Array>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [savedId, setSavedId] = useState<string>();
  const change = ({ name, value }: { name: string; value: PdfValue }) => {
    setValues((current) => ({ ...current, [name]: value }));
    setStatus('');
    setSavedId(undefined);
  };
  const run = async ({ action }: { action: 'preview' | 'save' }) => {
    setBusy(true);
    setStatus('');
    try {
      if (action === 'preview') {
        const result = await bridge.preview({ id, values });
        if (result.kind === 'ok') { setPreview(result.value); setStatus('Preview updated.'); }
        else setStatus(result.message);
      } else {
        const result = await invoke('pdf.fill', { fileId: id, values });
        if (result.kind !== 'ok') setStatus(result.message);
        else if (result.value.drafts[0]) {
          setSavedId(result.value.drafts[0].id);
          setStatus('PDF draft saved. The original was kept.');
        }
      }
    } catch (error) { setStatus(displayError({ error })); }
    finally { setBusy(false); }
  };
  return { values, preview, busy, status, savedId, change, run };
}

type Edits = ReturnType<typeof useFormEdits>;
type Viewer = ReturnType<DocumentsUi['bindPdfViewer']>;

function canEditPdf(info: PdfInspection, electronicSigned?: boolean) {
  return !electronicSigned && !info.encrypted && !info.signed && (!info.xfa || info.acroFormFallback);
}

type Sheet = { fileSheet?: ViewerFileSheet<ReactNode>; title?: string };
type DocumentProps = Sheet & { file: PdfSource; edits: Edits; viewer: Viewer; bridge: PdfBridge; id: string; view: PdfView };

const tabLabels: Record<PdfViewerTab, string> = {
  fields: 'Fields', signers: 'Signers', sign: 'Sign', details: 'Details', tags: 'Labels', actions: 'Actions',
};
const isFileTab = (tab: PdfViewerTab): tab is FileDetailsTab => fileDetailsTabs.some((id) => id === tab);

function PdfSheet({ ui, view, fileSheet, title, children, signing, form, tools }: Sheet & {
  ui: DocumentsUi; view: PdfView; children: ReactNode; signing?: boolean; form?: ReactNode;
  tools?: { summary?: ReactNode; content: ReactNode };
}) {
  const t = ui.useT();
  const { panel, panelOpen, sheetHeight } = view.state;
  const available = fileSheet ? pdfViewerTabs : signing ? pdfSigningPanels : form ? ['fields'] as const : [];
  if (!available.length) return children;
  const active = available.find((id) => id === panel) ?? available[0]!;
  const content = isFileTab(active) ? fileSheet?.content(active) : tools?.content ??
    (active === 'fields' ? form ?? <p>{t('No form fields are available.')}</p> : <p>{t('Signing is unavailable for this PDF.')}</p>);
  return <ui.ViewerSheet open={panelOpen} height={sheetHeight} active={active}
    tabs={available.map((id) => ({ id, label: t(tabLabels[id]) }))}
    onToggle={(panelOpen) => view.change({ panelOpen })} onResize={(sheetHeight) => view.change({ sheetHeight, panelOpen: true })}
    onSelect={(id) => {
      const panel = pdfViewerTabs.find((tab) => tab === id);
      if (panel) view.change({ panel });
    }}
    summary={tools?.summary ?? fileSheet?.summary ?? <strong>{title}</strong>} content={content}>{children}</ui.ViewerSheet>;
}

function PdfDocumentViewer({ ui, file, edits, viewer, bridge, id, view, info, fileSheet, title }: DocumentProps & { info: PdfInspection; ui: DocumentsUi }) {
  const group = useId();
  const pages = useMemo(() => formWidgets(info.fields), [info.fields]);
  const focused = view.state.focusedFormField;
  const interactiveForms = canEditPdf(info, file.electronicSigned);
  const form = { values: edits.values, onChange: interactiveForms ? edits.change : undefined, focused };
  const fieldList = pages.size ? <PdfFields ui={ui} form={form} pages={pages} focus={(focusedFormField) => view.change({ focusedFormField })} /> : undefined;
  const source = { bytes: edits.preview ?? file.bytes, viewer, searchable: info.hasTextLayer !== false, bridge, id, view,
    pageSizes: info.pageSizes, formFocus: focused ? info.fields.find(({ name }) => name === focused.name)?.widgets?.[focused.widget] : undefined,
    interactiveForms, formOverlay: (page: number) => {
      const entries = pages.get(page);
      return entries && <PdfFormPage ui={ui} form={form} entries={entries} group={group} />;
    },
  };
  const sheet = { ui, fileSheet, title, view, form: fieldList };
  if (!interactiveForms) return <PdfSheet {...sheet}><PdfViewer ui={ui} {...source} /></PdfSheet>;
  return <PdfSigningWorkspace ui={ui} bridge={bridge} id={id} values={edits.values} view={view} form={fieldList}>
    {(navigation, tools) => <PdfSheet {...sheet} signing tools={tools}><PdfViewer ui={ui} {...source} navigation={navigation} /></PdfSheet>}
  </PdfSigningWorkspace>;
}

function PdfDocumentContent(props: DocumentProps & { ui: DocumentsUi }) {
  const { useT, diagnostic } = props.ui;
  const t = useT();
  const { file, edits } = props;
  const { inspection } = file;
  const notice = file.electronicSigned ? 'Signed copy with flattened fields and a signing certificate.' : pdfNotice({ inspection });
  return <>
    {notice && <p className="difm-pdf-notice" role="status">{t(notice)}</p>}
    {edits.status && <p className="difm-pdf-notice" role="status">{diagnostic(edits.status, t)}</p>}
    <div className="difm-pdf-workspace">
      {inspection.kind === 'ok' ? <PdfDocumentViewer {...props} info={inspection.value} />
        : <PdfSheet ui={props.ui} view={props.view} title={props.title} fileSheet={props.fileSheet}><div className="difm-pdf-viewer" /></PdfSheet>}
    </div>
  </>;
}

export default function PdfFile({ ui, usePdfViewHook = usePdfView, usePdfFileHook = usePdfFile, useFormEditsHook = useFormEdits, id, title, bridge, signRoute, onView, fileSheet }: Sheet & { id: string; bridge: PdfBridge; signRoute: boolean; onView?: (view: PdfViewState) => void } & { ui: DocumentsUi; usePdfViewHook?: typeof usePdfView; usePdfFileHook?: typeof usePdfFile; useFormEditsHook?: typeof useFormEdits }) {
  const { useT, selectAssistantObject, clearAssistantObject, diagnostic, RecordBacklinks } = ui;
  const t = useT();
  const view = usePdfViewHook(ui, bridge, id, signRoute);
  useEffect(() => { onView?.(view.state); }, [onView, view.state]);
  const { file, error } = usePdfFileHook({ bridge, id });
  const linkedSheet = fileSheet && {
    ...fileSheet,
    content: (tab: FileDetailsTab) => <>{fileSheet.content(tab)}{tab === 'details' && <RecordBacklinks kind="pdf" id={id} />}</>,
  };
  const { page, focusedFieldId } = view.state;
  useEffect(() => {
    if (!title) return;
    selectAssistantObject({ kind: 'pdf', id, title, page, fieldId: focusedFieldId ?? undefined });
    return () => clearAssistantObject(id, 'pdf');
  }, [id, title, page, focusedFieldId]);
  const edits = useFormEditsHook({ bridge, id, invoke: ui.invoke });
  const viewer = useMemo(() => ui.bindPdfViewer({ bridge }), [bridge, ui]);
  if (!file) return <div className="difm-pdf-document">
    <PdfSheet ui={ui} view={view} title={title} fileSheet={linkedSheet}>
      <div className="difm-pdf-viewer">{error ? <p role="alert">{diagnostic(error, t)}</p> : <p role="status">{t('Reading PDF…')}</p>}</div>
    </PdfSheet>
  </div>;
  const changed = Object.keys(edits.values).length > 0;
  return <section className="difm-pdf-document">
    {changed && <div className="difm-pdf-controls">
      <button disabled={edits.busy} onClick={() => void edits.run({ action: 'preview' })}>{t('Preview changes')}</button>
      <button disabled={edits.busy} onClick={() => void edits.run({ action: 'save' })}>{t('Save edited copy')}</button>
      {edits.savedId && <a className="difm-button" href={pdfsHash(edits.savedId)}>{t('Open edited copy')}</a>}
    </div>}
    {view.error && <p className="difm-pdf-notice" role="alert">{diagnostic(view.error, t)}</p>}
    <PdfDocumentContent ui={ui} key={id} file={file} edits={edits} viewer={viewer} id={id} bridge={bridge} view={view} title={title} fileSheet={linkedSheet} />
    {!fileSheet && <RecordBacklinks kind="pdf" id={id} />}
  </section>;
}
