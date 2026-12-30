import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { officeHref, sectionsFor, officeTitleLimit, type OfficeCatalogPort, type OfficeCommand, type OfficeItem, type OfficeKind, type OfficeDocumentsSlot, type NotesOperations } from '@difm/contracts';
import { docsDropLabel, documentFiles, sheetsDropLabel, workbookFiles } from '../core/office-import.js';
import { QuickNotePanelButton } from './QuickNotePanel.js';
import type { OfficeDrop, OfficeMode, OfficeUi } from './ports.js';
import './office.css';

type Dialog = { type: 'create' } | { type: 'rename' | 'trash'; item: OfficeItem };
type Mutation = Exclude<OfficeCommand, { type: 'list' }>;
type Request = (command: Mutation) => Promise<OfficeItem>;

function OfficeDialog({ dialog, kind, close, request, ui }: { dialog: Dialog; kind: OfficeKind; close: () => void; request: Request; ui: OfficeUi }) {
  const { useT, PageDialog, agentControl, IconButton, describeError, navigate } = ui;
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
      if (creation) navigate(officeHref(result));
    } catch (problem) { report(describeError(problem, 'Could not save the Office item.')); }
    finally { setBusy(false); }
  };
  return <PageDialog title={t(title)} close={close}>
    <form className="difm-office-form" onSubmit={(event) => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
      {dialog.type === 'trash' ? <p>{t('Move “')}{dialog.item.title}{t('” to Office Trash?')}</p> :
        <label>{t('Name')} <input {...agentControl('office-name', t('Name'))} name="title" maxLength={officeTitleLimit} required autoFocus defaultValue={creation ? '' : dialog.item.title} /></label>}
      {creation && kind === 'Document' && <label><input type="checkbox" name="quickNote" /> {t('Quick note')}</label>}
      {error && <p role="alert">{t(error)}</p>}
      <footer><IconButton className="difm-button" label={t('Cancel')} {...agentControl('office-dialog-cancel', t('Cancel'))} icon="close-line" onClick={close} />
        <button className="difm-button is-primary" type="submit" disabled={busy}>{t(creation ? 'Create' : title)}</button></footer>
    </form>
  </PageDialog>;
}

function dialogCommand(dialog: Dialog, kind: OfficeKind, title: string, quickNote: boolean): Mutation {
  if (dialog.type === 'create') return { type: 'create', kind, title, quickNote };
  const { id, revision } = dialog.item;
  return dialog.type === 'rename' ? { type: 'rename', id, revision, title } : { type: 'trash', id, revision, trashed: true };
}

function officeRowContext(item: OfficeItem, pageEntity: OfficeUi['pageEntity']) {
  return pageEntity({
    kind: item.quickNote ? 'note' : item.kind === 'Document' ? 'doc' : 'sheet',
    id: item.id, title: item.title, revision: item.quickNote ? item.noteRevision ?? null : item.revision,
  });
}

function OfficeRow({ item, choose, request, single, ui }: { single: boolean; item: OfficeItem; choose: (dialog: Dialog) => void; request: (command: Mutation) => void; ui: OfficeUi }) {
  const { useI18n, IconButton, Glyph, pageEntity, agentControl } = ui;
  const { t, locale } = useI18n();
  const { id, title, revision, kind, trashed } = item;
  const glyph = kind === 'Document' ? 'file-text-line' : 'table-line';
  return <li className="difm-office-row" {...officeRowContext(item, pageEntity)}>
    <Glyph name={glyph} size={20} />
    <div className="difm-office-row-name">
      {trashed ? <strong>{title}</strong> : <a href={officeHref(item)}>{title}</a>}
      <small>{item.quickNote ? t('Quick note') : kind === 'Document' ? t('Document') : t('Workbook')}</small>
    </div>
    {(item.updated > 0 || item.opened > 0) && <time dateTime={new Date(Math.max(item.updated, item.opened)).toISOString()}>
      {new Date(Math.max(item.updated, item.opened)).toLocaleDateString(locale)}</time>}
    <div className="difm-office-row-tools">
      {trashed ? <IconButton label={t('Restore {title}', { title })} icon="arrow-go-back-line" onClick={() => void request({ type: 'trash', id, revision, trashed: false })} /> : <>
        <IconButton label={t('Rename {title}', { title })} {...(single ? agentControl('office-rename-result', t('Rename {title}', { title })) : {})} icon="edit-line" onClick={() => choose({ type: 'rename', item })} />
        <IconButton label={t('Duplicate {title}', { title })} icon="file-copy-line" onClick={() => void request({ type: 'duplicate', id, revision })} />
        <IconButton label={t('Trash {title}', { title })} icon="delete-bin-line" onClick={() => choose({ type: 'trash', item })} />
      </>}
    </div>
  </li>;
}

export function OfficePage(props: { kind: OfficeKind; bridge: OfficeCatalogPort; hasLibrary: boolean; ui: OfficeUi }) {
  return <div className="difm-office"><OfficeList {...props} key={props.kind} /></div>;
}

export function OfficeFileEditor({ id, libraryId, notes, onOpen, editor, ui }: {
  id: string; libraryId?: string; notes?: NotesOperations; onOpen: (id: string) => void;
  editor: OfficeDocumentsSlot<ReactNode>; ui: OfficeUi;
}) {
  const { useT, useOpenOffice } = ui;
  const t = useT();
  const active = useOpenOffice({ id, libraryId, onOpen });
  if (active?.error) return <p role="alert">{t(active.error)}</p>;
  if (!active?.item) return <p role="status">{t('Opening Office file…')}</p>;
  return <Suspense fallback={<p role="status">{t('Opening editor…')}</p>}>
    {active.item.quickNote && notes
      ? <QuickNoteEditor key={active.item.id} item={active.item} notes={notes} ui={ui} editor={editor} />
      : editor({ item: active.item })}
  </Suspense>;
}

function QuickNoteEditor({ item, notes, ui, editor }: { item: OfficeItem; notes: NotesOperations; ui: OfficeUi; editor: OfficeDocumentsSlot<ReactNode> }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const extra = <QuickNotePanelButton id={item.id} notes={notes} ui={ui} slot={slot} />;
  return <div className="difm-quick-note-editor">
    <div>{editor({ item, extra })}</div>
    <div className="difm-quick-note-slot" ref={setSlot} />
  </div>;
}

/** The tab lives in the address, so a click, the assistant, a reload and Back agree. */
function useOfficeTab(kind: OfficeKind, ui: OfficeUi) {
  const route = kind === 'Document' ? 'office-docs' : 'office-sheets';
  const { tab, onTabChange } = ui.usePageTab({ route, ids: sectionsFor(route), fallback: 'all' });
  // An import can finish after the list is gone; its tab change must not pull the person back here.
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const showAll = () => { if (mounted.current && tab !== 'all') onTabChange('all'); };
  return { mode: tab as OfficeMode, setOfficeMode: onTabChange as (mode: OfficeMode) => void, showAll };
}

function OfficeTabs({ t, mode, select }: { t: ReturnType<OfficeUi['useT']>; mode: OfficeMode; select: (mode: OfficeMode) => void }) {
  return <div role="group" aria-label={t('Office list')}>{(['all', 'recent', 'trash'] as const).map((tab) => <button type="button"
    className="difm-button" key={tab} aria-pressed={mode === tab} onClick={() => select(tab)}>{tab === 'all' ? t('All files') : tab === 'recent' ? t('Recent') : t('Trash')}</button>)}</div>;
}

function OfficeActions({ ui, t, kind, drop, create }: {
  ui: OfficeUi; t: ReturnType<OfficeUi['useT']>; kind: OfficeKind; drop?: OfficeDrop; create: () => void;
}) {
  const { IconButton, ImportButton } = ui;
  return <>
    {drop && <ImportButton label={t('Import files')} accept={kind === 'Document' ? documentFiles : workbookFiles} busy={drop.busy} onFiles={drop.receive} />}
    <IconButton className="difm-button is-primary"
      label={kind === 'Document' ? t('New document') : t('New workbook')} icon="add-line" onClick={create} />
  </>;
}

function OfficeList({ kind, bridge, hasLibrary, ui, useTabHook = useOfficeTab }: {
  kind: OfficeKind; bridge: OfficeCatalogPort; hasLibrary: boolean; ui: OfficeUi; useTabHook?: typeof useOfficeTab;
}) {
  const { useT, useOfficeList, useOfficeDrop, PageHeading, pageTab, agentControl, describeError } = ui;
  const t = useT();
  const [search, setSearch] = useState('');
  const { mode, setOfficeMode, showAll } = useTabHook(kind, ui);
  const [dialog, choose] = useState<Dialog>();
  const [problem, report] = useState('');
  const [revision, refresh] = useState(0);
  const { items, error } = useOfficeList({ bridge, kind, mode, search, revision });
  const drop = useOfficeDrop({ kind, changed: () => { showAll(); setSearch(''); refresh((old) => old + 1); } });
  const request: Request = async (command) => {
    report('');
    return ui.runOffice(command);
  };
  return <section className="difm-office-list" {...pageTab(mode)} {...drop.handlers}>
    <PageHeading title={kind === 'Document' ? t('Docs') : t('Sheets')} actions={
      <OfficeActions ui={ui} t={t} kind={kind} drop={hasLibrary ? drop : undefined} create={() => choose({ type: 'create' })} />
    } />
    {hasLibrary && <OfficeDropStatus drop={drop} kind={kind} ui={ui} />}
    <div className="difm-office-filters">
      <OfficeTabs t={t} mode={mode} select={setOfficeMode} />
      <input type="search" {...agentControl('office-search', t('Search Office'))} aria-label={t('Search Office')} placeholder={t('Search by name')} maxLength={240} value={search}
        onChange={(event) => setSearch(event.target.value)} />
    </div>
    {(problem || error) && <p role="alert">{t(problem || error)}</p>}
    <OfficeResults ui={ui} items={items} failed={error !== ''} retry={() => refresh((old) => old + 1)} choose={choose} request={(command) => {
      void request(command).catch((err: unknown) => report(describeError(err, 'Could not update Office.')));
    }} mode={mode} />
    {dialog && <OfficeDialog ui={ui} dialog={dialog} kind={kind} request={request} close={() => choose(undefined)} />}
  </section>;
}

function OfficeDropStatus({ drop, kind, ui }: { drop: OfficeDrop; kind: OfficeKind; ui: OfficeUi }) {
  const { useT, FileDropHint } = ui;
  const t = useT();
  return <>
    {(drop.over || drop.busy) && <FileDropHint label={t(kind === 'Document' ? docsDropLabel : sheetsDropLabel)} over={drop.over} busy={drop.busy} />}
    {drop.error && <p role="alert">{drop.error}</p>}
    {drop.status && <p role="status">{drop.status}</p>}
  </>;
}

const emptyHints = { recent: 'Files you open show up here.', trash: 'Files you move to Trash show up here.' };

function OfficeResults({ items, failed, retry, choose, request, mode, ui }: { failed: boolean; retry: () => void; items?: OfficeItem[]; choose: (value: Dialog) => void; request: (command: Mutation) => void; mode: OfficeMode; ui: OfficeUi }) {
  const { useT, EmptyState } = ui;
  const t = useT();
  if (!items) return failed ? <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button>
    : <p role="status">{t('Loading Office files…')}</p>;
  if (!items.length) return <EmptyState title={mode === 'trash' ? t('Trash is empty') : t('No files found')}
    hint={t(mode === 'all' ? 'Create a file or change your search.' : emptyHints[mode])} />;
  return <ul className="difm-office-rows">{items.map((item) => <OfficeRow ui={ui} key={item.id} single={items.length === 1} item={item} choose={choose} request={request} />)}</ul>;
}
