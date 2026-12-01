import { useEffect, useMemo, useState } from 'react';
import type { PdfBridge } from '../../../contracts/pdf.ts';
import { bindPdfViewer } from '../pdf/adapter.ts';
import { PdfViewer } from '../pdf/PdfViewer.tsx';
import { libraryError } from './library-state.ts';
import '../pdf/pdf.css';

export default function LibraryPdfPreview({ id, pdf }: { id: string; pdf: PdfBridge }) {
  const [file, setFile] = useState<Awaited<ReturnType<PdfBridge['read']>>>();
  const [error, setError] = useState('');
  const viewer = useMemo(() => bindPdfViewer({ bridge: pdf }), [pdf]);
  useEffect(() => {
    let mounted = true;
    void pdf.read({ id }).then((result) => { if (mounted) setFile(result); })
      .catch((error: unknown) => { if (mounted) setError(libraryError({ error })); });
    return () => { mounted = false; };
  }, [id, pdf]);
  if (error) return <p role="alert">{error}</p>;
  if (!file) return <p role="status">Opening PDF…</p>;
  if (file.inspection.kind !== 'ok') return <p role="status">{file.inspection.message}</p>;
  if (file.inspection.value.encrypted) return <p role="status">This PDF is encrypted.</p>;
  return <PdfViewer bytes={file.bytes} viewer={viewer} searchable={file.inspection.value.hasTextLayer === true} />;
}
