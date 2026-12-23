import { Suspense, useRef, useState, type ReactNode } from 'react';
import { officeHref, officeTitleLimit, type OfficeCatalogPort, type OfficeCommand, type OfficeItem, type OfficeKind, type OfficeDocumentsSlot, type NotesOperations } from '@difm/contracts';
import { docsDropLabel, documentFiles, sheetsDropLabel, workbookFiles } from '../core/office-import.js';
import { QuickNoteDetails } from './QuickNoteDetails.js';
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
  const { useT, IconButton, Glyph, pageEntity, agentControl } = ui;
  const t = useT();
  const { id, title, revision, kind, trashed } = item;
  const glyph = kind === 'Document' ? 'file-text-line' : 'table-line';
  return <li className="difm-office-row" {...officeRowContext(item, pageEntity)}>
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
  const { IconButton, useT } = ui;
  const t = useT();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  const extra = <IconButton ref={trigger} label={t('Note links and tags')} icon="links-line" aria-expanded={open}
    onClick={() => { if (open) close(); else setOpen(true); }} />;
  return <div className="difm-quick-note-editor" data-details={open || undefined}>
    <div>{editor({ item, extra })}</div>
    {open && <QuickNoteDetails notes={notes} ui={ui} id={item.id} close={close} />}
  </div>;
}

function OfficeList({ kind, bridge, hasLibrary, ui }: { kind: OfficeKind; bridge: OfficeCatalogPort; hasLibrary: boolean; ui: OfficeUi }) {
  const { useT, useOfficeList, useOfficeDrop, PageHeading, IconButton, ImportButton, pageTab, agentControl, describeError } = ui;
  const t = useT();
  const [search, setSearch] = useState('');
  const [mode, setOfficeMode] = useState<OfficeMode>('all');
  const [dialog, choose] = useState<Dialog>();
  const [problem, report] = useState('');
  const [revision, refresh] = useState(0);
  const { items, error } = useOfficeList({ bridge, kind, mode, search, revision });
  const drop = useOfficeDrop({ kind, changed: () => { setOfficeMode('all'); setSearch(''); refresh((old) => old + 1); } });
  const request: Request = async (command) => {
    report('');
    return ui.runOffice(command);
  };
  return <section className="difm-office-list" {...pageTab(mode)} {...drop.handlers}>
    <PageHeading title={kind === 'Document' ? t('Docs') : t('Sheets')} actions={<>
      {hasLibrary && <ImportButton label={t('Import files')} accept={kind === 'Document' ? documentFiles : workbookFiles} busy={drop.busy} onFiles={drop.receive} />}
      <IconButton className="difm-button is-primary"
        label={kind === 'Document' ? t('New document') : t('New workbook')} icon="add-line" onClick={() => choose({ type: 'create' })} />
    </>} />
    {hasLibrary && <OfficeDropStatus drop={drop} kind={kind} ui={ui} />}
    <div className="difm-office-filters">
      <div role="group" aria-label={t('Office list')}>{(['all', 'recent', 'trash'] as const).map((tab) => <button type="button"
        className="difm-button" key={tab} aria-pressed={mode === tab} onClick={() => setOfficeMode(tab)}>{tab === 'all' ? t('All files') : tab === 'recent' ? t('Recent') : t('Trash')}</button>)}</div>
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
