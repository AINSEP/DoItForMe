import { diagnostic } from '../../i18n/diagnostics.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useMemo, useState } from 'react';
import type { PdfInspection, PdfResult, PdfValue } from '@difm/pdf';
import type { PdfBridge } from '../../../contracts/pdf.ts';
import { RecordBacklinks } from '../notes/task-links.tsx';
import { bindPdfViewer } from './adapter.ts';
import { PdfFields } from './PdfFields.tsx';
import { PdfViewer } from './PdfViewer.tsx';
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
  const { encrypted, xfa, signed, hasTextLayer, acroFormFallback } = inspection.value;
  if (encrypted) return 'This PDF is encrypted.';
  if (xfa && !acroFormFallback) return 'This document uses XFA forms.';
  if (acroFormFallback && !signed) return 'Draft copies use this PDF’s AcroForm fields.';
  if (signed) return 'This copy is read-only because the PDF has a digital signature.';
  if (hasTextLayer === false) return 'No searchable text layer was found.';
  return '';
}

function useFormEdits({ bridge, id }: { bridge: PdfBridge; id: string }) {
  const [values, setValues] = useState<Readonly<Record<string, PdfValue>>>({});
  const [preview, setPreview] = useState<Uint8Array>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const change = ({ name, value }: { name: string; value: PdfValue }) => {
    setValues((current) => ({ ...current, [name]: value }));
    setStatus('');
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
        const result = await bridge.save({ id, values });
        if (result.kind !== 'ok') setStatus(result.message);
        else if (result.value.saved) setStatus('PDF copy saved.');
      }
    } catch (error) { setStatus(displayError({ error })); }
    finally { setBusy(false); }
  };
  return { values, preview, busy, status, change, run };
}

type Edits = ReturnType<typeof useFormEdits>;
type Viewer = ReturnType<typeof bindPdfViewer>;

function PdfDocumentContent({ file, edits, viewer }: { file: PdfSource; edits: Edits; viewer: Viewer }) {
  const t = useT();
  const { inspection, bytes } = file;
  const info = inspection.kind === 'ok' ? inspection.value : undefined;
  const notice = pdfNotice({ inspection });
  return <>
    {notice && <p className="difm-pdf-notice" role="status">{t(notice)}</p>}
    {edits.status && <p className="difm-pdf-notice" role="status">{diagnostic(edits.status, t)}</p>}
    {info && <div className="difm-pdf-workspace">
      <PdfViewer bytes={edits.preview ?? bytes} viewer={viewer} searchable={info.hasTextLayer === true} />
      {!info.encrypted && !info.signed && (!info.xfa || info.acroFormFallback) && <PdfFields fields={info.fields} values={edits.values} onChange={edits.change} />}
    </div>}
  </>;
}

export default function PdfFile({ id, bridge }: { id: string; bridge: PdfBridge }) {
  const t = useT();
  const { file, error } = usePdfFile({ bridge, id });
  const edits = useFormEdits({ bridge, id });
  const viewer = useMemo(() => bindPdfViewer({ bridge }), [bridge]);
  if (error) return <p role="alert">{diagnostic(error, t)}</p>;
  if (!file) return <p role="status">{t('Reading PDF…')}</p>;
  const changed = Object.keys(edits.values).length > 0;
  return <section className="difm-pdf-document">
    {changed && <div className="difm-pdf-controls">
      <button disabled={edits.busy} onClick={() => void edits.run({ action: 'preview' })}>{t('Preview changes')}</button>
      <button disabled={edits.busy} onClick={() => void edits.run({ action: 'save' })}>{t('Save edited copy')}</button>
    </div>}
    <PdfDocumentContent file={file} edits={edits} viewer={viewer} />
    <RecordBacklinks kind="pdf" id={id} />
  </section>;
}
