import type { FilesUi } from './ui.js';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useCallback, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode, type RefObject } from 'react';
import { FolderTile, RemixIcon as Glyph } from '@jini-ai/ui';
import '@jini-ai/ui/styles/file-tiles.css';
import { useThumbnail } from '../MediaPreview.js';
import type { LibraryBridge } from '../library-state.js';
import { kindIcon, rowKind, type Row } from './files-model.js';
import type { CardRequest } from './CardActions.js';
import { RowActions, rowDragProps } from './row-parts.js';
import { useReveal, useRovingFocus } from './roving-focus.js';

const tileWidth = 150;
// Every line is this tall, so tiles never need measuring.
const lineHeight = 168;

// Tiles reflow with the width of the list, not of the window: the assistant and side panels narrow it.
function useColumns(scroll: RefObject<HTMLDivElement | null>) {
  const [columns, setColumns] = useState(1);
  useLayoutEffect(() => {
    const element = scroll.current;
    if (!element) return;
    const measure = () => setColumns(Math.max(1, Math.floor(element.clientWidth / tileWidth)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [scroll]);
  return columns;
}

// Only the lines near the view exist, so a big folder asks for no more pictures than it can show.
export function VirtualTiles<T extends { id: string }>({ useVirtualizerHook = useVirtualizer, useColumnsHook = useColumns,
  useRovingFocusHook = useRovingFocus, useRevealHook = useReveal, rows, label, children, reveal }: {
  rows: readonly T[]; label: string; children: (row: T) => ReactNode; reveal?: string;
} & { useVirtualizerHook?: typeof useVirtualizer; useColumnsHook?: typeof useColumns; useRovingFocusHook?: typeof useRovingFocus; useRevealHook?: typeof useReveal }) {
  const scroll = useRef<HTMLDivElement>(null);
  const columns = useColumnsHook(scroll);
  const virtual = useVirtualizerHook({ count: Math.ceil(rows.length / columns), estimateSize: () => lineHeight, getScrollElement: () => scroll.current, overscan: 2 });
  const lines = virtual.getVirtualItems();
  const scrollTo = useCallback((index: number) => virtual.scrollToIndex(Math.floor(index / columns), { align: 'auto' }), [virtual, columns]);
  const onKeyDown = useRovingFocusHook({ scroll, visible: lines, count: rows.length, across: columns, scrollTo });
  useRevealHook(rows, reveal, scrollTo);
  const tile = (row: T, index: number) => <div role="listitem" aria-posinset={index + 1} aria-setsize={rows.length} data-row-index={index} key={row.id}>{children(row)}</div>;
  return <div ref={scroll} className="difm-folders-scroll" aria-label={label} role="region" tabIndex={0} onKeyDown={onKeyDown}>
    <div role="list" style={{ height: virtual.getTotalSize(), position: 'relative' }}>
      {lines.map((line) => <div role="presentation" className="difm-folders-tile-line" key={line.key}
        style={{ height: lineHeight, gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, transform: `translateY(${line.start}px)` }}>
        {rows.slice(line.index * columns, (line.index + 1) * columns).map((row, column) => tile(row, line.index * columns + column))}
      </div>)}
    </div>
  </div>;
}

// The Library's own preview: small, made off the main thread, one at a time, and asked for only when in view.
function Thumbnail({ library, id, version, useThumbnailHook = useThumbnail }: { library: LibraryBridge; id: string; version: string; useThumbnailHook?: typeof useThumbnail }) {
  const { ref, url } = useThumbnailHook({ library, id, version });
  return <div className="difm-folders-tile-picture" ref={ref}>
    {url ? <img src={url} alt="" draggable={false} /> : <Glyph name="image-line" size={40} />}
  </div>;
}

function TileArt({ row, library }: { row: Row; library?: LibraryBridge }) {
  const entry = row.type === 'item' ? row.entry : undefined;
  if (library && entry?.preview === 'image' && entry.libraryId) return <Thumbnail library={library} id={entry.libraryId} version={String(entry.modified)} />;
  return <div className="difm-folders-tile-picture"><Glyph name={kindIcon(rowKind(row))} size={40} /></div>;
}

export function BrowserTile({ ui, library, row, location, reveal, open, manage, request, drop, rename }: {
  library?: LibraryBridge; row: Row; location?: string; reveal?: string; open: (row: Row) => void; manage: (row: Row) => void;
  request?: (request: CardRequest) => void; drop: (event: DragEvent, id: string) => void; rename?: ReactNode;
} & { ui: FilesUi }) {
  const place = { 'data-revealed': row.id.endsWith('/' + reveal) || undefined, ...rowDragProps({ row, rename, drop }) };
  if (row.type === 'folder') return <div className="difm-folders-tile" data-folder {...place}>
    <FolderTile name={row.name} description={location} onOpen={() => open(row)} />
    <RowActions ui={ui} row={row} manage={manage} request={request} />
  </div>;
  return <div className="difm-folders-tile" {...place}>
    {/* The picture opens the file for a pointer; the name below is the keyboard's and screen reader's way in. */}
    <button type="button" className="difm-folders-tile-art" tabIndex={-1} aria-hidden="true" onClick={() => open(row)}><TileArt row={row} library={library} /></button>
    {rename ?? <button type="button" className="difm-folders-tile-name" data-virtual-focus onClick={() => open(row)} title={location ? `${row.name} · ${location}` : row.name}>
      <span>{row.name}</span>
      {location && <small>{location}</small>}
    </button>}
    <RowActions ui={ui} row={row} manage={manage} request={request} />
  </div>;
}
