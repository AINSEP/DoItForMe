import { useEffect, useRef, useState } from 'react';
import type { PdfResult, PdfViewDocument, PdfViewerPort } from '@difm/pdf';

type Document = PdfViewDocument<HTMLCanvasElement>;
type Match = { page: number; count: number; snippet: string };
type SearchResult = { matches: Match[]; current: number };

function usePdfDocument({ viewer, bytes }: { viewer: PdfViewerPort<HTMLCanvasElement>; bytes: Uint8Array }) {
  const [loaded, setLoaded] = useState<{ bytes: Uint8Array; result: PdfResult<Document> }>();
  useEffect(() => {
    let active = true;
    let doc: Document | undefined;
    void viewer.open({ bytes }).then((result) => {
      if (result.kind === 'ok') doc = result.value;
      if (active) setLoaded({ bytes, result });
      else void doc?.close();
    }).catch(() => {
      if (active) setLoaded({ bytes, result: { kind: 'error', message: 'Could not open the PDF viewer.' } });
    });
    return () => { active = false; void doc?.close(); };
  }, [bytes, viewer]);
  return loaded?.bytes === bytes ? loaded.result : undefined;
}

function PdfCanvas({ doc, page }: { doc: Document; page: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    const controller = new AbortController();
    setError('');
    void doc.render({ page, surface, maxWidth: 1080, signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted && result.kind !== 'ok') setError(result.message);
    });
    return () => controller.abort();
  }, [doc, page]);
  return <div className="difm-pdf-paper">
    {error && <p role="alert">{error}</p>}
    <canvas ref={canvas} hidden={Boolean(error)} aria-label={`PDF page ${page}`} />
  </div>;
}

function matchPage({ text, query, page }: { text: string; query: string; page: number }): Match | undefined {
  const raw = text.replace(/\s+/gu, ' ');
  const normalized = raw.normalize('NFC').toLowerCase();
  const first = normalized.indexOf(query);
  if (first < 0) return;
  let count = 0;
  for (let index = first; index >= 0; index = normalized.indexOf(query, index + query.length)) count++;
  const snippet = raw.slice(Math.max(0, first - 36), first + query.length + 48);
  return { page, count, snippet };
}

async function searchPages({ doc, query, signal }: { doc: Document; query: string; signal: AbortSignal }): Promise<PdfResult<Match[]>> {
  const matches: Match[] = [];
  for (let page = 1; page <= doc.pageCount && !signal.aborted; page++) {
    const result = await doc.text({ page });
    if (result.kind !== 'ok') return result;
    const match = matchPage({ page, text: result.value.text, query });
    if (match) matches.push(match);
  }
  return { kind: 'ok', value: matches };
}

function useFind({ doc, setPage }: { doc: Document; setPage: (page: number) => void }) {
  const active = useRef<AbortController>(null);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<SearchResult>();
  const [status, setStatus] = useState('');
  useEffect(() => () => active.current?.abort(), [doc]);
  const find = async () => {
    const normalized = query.trim().replace(/\s+/gu, ' ').normalize('NFC').toLowerCase();
    if (!normalized) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setResult(undefined);
    setStatus('Searching…');
    const found = await searchPages({ doc, query: normalized, signal: controller.signal });
    if (controller.signal.aborted) return;
    if (found.kind !== 'ok') return setStatus(found.message);
    setStatus(found.value.length ? '' : 'No matches.');
    setResult({ matches: found.value, current: 0 });
    if (found.value[0]) setPage(found.value[0].page);
  };
  const move = ({ delta }: { delta: number }) => {
    if (!result?.matches.length) return;
    const current = (result.current + delta + result.matches.length) % result.matches.length;
    setResult({ ...result, current });
    setPage(result.matches[current]!.page);
  };
  return { query, status, result, find, move, setQuery: ({ value }: { value: string }) => {
    active.current?.abort();
    setStatus('');
    setResult(undefined);
    setQuery(value);
  } };
}

function PdfSearch({ doc, setPage }: { doc: Document; setPage: (page: number) => void }) {
  const { find, query, status, result, move, setQuery } = useFind({ doc, setPage });
  const match = result?.matches[result.current];
  return <div className="difm-pdf-search">
    <form className="difm-pdf-controls" onSubmit={(event) => { event.preventDefault(); void find(); }}>
      <input type="search" aria-label="Find text in PDF" placeholder="Find text…" value={query} maxLength={240}
        onChange={(event) => setQuery({ value: event.currentTarget.value })} />
      <button disabled={!query.trim()}>Find</button>
      {match && <>
        <button type="button" aria-label="Previous matching page" onClick={() => move({ delta: -1 })}>‹</button>
        <button type="button" aria-label="Next matching page" onClick={() => move({ delta: 1 })}>›</button>
      </>}
    </form>
    <div className="difm-pdf-find-result" role="status">
      {status || (match && `Page ${match.page} · ${match.count} matches · ${match.snippet}`)}
    </div>
  </div>;
}

function PdfPages({ doc, page, setPage, searchable }: { doc: Document; page: number; setPage: (page: number) => void; searchable: boolean }) {
  return <div className="difm-pdf-viewer">
    <div className="difm-pdf-toolbar">
      <div className="difm-pdf-controls" aria-label="Page navigation">
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
        <span>{page} / {doc.pageCount}</span>
        <button disabled={page >= doc.pageCount} onClick={() => setPage(page + 1)}>Next</button>
      </div>
      {searchable && <PdfSearch doc={doc} setPage={setPage} />}
    </div>
    <PdfCanvas key={page} doc={doc} page={page} />
  </div>;
}

export function PdfViewer({ bytes, viewer, searchable }: { bytes: Uint8Array; viewer: PdfViewerPort<HTMLCanvasElement>; searchable: boolean }) {
  const loaded = usePdfDocument({ bytes, viewer });
  const [page, setPage] = useState(1);
  if (!loaded) return <p role="status">Opening PDF…</p>;
  if (loaded.kind !== 'ok') return <p role="alert">{loaded.message}</p>;
  return <PdfPages doc={loaded.value} page={Math.min(page, loaded.value.pageCount)} setPage={setPage} searchable={searchable} />;
}
