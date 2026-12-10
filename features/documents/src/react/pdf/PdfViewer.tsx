import type { DocumentsUi } from '../ports.js';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEventHandler, type ReactNode } from 'react';
import type { PdfResult, PdfSigningRect, PdfViewDocument, PdfViewerPort } from '@difm/pdf';
import type { PdfBridge, PdfFindMatch } from '@difm/contracts';
import { signingError } from './signing-state.js';
import { pdfScrollWindow } from './scroll-pages.js';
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

function PdfCanvas({ ui, doc, page, interactiveForms, children }: {
  ui: DocumentsUi; doc: Document; page: number; interactiveForms: boolean; children?: ReactNode;
}) {
  const { t, number } = ui.useFormats();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const surface = canvas.current;
    if (!surface) return;
    const controller = new AbortController();
    setError('');
    void doc.render({ page, surface, maxWidth: 1080, signal: controller.signal, interactiveForms }).then((result) => {
      if (!controller.signal.aborted && result.kind !== 'ok') setError(result.message);
    });
    return () => controller.abort();
  }, [doc, page, interactiveForms]);
  return <>
    {error && <p className="difm-pdf-render-error" role="alert">{ui.diagnostic(error, t)}</p>}
    <canvas ref={canvas} hidden={Boolean(error)} aria-label={t('PDF page {v1}', { v1: number(page) })} />
    {!error && children}
  </>;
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

function PdfSearch({ ui, search, onKeyDown }: { search: ReturnType<typeof useFind>; onKeyDown: KeyboardEventHandler<HTMLDivElement> } & { ui: DocumentsUi }) {
  const { useFormats, IconButton, diagnostic } = ui;
  const { t, number } = useFormats();
  const { find, query, status, result, move, setQuery } = search;
  const match = result?.matches[result.current];
  return <div className="difm-pdf-search" id="pdf-find" onKeyDown={onKeyDown}>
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
  return <div className="difm-pdf-highlights" aria-hidden="true">
    {items.map(({ bounds: { x, y, width, height } }, index) => <span key={index}
      style={{ left: x * 100 + '%', top: y * 100 + '%', width: width * 100 + '%', height: height * 100 + '%' }} />)}
  </div>;
}

export type PdfViewerNavigation = { revision?: number; overlay?: (page: number) => ReactNode; signingTools?: ReactNode; signingFocus?: PdfSigningRect };

type PdfPagesProps = PdfViewerNavigation & { doc: Document; searchable: boolean; bridge: PdfBridge; id: string; view: PdfView;
  pageSizes?: readonly { width: number; height: number }[]; formFocus?: PdfSigningRect; interactiveForms?: boolean; formOverlay?: (page: number) => ReactNode;
};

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

function useContinuousPages(doc: Document, view: PdfView, focus?: PdfSigningRect) {
  const count = doc.pageCount;
  const { page, pageNavigation, zoom } = view.state;
  const stage = useRef<HTMLDivElement>(null);
  const pages = useRef<(HTMLDivElement | null)[]>([]);
  const frame = useRef(0);
  const ignoreScroll = useRef<number | null>(null);
  const reported = useRef<{ page: number; navigation: number } | undefined>(undefined);
  const applied = useRef<{ doc: Document; navigation: number; zoom: number } | undefined>(undefined);
  const [window, setWindow] = useState({ current: page, start: page, end: page });
  const update = useCallback((report = false) => {
    const element = stage.current;
    if (!element) return;
    const next = pdfScrollWindow({
      count, top: element.scrollTop, height: element.clientHeight, total: element.scrollHeight,
      span: (n) => ({ top: pages.current[n]?.offsetTop ?? 0, height: pages.current[n]?.offsetHeight ?? 0 }),
    });
    setWindow((prev) => {
      const current = report ? next.current : prev.current;
      return prev.start === next.start && prev.end === next.end && prev.current === current
        ? prev : { ...next, current };
    });
    const lastPage = reported.current?.navigation === pageNavigation ? reported.current.page : page;
    if (report && next.current !== lastPage) {
      reported.current = { page: next.current, navigation: pageNavigation };
      view.observePage(next.current, pageNavigation);
    }
  }, [count, page, pageNavigation, view.observePage]);

  useLayoutEffect(() => {
    const element = stage.current;
    const number = Math.min(count, page);
    const target = pages.current[number];
    const previous = applied.current;
    if (!element || !target || (previous?.doc === doc && previous.navigation === pageNavigation && previous.zoom === zoom)) return;
    applied.current = { doc, navigation: pageNavigation, zoom };
    cancelAnimationFrame(frame.current);
    if (focus) {
      element.scrollTop = target.offsetTop + (focus.y + focus.height / 2) * target.offsetHeight - element.clientHeight / 2;
      const center = target.offsetLeft + (focus.x + focus.width / 2) * target.offsetWidth;
      if (center < element.scrollLeft + 16 || center > element.scrollLeft + element.clientWidth - 16) {
        element.scrollLeft = center - element.clientWidth / 2;
      }
    } else {
      element.scrollTop = target.offsetTop - 8;
    }
    ignoreScroll.current = element.scrollTop;
    setWindow((prev) => ({ ...prev, current: number }));
    update();
  }, [doc, count, page, pageNavigation, zoom, focus, update]);

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(() => update());
    observer.observe(element);
    return () => { observer.disconnect(); cancelAnimationFrame(frame.current); };
  }, [update]);

  const onScroll = () => {
    const element = stage.current;
    if (!element || ignoreScroll.current === element.scrollTop) return;
    ignoreScroll.current = null;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => update(true));
  };
  return { stage, pages, onScroll, window };
}

function PdfPages({ ui, useFindHook = useFind, doc, view, searchable, overlay, bridge, id, revision, signingTools,
  pageSizes, signingFocus, formFocus, interactiveForms = false, formOverlay }: PdfPagesProps & { ui: DocumentsUi; useFindHook?: typeof useFind }) {
  const { pageEntity, pageTab } = ui;
  const { zoom, findOpen, panelOpen } = view.state;
  const setPage = (next: number) => view.change({ page: next });
  const search = useFindHook({ bridge, id, setPage });
  const findButton = useRef<HTMLButtonElement>(null);
  const match = findOpen ? search.result?.matches[search.result.current] : undefined;
  const searchFocus = match?.page === view.state.page ? match?.items[0]?.bounds : undefined;
  const { stage, pages, onScroll, window } = useContinuousPages(doc, view, formFocus ?? signingFocus ?? searchFocus);
  const page = Math.min(window.current, doc.pageCount);
  const [editingPage, setEditingPage] = useState<number>();
  const onFindKeyDown: KeyboardEventHandler<HTMLDivElement> = (event) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    view.change({ findOpen: false });
    findButton.current?.focus();
  };
  return <div className="difm-pdf-viewer" {...pageEntity({ kind: 'pdf', id, page, revision: revision ?? null, reference: 'PDF:' + id }, true)}
    {...pageTab(view.state.panel)} onKeyDown={searchable && findOpen && !panelOpen ? onFindKeyDown : undefined}>
    <PdfToolbar ui={ui} page={page} pageCount={doc.pageCount} view={view} searchable={searchable} findButton={findButton} signingTools={signingTools} />
    {searchable && findOpen && <PdfSearch ui={ui} search={search} onKeyDown={onFindKeyDown} />}
    <div ref={stage} className="difm-pdf-stage" onScroll={onScroll} style={{ '--pdf-scale': zoom / 100 } as CSSProperties}>
      {Array.from({ length: doc.pageCount }, (_, i) => {
        const number = i + 1;
        const size = pageSizes?.[i];
        const render = number >= window.start && number <= window.end || number === editingPage;
        const highlights = findOpen ? search.result?.matches.find(({ page }) => page === number)?.items : undefined;
        return <div key={number} className="difm-pdf-paper" ref={(element) => { pages.current[number] = element; }}
          style={size && { aspectRatio: size.width + ' / ' + size.height }}
          onFocusCapture={() => setEditingPage(number)} onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setEditingPage((editing) => editing === number ? undefined : editing);
          }}>
          {render && <PdfCanvas ui={ui} doc={doc} page={number} interactiveForms={interactiveForms}>
            {highlights && <FindHighlights items={highlights} />}
            {formOverlay?.(number)}
            {overlay?.(number)}
          </PdfCanvas>}
        </div>;
      })}
    </div>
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
  return <PdfPages key={props.id} ui={ui} {...props} doc={loaded.value} {...navigation} />;
}
