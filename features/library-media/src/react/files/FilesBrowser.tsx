import type { FilesUi } from './ui.js';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useCallback, useRef, type DragEvent, type ReactNode } from 'react';
import { RemixIcon as Glyph } from '@jini-ai/ui';
import type { FilesView } from '@difm/contracts/files';
import type { LibraryBridge } from '../library-state.js';
import { BrowserTile, VirtualTiles } from './FilesGrid.js';
import { RowActions, rowDragProps } from './row-parts.js';
import { useReveal, useRovingFocus } from './roving-focus.js';
import { kindIcon, rowKind, type Row } from './files-model.js';
import type { CardRequest } from './CardActions.js';

export function VirtualRows<T extends { id: string }>({ useVirtualizerHook = useVirtualizer, useRovingFocusHook = useRovingFocus, useRevealHook = useReveal, rows, label, children, reveal, rowHeight = 40 }: {
  rows: readonly T[]; label: string; children: (row: T) => ReactNode; reveal?: string; rowHeight?: number;
} & { useVirtualizerHook?: typeof useVirtualizer; useRovingFocusHook?: typeof useRovingFocus; useRevealHook?: typeof useReveal }) {
  const scroll = useRef<HTMLDivElement>(null);
  const getItemKey = (index: number) => rows[index]!.id;
  const virtual = useVirtualizerHook({ count: rows.length, estimateSize: () => rowHeight, getScrollElement: () => scroll.current, getItemKey, overscan: 6 });
  const visible = virtual.getVirtualItems();
  const scrollTo = useCallback((index: number) => virtual.scrollToIndex(index, { align: 'auto' }), [virtual]);
  const onKeyDown = useRovingFocusHook({ scroll, visible, count: rows.length, across: 1, scrollTo });
  useRevealHook(rows, reveal, scrollTo);
  return <div ref={scroll} className="difm-folders-scroll" aria-label={label} role="region" tabIndex={0} onKeyDown={onKeyDown}>
    <div role="list" style={{ height: virtual.getTotalSize(), position: 'relative' }}>
      {visible.map((item) => <div role="listitem" aria-posinset={item.index + 1} aria-setsize={rows.length}
        className="difm-folders-virtual-row" data-row-index={item.index} data-index={item.index} key={item.key} ref={virtual.measureElement}
        style={{ minHeight: rowHeight, transform: `translateY(${item.start}px)` }}>{children(rows[item.index]!)}</div>)}
    </div>
  </div>;
}

export function FilesBrowser({ ui, rows, label, preferences, folderOnly, sort, open, manage, request, drop, where, reveal, renameFor, layout, library }: {
  rows: readonly Row[]; label: string; preferences: FilesView; folderOnly: boolean; sort: (value: FilesView['sort']) => void;
  open: (row: Row) => void; manage: (row: Row) => void; request?: (request: CardRequest) => void; drop: (event: DragEvent, id: string) => void;
  where?: (row: Row) => string; reveal?: string; renameFor?: (row: Row) => ReactNode; layout?: 'list' | 'grid'; library?: LibraryBridge;
} & { ui: FilesUi }) {
  const { useFormats } = ui;
  const { t, locale } = useFormats();
  const date = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', year: 'numeric' });
  const heading = (name: string, column: FilesView['sort']) => {
    const active = preferences.sort === column;
    return <button type="button" aria-pressed={active} title={active ? t(preferences.direction === 'asc' ? 'Ascending' : 'Descending') : undefined}
      onClick={() => sort(column)}>{t(name)}{active && <Glyph name={preferences.direction === 'asc' ? 'arrow-up-s-line' : 'arrow-down-s-line'} size={14} />}</button>;
  };
  const grid = layout === 'grid';
  const shared = (row: Row) => ({ ui, row, location: where?.(row), reveal, open, manage, request, drop, rename: renameFor?.(row) });
  return <>
    <div className={grid ? 'difm-folders-columns difm-folders-sorts' : 'difm-folders-columns'}>
      {heading('Name', 'name')}
      {folderOnly ? heading('Items', 'count') : heading('Kind', 'kind')}
      {heading('Labels', 'labels')}
      {heading('Updated', 'modified')}
      {!grid && <span />}
    </div>
    {grid ? <VirtualTiles key="grid" rows={rows} label={label} reveal={reveal}>{(row) => <BrowserTile {...shared(row)} library={library} />}</VirtualTiles>
      : <VirtualRows key="list" rows={rows} label={label} reveal={reveal} rowHeight={34}>{(row) => <BrowserRow {...shared(row)} date={date} folderOnly={folderOnly} />}</VirtualRows>}
  </>;
}

function kindText(folder: Extract<Row, { type: 'folder' }>['folder'] | undefined, kind: string, folderOnly: boolean,
  t: (key: string) => string, number: (value: number) => string) {
  if (!folder) return t(kind);
  const count = number(folder.count ?? 0);
  return folderOnly ? count : `${t('Folder')} · ${count}`;
}

function RowName({ row, location, open, kind }: { row: Row; location?: string; open: (row: Row) => void; kind: string }) {
  return <button type="button" className="difm-folders-name" data-virtual-focus onClick={() => open(row)} title={location ? `${row.name} · ${location}` : row.name}>
    <Glyph name={kindIcon(kind)} size={16} /><span>{row.name}</span>
    {location && <small>{location}</small>}
  </button>;
}

function BrowserRow({ ui, row, location, reveal, open, manage, request, drop, date, folderOnly, rename }: {
  row: Row; location?: string; reveal?: string; open: (row: Row) => void; manage: (row: Row) => void; request?: (request: CardRequest) => void;
  drop: (event: DragEvent, id: string) => void; date: Intl.DateTimeFormat; folderOnly: boolean; rename?: ReactNode;
} & { ui: FilesUi }) {
  const { useFormats } = ui;
  const { t, number } = useFormats();
  const folder = row.type === 'folder' ? row.folder : undefined;
  const kind = rowKind(row);
  return <div className="difm-folders-row" data-revealed={row.id.endsWith('/' + reveal) || undefined} {...rowDragProps({ row, rename, drop })}>
    {rename ?? <RowName row={row} location={location} open={open} kind={kind} />}
    <span className="difm-folders-kind">{kindText(folder, kind, folderOnly, t, number)}</span>
    <RowLabels ui={ui} tags={row.tags} />
    <span className="difm-folders-date">{row.modified ? date.format(row.modified) : '—'}</span>
    <RowActions ui={ui} row={row} manage={manage} request={request} />
  </div>;
}

function RowLabels({ ui, tags = [] }: { tags?: string[] } & { ui: FilesUi }) {
  const { useFormats } = ui;
  const { number } = useFormats();
  return <span className="difm-folders-labels" title={tags.join(', ')}>
    {tags.slice(0, 2).map((tag) => <span className="difm-folders-label" key={tag}>{tag}</span>)}
    {tags.length > 2 && <small>+{number(tags.length - 2)}</small>}
    {!tags.length && <span aria-hidden="true">—</span>}
  </span>;
}
