import { useT } from '@jini-ai/ui';
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import { Glyph } from '../../../renderer/components/ShellChrome.tsx';
import { useFormats } from '../../../renderer/i18n/index.ts';
import { formatSize } from '../../../renderer/pages/library/library-state.ts';
import { useThumbnail } from '../../../renderer/pages/library/MediaPreview.tsx';
import type { LibraryBridge } from '../../../contracts/library.ts';
import { useRowDrag } from './files-dnd.tsx';
import { kindIcon, type Row, type Sort, type SortKey } from './files-model.ts';
import type { ListView, Selection } from './files-state.ts';

export type BrowserProps = {
  rows: readonly Row[]; view: ListView; label: string; selection: Selection; renaming?: string; library: LibraryBridge;
  where?: (row: Row) => string | undefined; sort: Sort; setSort: (key: SortKey) => void;
  open: (id: string) => void; menu: (event: MouseEvent, id?: string) => void; commitRename: (id: string, name?: string) => void;
};

/** Selects the base name so typing replaces it and keeps the extension, as in Finder. */
function RenameField({ name, commit }: { name: string; commit: (name?: string) => void }) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    const input = ref.current;
    const dot = name.lastIndexOf('.');
    input?.focus();
    input?.setSelectionRange(0, dot > 0 ? dot : name.length);
  }, [name]);
  const finish = (value?: string) => { if (!done.current) { done.current = true; commit(value); } };
  return <input ref={ref} className="difm-files-rename" defaultValue={name} aria-label={t('New name')} maxLength={200}
    onClick={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}
    onBlur={(event) => finish(event.currentTarget.value)}
    onKeyDown={(event) => {
      if (event.key === 'Enter') { event.preventDefault(); finish(event.currentTarget.value); }
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); finish(); }
    }} />;
}

function Name({ row, props }: { row: Row; props: BrowserProps }) {
  return props.renaming === row.id ? <RenameField name={row.name} commit={(name) => props.commitRename(row.id, name)} />
    : <span className="difm-files-name" title={row.name}>{row.name}</span>;
}

function FolderGlyph({ row, size }: { row: Row; size: number }) {
  return <span className="difm-files-glyph" data-color={row.type === 'folder' ? row.folder.color : undefined} data-kind={row.kind}>
    <Glyph name={kindIcon(row.kind)} size={size} />
  </span>;
}

function MediaThumb({ id, library, icon }: { id: string; library: LibraryBridge; icon: ReactNode }) {
  const { ref, url } = useThumbnail({ library, id, sha256: id });
  return <div ref={ref} className="difm-files-thumb">{url ? <img src={url} alt="" draggable={false} /> : icon}</div>;
}

function Thumb({ row, library }: { row: Row; library: LibraryBridge }) {
  const icon = <FolderGlyph row={row} size={48} />;
  if (row.type === 'folder') return <div className="difm-files-thumb">{icon}</div>;
  const { entry } = row;
  if (entry.cover) return <div className="difm-files-thumb"><img src={entry.cover} alt="" draggable={false} /></div>;
  if (entry.libraryId && (entry.preview === 'image' || entry.preview === 'video')) return <MediaThumb id={entry.libraryId} library={library} icon={icon} />;
  return <div className="difm-files-thumb">{icon}</div>;
}

/** Click, Cmd/Ctrl-click and Shift-click select; double-click opens; right-click opens the menu. */
function useRowHandlers(row: Row, props: BrowserProps) {
  const drag = useRowDrag(row.id);
  const { selection } = props;
  const selected = selection.selected.has(row.id);
  const focusable = selection.focus ? selection.focus === row.id : props.rows[0]?.id === row.id;
  return {
    ref: drag.ref, ...(props.renaming === row.id ? {} : drag.listeners),
    'data-row-id': row.id, 'data-dragging': drag.dragging || undefined, 'data-over': drag.over || undefined,
    'data-drop-folder': row.type === 'folder' ? row.folder.id : undefined,
    'aria-selected': selected, tabIndex: focusable ? 0 : -1,
    onClick: (event: MouseEvent) => { event.stopPropagation(); selection.click(row.id, { toggle: event.metaKey || event.ctrlKey, range: event.shiftKey }); },
    onDoubleClick: (event: MouseEvent) => { event.stopPropagation(); props.open(row.id); },
    onContextMenu: (event: MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
      if (!selected) selection.set([row.id]);
      props.menu(event, row.id);
    },
  };
}

function ListRow({ row, props }: { row: Row; props: BrowserProps }) {
  const { t, locale } = useFormats();
  const handlers = useRowHandlers(row, props);
  const size = row.type === 'item' && row.size !== undefined ? formatSize({ size: row.size }, locale) : '—';
  const modified = row.modified ? new Date(row.modified).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) : '—';
  return <tr className="difm-files-row" {...handlers}>
    <td><div className="difm-files-cell-name"><FolderGlyph row={row} size={18} /><Name row={row} props={props} /></div></td>
    {props.where && <td className="difm-files-muted">{props.where(row) || t('Files')}</td>}
    <td className="difm-files-muted">{t(row.kind)}</td>
    <td className="difm-files-muted difm-files-number">{row.type === 'folder' ? (row.count === 1 ? t('1 item') : t('{count} items', { count: row.count })) : size}</td>
    <td className="difm-files-muted">{modified}</td>
  </tr>;
}

function SortHeader({ id, label, props }: { id: SortKey; label: string; props: BrowserProps }) {
  const active = props.sort.key === id;
  const direction = props.sort.direction === 1 ? 'ascending' : 'descending';
  return <th scope="col" aria-sort={active ? direction : 'none'}>
    <button type="button" className="difm-files-sort" onClick={() => props.setSort(id)}>
      <span>{label}</span>{active && <Glyph name={props.sort.direction === 1 ? 'arrow-up-s-line' : 'arrow-down-s-line'} size={14} />}
    </button>
  </th>;
}

function ListBody({ props }: { props: BrowserProps }) {
  const t = useT();
  return <table className="difm-files-table" role="grid" aria-multiselectable="true" aria-label={props.label}>
    <thead><tr>
      <SortHeader id="name" label={t('Name')} props={props} />
      {props.where && <th scope="col">{t('Where')}</th>}
      <SortHeader id="kind" label={t('Kind')} props={props} />
      <SortHeader id="size" label={t('Size')} props={props} />
      <SortHeader id="modified" label={t('Date modified')} props={props} />
    </tr></thead>
    <tbody>{props.rows.map((row) => <ListRow key={row.id} row={row} props={props} />)}</tbody>
  </table>;
}

function GridTile({ row, props }: { row: Row; props: BrowserProps }) {
  const handlers = useRowHandlers(row, props);
  const where = props.where?.(row);
  return <li role="option" className="difm-files-tile" {...handlers}>
    <Thumb row={row} library={props.library} />
    <Name row={row} props={props} />
    {where && <small className="difm-files-muted">{where}</small>}
  </li>;
}

/** List or icon view of the rows; empty space clears the selection and opens the background menu. */
export function FilesBrowser(props: BrowserProps) {
  return <div className="difm-files-scroll" data-view={props.view} onClick={() => props.selection.clear()}
    onContextMenu={(event) => { event.preventDefault(); props.selection.clear(); props.menu(event); }}>
    {props.view === 'list' ? <ListBody props={props} />
      : <ul className="difm-files-grid" role="listbox" aria-multiselectable="true" aria-orientation="horizontal" aria-label={props.label}>
        {props.rows.map((row) => <GridTile key={row.id} row={row} props={props} />)}
      </ul>}
  </div>;
}
