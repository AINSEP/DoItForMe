import { diagnostic } from '../../i18n/diagnostics.ts';
import { useFormats } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState, type ReactNode } from 'react';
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
      if (active) setLoaded({ bytes, result: { kind: 'error', message: "Could not open the PDF viewer." } });
    });
    return () => { active = false; void doc?.close(); };
  }, [bytes, viewer]);
  return loaded?.bytes === bytes ? loaded.result : undefined;
}

function PdfCanvas({ doc, page, children }: { doc: Document; page: number; children?: ReactNode }) {
  const { t, number } = useFormats();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    const controller = new AbortController();
    setError('');
    setReady(false);
    void doc.render({ page, surface, maxWidth: 1080, signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      if (result.kind === 'ok') setReady(true);
      else setError(result.message);
    });
    return () => controller.abort();
  }, [doc, page]);
  return <div className="difm-pdf-paper">
    {error && <p role="alert">{diagnostic(error, t)}</p>}
    <div className="difm-pdf-canvas-frame">
      <canvas ref={canvas} hidden={Boolean(error)} aria-label={t('PDF page {v1}', { v1: number(page) })} />
      {ready && children}
    </div>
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
  const { t, number } = useFormats();
  const { find, query, status, result, move, setQuery } = useFind({ doc, setPage });
  const match = result?.matches[result.current];
  return <div className="difm-pdf-search">
    <form className="difm-pdf-controls" onSubmit={(event) => { event.preventDefault(); void find(); }}>
      <input type="search" aria-label={t('Find text in PDF')} placeholder={t('Find text…')} value={query} maxLength={240}
        onChange={(event) => setQuery({ value: event.currentTarget.value })} />
      <button disabled={!query.trim()}>{t('Find')}</button>
      {match && <>
        <button type="button" aria-label={t('Previous matching page')} title={t('Previous matching page')} onClick={() => move({ delta: -1 })}>‹</button>
        <button type="button" aria-label={t('Next matching page')} title={t('Next matching page')} onClick={() => move({ delta: 1 })}>›</button>
      </>}
    </form>
    <div className="difm-pdf-find-result" role="status">
      {status ? diagnostic(status, t, number) : (match && t('Page {v1} · {v2} matches · {v3}', { v1: number(match.page), v2: number(match.count), v3: match.snippet }))}
    </div>
  </div>;
}

export type PdfViewerNavigation = { page: number; setPage: (page: number) => void; overlay?: (page: number) => ReactNode };

function PdfPages({ doc, page, setPage, searchable, overlay }: PdfViewerNavigation & { doc: Document; searchable: boolean }) {
  const { t, number } = useFormats();
  return <div className="difm-pdf-viewer">
    <div className="difm-pdf-toolbar">
      <div className="difm-pdf-controls" aria-label={t('Page navigation')}>
        <button disabled={page <= 1} onClick={() => setPage(page - 1)}>{t('Previous')}</button>
        <span>{number(page)} / {number(doc.pageCount)}</span>
        <button disabled={page >= doc.pageCount} onClick={() => setPage(page + 1)}>{t('Next')}</button>
      </div>
      {searchable && <PdfSearch doc={doc} setPage={setPage} />}
    </div>
    <PdfCanvas key={page} doc={doc} page={page}>{overlay?.(page)}</PdfCanvas>
  </div>;
}

export function PdfViewer({ bytes, viewer, searchable, navigation, initialPage, onPage }: {
  bytes: Uint8Array; viewer: PdfViewerPort<HTMLCanvasElement>; searchable: boolean; navigation?: PdfViewerNavigation; initialPage?: number; onPage?: (page: number) => void;
}) {
  const t = useT();
  const loaded = usePdfDocument({ bytes, viewer });
  const [page, setPage] = useState(initialPage ?? 1);
  const currentPage = loaded?.kind === 'ok' ? Math.min(navigation?.page ?? page, loaded.value.pageCount) : undefined;
  useEffect(() => { if (currentPage !== undefined) onPage?.(currentPage); }, [currentPage, onPage]);
  if (!loaded) return <p role="status">{t('Opening PDF…')}</p>;
  if (loaded.kind !== 'ok') return <p role="alert">{diagnostic(loaded.message, t)}</p>;
  return <PdfPages doc={loaded.value} page={currentPage ?? 1} setPage={navigation?.setPage ?? setPage} searchable={searchable} overlay={navigation?.overlay} />;
}
