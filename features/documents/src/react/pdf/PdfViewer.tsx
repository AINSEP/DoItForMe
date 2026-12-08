import type { DocumentsUi } from '../ports.js';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { PdfResult, PdfViewDocument, PdfViewerPort } from '@difm/pdf';
import type { PdfBridge, PdfFindMatch } from '@difm/contracts';
import { signingError } from './signing-state.js';
import type { PdfView } from './view-state.js';

type Document = PdfViewDocument<HTMLCanvasElement>;
type Match = { page: number; items: PdfFindMatch[] };
type SearchResult = { matches: Match[]; current: number };

function catalogPdfOpenFailure(error: unknown): PdfResult<Document> {
  const message = error instanceof Error && /ERR-[A-Z0-9-]+/u.test(error.message)
    ? error.message : 'Could not open the PDF viewer.';
  return { kind: 'error', message };
}

function usePdfDocument({ viewer, bytes }: { viewer: PdfViewerPort<HTMLCanvasElement>; bytes: Uint8Array }) {
  const [loaded, setLoaded] = useState<{ bytes: Uint8Array; result: PdfResult<Document> }>();
  useEffect(() => {
    let active = true;
    let doc: Document | undefined;
    void viewer.open({ bytes }).then((result) => {
      if (result.kind === 'ok') doc = result.value;
      if (active) setLoaded({ bytes, result });
      else void doc?.close();
    }).catch((error: unknown) => {
      if (active) setLoaded({ bytes, result: catalogPdfOpenFailure(error) });
    });
    return () => { active = false; void doc?.close(); };
  }, [bytes, viewer]);
  return loaded?.bytes === bytes ? loaded.result : undefined;
}

function PdfCanvas({ ui, doc, page, zoom, children }: { doc: Document; page: number; zoom: number; children?: ReactNode } & { ui: DocumentsUi }) {
  const { useFormats, diagnostic } = ui;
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
  return <div className="difm-pdf-paper" style={{ '--pdf-scale': zoom / 100 } as CSSProperties}>
    {error && <p role="alert">{diagnostic(error, t)}</p>}
    <div className="difm-pdf-canvas-frame">
      <canvas ref={canvas} hidden={Boolean(error)} aria-label={t('PDF page {v1}', { v1: number(page) })} />
      {ready && children}
    </div>
  </div>;
}

function useFind({ bridge, id, setPage }: { bridge: PdfBridge; id: string; setPage: (page: number) => void }) {
  const generation = useRef(0);
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<SearchResult>();
  const [status, setStatus] = useState('');
  useEffect(() => () => { generation.current++; }, [id]);
  const find = async () => {
    if (!query.trim()) return;
    const request = ++generation.current;
    setResult(undefined);
    setStatus('Searching…');
    try {
      const found = await bridge.find({ id, query, includeLines: false });
      if (request !== generation.current) return;
      const pages = new Map<number, PdfFindMatch[]>();
      for (const item of found) {
        const items = pages.get(item.page) ?? [];
        items.push(item);
        pages.set(item.page, items);
      }
      const matches = Array.from(pages, ([page, items]) => ({ page, items }));
      setStatus(matches.length ? '' : 'No matches.');
      setResult({ matches, current: 0 });
      if (matches[0]) setPage(matches[0].page);
    } catch (error) {
      if (request === generation.current) setStatus(signingError(error));
    }
  };
  const move = (delta: number) => {
    if (!result?.matches.length) return;
    const current = (result.current + delta + result.matches.length) % result.matches.length;
    setResult({ ...result, current });
    setPage(result.matches[current]!.page);
  };
  return { query, status, result, find, move, setQuery: (value: string) => {
    generation.current++;
    setStatus('');
    setResult(undefined);
    setQuery(value);
  } };
}

function PdfSearch({ ui, search }: { search: ReturnType<typeof useFind> } & { ui: DocumentsUi }) {
  const { useFormats, IconButton, diagnostic } = ui;
  const { t, number } = useFormats();
  const { find, query, status, result, move, setQuery } = search;
  const match = result?.matches[result.current];
  return <div className="difm-pdf-search" id="pdf-find">
    <form className="difm-pdf-controls" onSubmit={(event) => { event.preventDefault(); void find(); }}>
      <input autoFocus type="search" aria-label={t('Find text in PDF')} placeholder={t('Find text…')} value={query} maxLength={240}
        onChange={(event) => setQuery(event.currentTarget.value)} />
      <button type="submit" className="difm-button" disabled={!query.trim()}>{t('Find')}</button>
      {match && <>
        <IconButton icon="arrow-up-s-line" label={t('Previous matching page')} onClick={() => move(-1)} />
        <IconButton icon="arrow-down-s-line" label={t('Next matching page')} onClick={() => move(1)} />
      </>}
    </form>
    <div className="difm-pdf-find-result" role="status">
      {status ? diagnostic(status, t, number) : (match && t('Page {v1} · {v2} matches · {v3}',
        { v1: number(match.page), v2: number(match.items.length), v3: match.items[0]!.text.slice(0, 100) }))}
    </div>
  </div>;
}

function FindHighlights({ items }: { items: PdfFindMatch[] }) {
  const first = useRef<HTMLSpanElement>(null);
  useEffect(() => { first.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [items]);
  return <div className="difm-pdf-highlights" aria-hidden="true">
    {items.map(({ bounds: { x, y, width, height } }, index) => <span key={index} ref={index === 0 ? first : undefined}
      style={{ left: x * 100 + '%', top: y * 100 + '%', width: width * 100 + '%', height: height * 100 + '%' }} />)}
  </div>;
}

export type PdfViewerNavigation = { revision?: number; overlay?: (page: number) => ReactNode; signingTools?: ReactNode };

type PdfPagesProps = PdfViewerNavigation & { doc: Document; searchable: boolean; bridge: PdfBridge; id: string; view: PdfView };

function PdfToolbar({ ui, page, pageCount, view, searchable, findButton, signingTools }: {
  page: number; pageCount: number; view: PdfView; searchable: boolean; findButton: React.RefObject<HTMLButtonElement | null>; signingTools?: ReactNode;
} & { ui: DocumentsUi }) {
  const { useFormats, IconButton } = ui;
  const { t, number } = useFormats();
  const { zoom, findOpen } = view.state;
  const setPage = (next: number) => view.change({ page: next });
  return <div className="difm-pdf-toolbar" role="group" aria-label={t('PDF viewer tools')}>
      <div className="difm-pdf-controls" role="group" aria-label={t('Page navigation')}>
        <IconButton icon="arrow-left-s-line" label={t('Previous page')} disabled={page <= 1} onClick={() => setPage(page - 1)} />
        <span className="difm-pdf-page-number" aria-live="polite">{number(page)} / {number(pageCount)}</span>
        <IconButton icon="arrow-right-s-line" label={t('Next page')} disabled={page >= pageCount} onClick={() => setPage(page + 1)} />
      </div>
      <div className="difm-pdf-controls">
        <IconButton icon="zoom-out-line" label={t('Zoom out')} disabled={zoom <= 50} onClick={() => view.change({ zoom: Math.max(50, zoom - 25) })} />
        <IconButton icon="fullscreen-line" label={t('Fit to width')} disabled={zoom === 100} onClick={() => view.change({ zoom: 100 })} />
        <IconButton icon="zoom-in-line" label={t('Zoom in')} disabled={zoom >= 250} onClick={() => view.change({ zoom: Math.min(250, zoom + 25) })} />
        {zoom !== 100 && <span className="difm-pdf-zoom" aria-live="polite">{number(zoom)}%</span>}
      </div>
      <IconButton ref={findButton} icon="search-line" label={t(searchable ? 'Find text in PDF' : 'No searchable text layer was found.')}
        disabled={!searchable} aria-expanded={searchable && findOpen} aria-controls={searchable && findOpen ? 'pdf-find' : undefined}
        onClick={() => view.change({ findOpen: !findOpen })} />
      {signingTools}
    </div>;
}

function PdfPages({ ui, useFindHook = useFind, doc, view, searchable, overlay, bridge, id, revision, signingTools }: PdfPagesProps & { ui: DocumentsUi; useFindHook?: typeof useFind }) {
  const { pageEntity, pageTab } = ui;
  const { zoom, findOpen } = view.state;
  const page = Math.min(view.state.page, doc.pageCount);
  const setPage = (next: number) => view.change({ page: next });
  const search = useFindHook({ bridge, id, setPage });
  const findButton = useRef<HTMLButtonElement>(null);
  const matches = findOpen ? search.result?.matches.find((match) => match.page === page)?.items : undefined;
  return <div className="difm-pdf-viewer" {...pageEntity({ kind: 'pdf', id, page, revision: revision ?? null, reference: 'PDF:' + id }, true)}
    {...pageTab(view.state.panel)} onKeyDown={(event) => {
    if (event.key === 'Escape' && findOpen) {
      event.stopPropagation();
      view.change({ findOpen: false });
      findButton.current?.focus();
    }
  }}>
    <PdfToolbar ui={ui} page={page} pageCount={doc.pageCount} view={view} searchable={searchable} findButton={findButton} signingTools={signingTools} />
    {searchable && findOpen && <PdfSearch ui={ui} search={search} />}
    <PdfCanvas ui={ui} key={page} doc={doc} page={page} zoom={zoom}>
      {matches && <FindHighlights items={matches} />}
      {overlay?.(page)}
    </PdfCanvas>
  </div>;
}

export function PdfViewer({ ui, usePdfDocumentHook = usePdfDocument, bytes, viewer, navigation, ...props }: Omit<PdfPagesProps, 'doc' | keyof PdfViewerNavigation> & {
  bytes: Uint8Array; viewer: PdfViewerPort<HTMLCanvasElement>; navigation?: PdfViewerNavigation;
} & { ui: DocumentsUi; usePdfDocumentHook?: typeof usePdfDocument }) {
  const { useT, diagnostic } = ui;
  const t = useT();
  const loaded = usePdfDocumentHook({ bytes, viewer });
  if (!loaded) return <p role="status">{t('Opening PDF…')}</p>;
  if (loaded.kind !== 'ok') return <p role="alert">{diagnostic(loaded.message, t)}</p>;
  return <PdfPages ui={ui} {...props} doc={loaded.value} {...navigation} />;
}
