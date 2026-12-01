import { useEffect, useMemo, useState } from 'react';
import type { PdfInspection, PdfResult, PdfValue } from '@difm/pdf';
import type { PdfBridge, PdfLibraryEntry } from '../../../contracts/pdf.ts';
import { useRecordId, linkHref } from '../notes/shared.ts';
import { RecordBacklinks } from '../notes/task-links.tsx';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { bindPdfViewer } from './adapter.ts';
import { PdfFields } from './PdfFields.tsx';
import { PdfViewer } from './PdfViewer.tsx';
import './pdf.css';

type PdfSource = Awaited<ReturnType<PdfBridge['read']>>;

function displayError({ error }: { error: unknown }) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': Error: /u, '') : 'The PDF operation failed.';
}

function useLibrary({ bridge }: { bridge: PdfBridge }) {
  const [entries, setEntries] = useState<PdfLibraryEntry[]>([]);
  const selected = useRecordId({ route: 'pdfs' });
  const setSelected = (id: string) => { location.hash = linkHref({ kind: 'pdf', id }); };
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => void bridge.list({}).then((result) => {
      if (active) setEntries(result);
    }).catch((error: unknown) => { if (active) setStatus(displayError({ error })); });
    const unsubscribe = bridge.onChanged({ listener: refresh });
    refresh();
    return () => { active = false; unsubscribe(); };
  }, [bridge]);
  const open = async () => {
    setBusy(true);
    setStatus('');
    try {
      const entries = await bridge.import({});
      if (entries[0]) setSelected(entries[0].id);
    } catch (error) { setStatus(displayError({ error })); }
    finally { setBusy(false); }
  };
  return { entries, select: setSelected, selected: entries.find(({ id }) => id === selected), status, open, busy };
}

function LibraryList({ entries, selected, select }: {
  entries: PdfLibraryEntry[]; selected: string | undefined; select: (id: string) => void;
}) {
  return <nav className="difm-pdf-library" aria-label="PDF library">
    {entries.map(({ id, name, status }) => <button type="button" key={id} aria-current={selected === id ? 'true' : undefined}
      onClick={() => select(id)}>
      <span>{name}</span>
      {status !== 'local' && <small>{status === 'draft' ? 'Draft for review' : 'Shared'}</small>}
    </button>)}
  </nav>;
}

function SharePdf({ entry, bridge }: { entry: PdfLibraryEntry; bridge: PdfBridge }) {
  const [status, setStatus] = useState('');
  const shared = entry.status === 'shared';
  const share = async () => {
    try { await bridge.share({ id: entry.id, shared: !shared }); setStatus(''); }
    catch (error) { setStatus(displayError({ error })); }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`PDF:${entry.id}`);
      setStatus('Reference copied. Paste it into your chat message.');
    } catch {
      setStatus(`Paste this reference into chat: PDF:${entry.id}`);
    }
  };
  return <div className="difm-pdf-share">
    <div className="difm-pdf-controls">
      <button onClick={() => void share()}>{shared ? 'Stop sharing' : 'Share with assistant'}</button>
      {shared && <button onClick={() => void copy()}>Copy chat reference</button>}
    </div>
    {status && <p role="status">{status}</p>}
  </div>;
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
  const { inspection, bytes } = file;
  const info = inspection.kind === 'ok' ? inspection.value : undefined;
  const notice = pdfNotice({ inspection });
  return <>
    {notice && <p className="difm-pdf-notice" role="status">{notice}</p>}
    {edits.status && <p className="difm-pdf-notice" role="status">{edits.status}</p>}
    {info && <div className="difm-pdf-workspace">
      <PdfViewer bytes={edits.preview ?? bytes} viewer={viewer} searchable={info.hasTextLayer === true} />
      {!info.encrypted && !info.signed && (!info.xfa || info.acroFormFallback) && <PdfFields fields={info.fields} values={edits.values} onChange={edits.change} />}
    </div>}
  </>;
}

function PdfFile({ entry, bridge }: { entry: PdfLibraryEntry; bridge: PdfBridge }) {
  const { file, error } = usePdfFile({ bridge, id: entry.id });
  const edits = useFormEdits({ bridge, id: entry.id });
  const viewer = useMemo(() => bindPdfViewer({ bridge }), [bridge]);
  if (error) return <p role="alert">{error}</p>;
  if (!file) return <p role="status">Reading PDF…</p>;
  const changed = Object.keys(edits.values).length > 0;
  return <section className="difm-pdf-document" aria-label={entry.name}>
    <div className="difm-pdf-document-heading">
      <h2>{entry.name}</h2>
      <div className="difm-pdf-controls">
        {changed && <button disabled={edits.busy} onClick={() => void edits.run({ action: 'preview' })}>Preview changes</button>}
        <button disabled={edits.busy || file.inspection.kind !== 'ok'} onClick={() => void edits.run({ action: 'save' })}>Save as copy</button>
      </div>
    </div>
    <SharePdf entry={entry} bridge={bridge} />
    <RecordBacklinks kind="pdf" id={entry.id} />
    <PdfDocumentContent file={file} edits={edits} viewer={viewer} />
  </section>;
}

export default function PdfPage({ bridge }: { bridge: PdfBridge }) {
  const { entries, select, selected, status, open, busy } = useLibrary({ bridge });
  return <div className="difm-pdf-page">
    <PageHeading title="PDFs" actions={<button type="button" disabled={busy} onClick={() => void open()}>Open PDFs</button>} />
    {status && <p role="alert">{status}</p>}
    {entries.length ? <div className="difm-pdf-layout">
      <LibraryList entries={entries} selected={selected?.id} select={select} />
      {selected ? <PdfFile key={selected.id} entry={selected} bridge={bridge} /> : <EmptyState title="Select a PDF" />}
    </div> : <EmptyState title="Your PDF library is empty" hint="Open a PDF to view it, fill a form, or share it with the assistant." />}
  </div>;
}
