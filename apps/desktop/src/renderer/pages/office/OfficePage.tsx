import { agentControl } from '../../page-publication.ts';
import type { LibraryBridge } from '../../../contracts/library.ts';
import { FileDropHint, docsDropLabel, sheetsDropLabel, useOfficeDrop } from './office-drop.ts';
import { pageEntity, pageTab } from '../../../features/first-call/renderer/index.ts';
import { useT } from '@jini-ai/ui';
import { QuickNoteDetails } from './QuickNoteDetails.tsx';
import { lazy, Suspense, useEffect, useState } from 'react';
import { officeHref, type OfficeCommand, type OfficeItem, type OfficeKind } from '../../../contracts/office.ts';
import type { ViewsBridge } from '../../../contracts/views.ts';
import { Glyph, IconButton } from '../../shared/IconButton.tsx';
import { EmptyState, PageHeading } from '../../shared/PageLayout.tsx';
import { PageDialog } from '../../views/PageDialog.tsx';
import { describeError } from '../../views/live-data.ts';
import './office.css';

const EmbeddedEditor = lazy(() => import('../../views/EmbeddedEditor.tsx'));

type Mode = 'all' | 'recent' | 'trash';
type Dialog = { type: 'create' } | { type: 'rename' | 'trash'; item: OfficeItem };
type Mutation = Exclude<OfficeCommand, { type: 'list' }>;
type Request = (command: Mutation) => Promise<OfficeItem>;

function useOfficeList(bridge: ViewsBridge, kind: OfficeKind, mode: Mode, search: string, revision: number, library?: LibraryBridge) {
  const [items, setItems] = useState<OfficeItem[]>();
  const [error, report] = useState('');
  useEffect(() => {
    let generation = 0;
    let live = true;
    const read = () => {
      const current = ++generation;
      void bridge.request({ type: 'office', command: { type: 'list', kind, search, trash: mode === 'trash' } })
        .then((next) => {
          if (!live || current !== generation) return;
          setItems(mode === 'recent' ? next.filter(({ opened }) => opened > 0).sort((a, b) => b.opened - a.opened) : next);
          report('');
        }, (problem: unknown) => { if (live && current === generation) report(describeError(problem, 'Could not load Office.')); });
    };
    read();
    const stop = bridge.onChanged({ listener: read });
    const stopLibrary = library?.onChanged({ listener: read });
    return () => { live = false; stop(); stopLibrary?.(); };
  }, [bridge, kind, mode, search, revision, library]);
  return { items, error };
}

function OfficeDialog({ dialog, kind, close, request }: { dialog: Dialog; kind: OfficeKind; close: () => void; request: Request }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, report] = useState('');
  const creation = dialog.type === 'create';
  const title = creation ? (kind === 'Document' ? 'New document' : 'New workbook') : dialog.type === 'rename' ? 'Rename' : 'Move to Trash';
  const submit = async (fields: FormData) => {
    const name = String(fields.get('title') ?? '').trim();
    setBusy(true);
    report('');
    try {
      const result = await request(dialogCommand(dialog, kind, name, fields.has('quickNote')));
      close();
      if (creation) location.hash = officeHref(result);
    } catch (problem) { report(describeError(problem, 'Could not save the Office item.')); }
    finally { setBusy(false); }
  };
  return <PageDialog title={title} close={close}>
    <form className="difm-office-form" onSubmit={(event) => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
      {dialog.type === 'trash' ? <p>{t('Move “')}{dialog.item.title}{t('” to Office Trash?')}</p> :
        <label>{t('Name')} <input {...agentControl('office-name', t('Name'))} name="title" maxLength={120} required autoFocus defaultValue={creation ? '' : dialog.item.title} /></label>}
      {creation && kind === 'Document' && <label><input type="checkbox" name="quickNote" /> {t('Quick note')}</label>}
      {error && <p role="alert">{error}</p>}
      <footer><IconButton className="difm-button" label={t('Cancel')} {...agentControl('office-dialog-cancel', t('Cancel'))} icon="close-line" onClick={close} />
        <button className="difm-button is-primary" type="submit" disabled={busy}>{creation ? t('Create') : title}</button></footer>
    </form>
  </PageDialog>;
}

function dialogCommand(dialog: Dialog, kind: OfficeKind, title: string, quickNote: boolean): Mutation {
  if (dialog.type === 'create') return { type: 'create', kind, title, quickNote };
  const { id, revision } = dialog.item;
  return dialog.type === 'rename' ? { type: 'rename', id, revision, title } : { type: 'trash', id, revision, trashed: true };
}

function officeRowContext(item: OfficeItem) {
  return pageEntity({
    kind: item.quickNote ? 'note' : item.kind === 'Document' ? 'doc' : 'sheet',
    id: item.id, title: item.title, revision: item.quickNote ? item.noteRevision ?? null : item.revision,
  });
}

function OfficeRow({ item, choose, request, single }: { single: boolean; item: OfficeItem; choose: (dialog: Dialog) => void; request: (command: Mutation) => void }) {
  const t = useT();
  const { id, title, revision, kind, trashed } = item;
  const glyph = kind === 'Document' ? 'file-text-line' : 'table-line';
  return <li className="difm-office-row" {...officeRowContext(item)}>
    <Glyph name={glyph} size={20} />
    <div className="difm-office-row-name">
      {trashed ? <strong>{title}</strong> : <a href={officeHref(item)}>{title}</a>}
      <small>{item.quickNote ? t('Quick note') : kind === 'Document' ? t('Document') : t('Workbook')}</small>
    </div>
    {(item.updated > 0 || item.opened > 0) && <time dateTime={new Date(Math.max(item.updated, item.opened)).toISOString()}>
      {new Date(Math.max(item.updated, item.opened)).toLocaleDateString()}</time>}
    <div className="difm-office-row-tools">
      {trashed ? <IconButton label={t('Restore {title}', { title })} icon="arrow-go-back-line" onClick={() => void request({ type: 'trash', id, revision, trashed: false })} /> : <>
        <IconButton label={t('Rename {title}', { title })} {...(single ? agentControl('office-rename-result', t('Rename {title}', { title })) : {})} icon="edit-line" onClick={() => choose({ type: 'rename', item })} />
        <IconButton label={t('Duplicate {title}', { title })} icon="file-copy-line" onClick={() => void request({ type: 'duplicate', id, revision })} />
        <IconButton label={t('Trash {title}', { title })} icon="delete-bin-line" onClick={() => choose({ type: 'trash', item })} />
      </>}
    </div>
  </li>;
}

function useOpenOffice(bridge: ViewsBridge, id: string, libraryId?: string) {
  const [result, setResult] = useState<{ id: string; item?: OfficeItem; error?: string }>();
  useEffect(() => {
    let live = true;
    void bridge.request({ type: 'office', command: libraryId ? { type: 'library', id: libraryId } : { type: 'open', id } }).then(
      (item) => { if (live) setResult({ id, item }); },
      (error: unknown) => { if (live) setResult({ id, error: describeError(error, 'Could not open this item.') }); },
    );
    return () => { live = false; };
  }, [bridge, id, libraryId]);
  return result?.id === id ? result : undefined;
}

export default function OfficePage(props: { kind: OfficeKind; bridge: ViewsBridge; library?: LibraryBridge }) {
  return <div className="difm-office"><OfficeList {...props} key={props.kind} /></div>;
}

export function OfficeFileEditor({ bridge, id, libraryId, onOpen }: {
  bridge: ViewsBridge; id: string; libraryId?: string; onOpen: (id: string) => void;
}) {
  const t = useT();
  const active = useOpenOffice(bridge, id, libraryId);
  const officeId = active?.item?.id;
  useEffect(() => { if (officeId) onOpen(officeId); }, [officeId, onOpen]);
  if (active?.error) return <p role="alert">{t(active.error)}</p>;
  if (!active?.item) return <p role="status">{t('Opening Office file…')}</p>;
  return <Suspense fallback={<p role="status">{t('Opening editor…')}</p>}><EmbeddedEditor key={active.item.id} id={active.item.id} bridge={bridge}
    title={active.item.title} readOnly={false} fullScreen extra={active.item.quickNote && <QuickNoteDetails id={active.item.id} />} /></Suspense>;
}

function OfficeList({ kind, bridge, library }: { kind: OfficeKind; bridge: ViewsBridge; library?: LibraryBridge }) {
  const t = useT();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<Mode>('all');
  const [dialog, choose] = useState<Dialog>();
  const [problem, report] = useState('');
  const [revision, refresh] = useState(0);
  const { items, error } = useOfficeList(bridge, kind, mode, search, revision, library);
  const drop = useOfficeDrop({ library, kind, changed: () => { setMode('all'); setSearch(''); refresh((old) => old + 1); } });
  const request: Request = async (command) => {
    report('');
    const updated = await bridge.request({ type: 'office', command });
    return updated;
  };
  return <section className="difm-office-list" {...pageTab(mode)} {...drop.handlers}>
    <PageHeading title={kind === 'Document' ? t('Docs') : t('Sheets')} actions={<IconButton className="difm-button is-primary"
      label={kind === 'Document' ? t('New document') : t('New workbook')} icon="add-line" onClick={() => choose({ type: 'create' })} />} />
    {library && <OfficeDropStatus drop={drop} kind={kind} />}
    <div className="difm-office-filters">
      <div role="group" aria-label={t('Office list')}>{(['all', 'recent', 'trash'] as const).map((tab) => <button type="button"
        className="difm-button" key={tab} aria-pressed={mode === tab} onClick={() => setMode(tab)}>{tab === 'all' ? t('All files') : tab === 'recent' ? t('Recent') : t('Trash')}</button>)}</div>
      <input type="search" {...agentControl('office-search', t('Search Office'))} aria-label={t('Search Office')} placeholder={t('Search by name')} maxLength={240} value={search}
        onChange={(event) => setSearch(event.target.value)} />
    </div>
    {(problem || error) && <p role="alert">{problem || error}</p>}
    <OfficeResults items={items} choose={choose} request={(command) => {
      void request(command).catch((err: unknown) => report(describeError(err, 'Could not update Office.')));
    }} mode={mode} />
    {dialog && <OfficeDialog dialog={dialog} kind={kind} request={request} close={() => choose(undefined)} />}
  </section>;
}

function OfficeDropStatus({ drop, kind }: { drop: ReturnType<typeof useOfficeDrop>; kind: OfficeKind }) {
  const t = useT();
  return <>
    <FileDropHint label={t(kind === 'Document' ? docsDropLabel : sheetsDropLabel)} over={drop.over} busy={drop.busy} />
    {drop.error && <p role="alert">{drop.error}</p>}
    {drop.status && <p role="status">{drop.status}</p>}
  </>;
}

function OfficeResults({ items, choose, request, mode }: { items?: OfficeItem[]; choose: (value: Dialog) => void; request: (command: Mutation) => void; mode: Mode }) {
  const t = useT();
  if (!items) return <p role="status">{t('Loading Office files…')}</p>;
  if (!items.length) return <EmptyState title={mode === 'trash' ? t('Trash is empty') : t('No files found')}
    hint={mode === 'all' ? t('Create a file or change your search.') : ''} />;
  return <ul className="difm-office-rows">{items.map((item) => <OfficeRow key={item.id} single={items.length === 1} item={item} choose={choose} request={request} />)}</ul>;
}
