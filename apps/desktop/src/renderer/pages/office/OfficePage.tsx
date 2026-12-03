import { pageEntity, pageTab } from '../../../features/first-call/renderer/index.ts';
import { useT } from '@jini-ai/ui';
import { QuickNoteDetails } from './QuickNoteDetails.tsx';
import { lazy, Suspense, useEffect, useState } from 'react';
import { officeHref, officePanel, type OfficeCommand, type OfficeItem, type OfficeKind } from '../../../contracts/office.ts';
import type { ViewsBridge } from '../../../contracts/views.ts';
import { Glyph, IconButton } from '../../components/IconButton.tsx';
import { usePageHash } from '../notes/shared.ts';
import { EmptyState, PageHeading } from '../PageLayout.tsx';
import { PageDialog } from '../../views/PageDialog.tsx';
import { describeError } from '../../views/live-data.ts';
import { currentOfficeId } from './routes.ts';
import './office.css';

const EmbeddedEditor = lazy(() => import('../../views/EmbeddedEditor.tsx'));

type Mode = 'all' | 'recent' | 'trash';
type Dialog = { type: 'create' } | { type: 'rename' | 'trash'; item: OfficeItem };
type Mutation = Exclude<OfficeCommand, { type: 'list' }>;
type Request = (command: Mutation) => Promise<OfficeItem>;

function useOfficeList(bridge: ViewsBridge, kind: OfficeKind, mode: Mode, search: string) {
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
    return () => { live = false; stop(); };
  }, [bridge, kind, mode, search]);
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
        <label>{t('Name')} <input name="title" maxLength={120} required autoFocus defaultValue={creation ? '' : dialog.item.title} /></label>}
      {creation && kind === 'Document' && <label><input type="checkbox" name="quickNote" /> {t('Quick note')}</label>}
      {error && <p role="alert">{error}</p>}
      <footer><button type="button" className="difm-button" onClick={close}>{t('Cancel')}</button>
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

function OfficeRow({ item, choose, request }: { item: OfficeItem; choose: (dialog: Dialog) => void; request: (command: Mutation) => void }) {
  const t = useT();
  const { id, title, revision, kind, trashed } = item;
  const glyph = kind === 'Document' ? 'file-text-line' : 'table-line';
  return <li className="difm-office-row" {...officeRowContext(item)}>
    <Glyph name={glyph} size={21} />
    <div className="difm-office-row-name">
      {trashed ? <strong>{title}</strong> : <a href={officeHref(item)}>{title}</a>}
      <small>{item.quickNote ? t('Quick note') : kind === 'Document' ? t('Document') : t('Workbook')}</small>
    </div>
    {(item.updated > 0 || item.opened > 0) && <time dateTime={new Date(Math.max(item.updated, item.opened)).toISOString()}>
      {new Date(Math.max(item.updated, item.opened)).toLocaleDateString()}</time>}
    <div className="difm-office-row-tools">
      {trashed ? <IconButton label={t('Restore {title}', { title })} icon="arrow-go-back-line" onClick={() => void request({ type: 'trash', id, revision, trashed: false })} /> : <>
        <IconButton label={t('Rename {title}', { title })} icon="edit-line" onClick={() => choose({ type: 'rename', item })} />
        <IconButton label={t('Duplicate {title}', { title })} icon="file-copy-line" onClick={() => void request({ type: 'duplicate', id, revision })} />
        <IconButton label={t('Trash {title}', { title })} icon="delete-bin-line" onClick={() => choose({ type: 'trash', item })} />
      </>}
    </div>
  </li>;
}

function readTabs(): OfficeItem[] {
  try { return JSON.parse(sessionStorage.getItem('difm.office.tabs') ?? '[]') as OfficeItem[]; }
  catch { return []; }
}

function useOfficeTabs(item?: OfficeItem) {
  const [tabs, setTabs] = useState(readTabs);
  useEffect(() => {
    if (!item) return;
    setTabs((open) => open.some(({ id }) => id === item.id) ? open.map((tab) => tab.id === item.id ? item : tab) : [...open.slice(-11), item]);
  }, [item]);
  useEffect(() => { sessionStorage.setItem('difm.office.tabs', JSON.stringify(tabs)); }, [tabs]);
  return {
    tabs,
    close: (closed: OfficeItem) => setTabs((open) => open.filter(({ id }) => id !== closed.id)),
    revise: (updated: OfficeItem) => setTabs((open) => open.flatMap((tab) =>
      tab.id !== updated.id ? [tab] : updated.trashed ? [] : [updated])),
  };
}

function OfficeTabs({ item, kind, tabs, close }: Pick<ReturnType<typeof useOfficeTabs>, 'tabs' | 'close'> & { item?: OfficeItem; kind: OfficeKind }) {
  const t = useT();
  return <nav className="difm-office-tabs" aria-label={t('Open Office files')}>
    <a className="difm-office-home" href={`#/${officePanel(kind)}`}><Glyph name="folder-3-line" size={17} /> {kind === 'Document' ? t('Docs') : t('Sheets')}</a>
    {tabs.map((tab) => <div key={tab.id} className="difm-office-tab" data-selected={item?.id === tab.id}>
      <a href={officeHref(tab)} aria-current={item?.id === tab.id ? 'page' : undefined}>{tab.title}</a>
      <IconButton label={t('Close {title}', { title: tab.title })} icon="close-line" onClick={() => {
        close(tab);
        if (item?.id === tab.id) location.hash = `#/${officePanel(kind)}`;
      }} />
    </div>)}
  </nav>;
}

function useOpenOffice(bridge: ViewsBridge, id: string | undefined) {
  const [result, setResult] = useState<{ id: string; item?: OfficeItem; error?: string }>();
  useEffect(() => {
    if (!id) return;
    let live = true;
    void bridge.request({ type: 'office', command: { type: 'open', id } }).then(
      (item) => { if (live) setResult({ id, item }); },
      (error: unknown) => { if (live) setResult({ id, error: describeError(error, 'Could not open this item.') }); },
    );
    return () => { live = false; };
  }, [bridge, id]);
  return result?.id === id ? result : undefined;
}

export default function OfficePage({ kind, bridge }: { kind: OfficeKind; bridge: ViewsBridge }) {
  const id = currentOfficeId(usePageHash());
  const active = useOpenOffice(bridge, id);
  const tabs = useOfficeTabs(active?.item);
  return <div className="difm-office">
    {(id || tabs.tabs.length > 0) && <OfficeTabs {...tabs} item={active?.item} kind={kind} />}
    {id ? <OfficeEditor bridge={bridge} active={active} kind={kind} /> : <OfficeList bridge={bridge} kind={kind} revise={tabs.revise} />}
  </div>;
}

function OfficeEditor({ bridge, active, kind }: { bridge: ViewsBridge; active: ReturnType<typeof useOpenOffice>; kind: OfficeKind }) {
  const t = useT();
  if (active?.error) return <p role="alert">{active.error}</p>;
  if (!active?.item) return <p role="status">{t('Opening Office file…')}</p>;
  if (active.item.kind !== kind) return <a href={officeHref(active.item)}>{t('Open')} {active.item.title}</a>;
  return <Suspense fallback={<p role="status">{t('Opening editor…')}</p>}><EmbeddedEditor key={active.item.id} id={active.item.id} bridge={bridge}
    title={active.item.title} readOnly={false} fullScreen extra={active.item.quickNote && <QuickNoteDetails id={active.item.id} />} /></Suspense>;
}

function OfficeList({ kind, bridge, revise }: { kind: OfficeKind; bridge: ViewsBridge; revise: (item: OfficeItem) => void }) {
  const t = useT();
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<Mode>('all');
  const [dialog, choose] = useState<Dialog>();
  const [problem, report] = useState('');
  const { items, error } = useOfficeList(bridge, kind, mode, search);
  const request: Request = async (command) => {
    report('');
    const updated = await bridge.request({ type: 'office', command });
    if (command.type === 'rename' || command.type === 'trash') revise(updated);
    return updated;
  };
  return <section className="difm-office-list" {...pageTab(mode)}>
    <PageHeading title={kind === 'Document' ? t('Docs') : t('Sheets')} actions={<button type="button" className="difm-button is-primary" onClick={() => choose({ type: 'create' })}>
      <Glyph name="add-line" size={17} /> {kind === 'Document' ? t('New document') : t('New workbook')}
    </button>} />
    <div className="difm-office-filters">
      <div role="group" aria-label={t('Office list')}>{(['all', 'recent', 'trash'] as const).map((tab) => <button type="button"
        className="difm-button" key={tab} aria-pressed={mode === tab} onClick={() => setMode(tab)}>{tab === 'all' ? t('All files') : tab === 'recent' ? t('Recent') : t('Trash')}</button>)}</div>
      <input type="search" aria-label={t('Search Office')} placeholder={t('Search by name')} maxLength={240} value={search}
        onChange={(event) => setSearch(event.target.value)} />
    </div>
    {(problem || error) && <p role="alert">{problem || error}</p>}
    <OfficeResults items={items} choose={choose} request={(command) => {
      void request(command).catch((err: unknown) => report(describeError(err, 'Could not update Office.')));
    }} mode={mode} />
    {dialog && <OfficeDialog dialog={dialog} kind={kind} request={request} close={() => choose(undefined)} />}
  </section>;
}

function OfficeResults({ items, choose, request, mode }: { items?: OfficeItem[]; choose: (value: Dialog) => void; request: (command: Mutation) => void; mode: Mode }) {
  const t = useT();
  if (!items) return <p role="status">{t('Loading Office files…')}</p>;
  if (!items.length) return <EmptyState title={mode === 'trash' ? t('Trash is empty') : t('No files found')}
    hint={mode === 'all' ? t('Create a file or change your search.') : ''} />;
  return <ul className="difm-office-rows">{items.map((item) => <OfficeRow key={item.id} item={item} choose={choose} request={request} />)}</ul>;
}
