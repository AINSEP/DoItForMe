import { useT } from '@jini-ai/ui';
import { lazy, Suspense, useEffect, useRef, useState, type DragEvent } from 'react';
import type { LibraryBridge } from '../../../contracts/library.ts';
import type { PdfBridge, PdfListEntry } from '../../../contracts/pdf.ts';
import { Glyph, IconButton } from '../../shared/IconButton.tsx';
import { useFormats } from '../../i18n/index.ts';
import { PageDialog } from '../../views/PageDialog.tsx';
import { importMessage } from '../../shared/library-ui.ts';
import { formatSize, libraryError, useLibraryAction } from '@difm/library-media/react';
import { usePageHash } from '../../shared/page-hash.ts';
import { EmptyState, PageHeading } from '../../shared/PageLayout.tsx';
import { pdfIdFromHash, pdfsHash } from './routes.ts';
import './pdfs.css';

const PdfFile = lazy(() => import('../pdf/PdfFile.tsx'));

type Ports = { pdf: PdfBridge; library: LibraryBridge };
type Action = ReturnType<typeof usePageAction>;
type Dialog = { type: 'rename' | 'trash'; entry: PdfListEntry };

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/iu.test(file.name);

/** Every PDF in Library, refreshed when PDFs, signing drafts or Library items change. */
function usePdfList({ pdf, library }: Ports, revision: number) {
  const [entries, setEntries] = useState<PdfListEntry[]>();
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    let generation = 0;
    const read = () => {
      const current = ++generation;
      void pdf.list({}).then((next) => {
        if (!live || current !== generation) return;
        setEntries(next);
        setError('');
      }, (problem: unknown) => { if (live && current === generation) setError(libraryError({ error: problem })); });
    };
    read();
    const stopPdf = pdf.onChanged({ listener: read });
    const stopLibrary = library.onChanged({ listener: read });
    return () => { live = false; stopPdf(); stopLibrary(); };
  }, [pdf, library, revision]);
  return { entries, error };
}

function SigningBadge({ signing: { pending, fields, signedCopyId } }: Pick<PdfListEntry, 'signing'>) {
  const t = useT();
  if (signedCopyId) return <span className="difm-pdfs-badge" data-tone="success"><Glyph name="check-double-line" size={14} />{t('Signed')}</span>;
  if (pending > 0) return <span className="difm-pdfs-badge" data-tone="warning"><Glyph name="edit-2-line" size={14} />
    {t(pending === 1 ? '{count} field to sign' : '{count} fields to sign', { count: pending })}</span>;
  if (fields > 0) return <span className="difm-pdfs-badge"><Glyph name="checkbox-circle-line" size={14} />{t('Ready to finish')}</span>;
  return null;
}

function StatusBadges({ entry }: { entry: PdfListEntry }) {
  const t = useT();
  return <span className="difm-pdfs-badges">
    {entry.signed && <span className="difm-pdfs-badge" data-tone="success"><Glyph name="quill-pen-line" size={14} />{t('Signed copy')}</span>}
    <SigningBadge signing={entry.signing} />
    {entry.status === 'draft' && <span className="difm-pdfs-badge"><Glyph name="draft-line" size={14} />{t('Assistant draft')}</span>}
    {entry.status === 'shared' && <span className="difm-pdfs-badge" data-tone="accent"><Glyph name="sparkling-2-line" size={14} />{t('Shared with the assistant')}</span>}
  </span>;
}

function EntryMeta({ entry }: { entry: PdfListEntry }) {
  const { t, locale } = useFormats();
  const parts = [
    entry.pages === null ? t('Pages unknown') : t(entry.pages === 1 ? '{count} page' : '{count} pages', { count: entry.pages.toLocaleString(locale) }),
    entry.created && new Date(entry.created).toLocaleDateString(locale, { dateStyle: 'medium' }),
    entry.size !== undefined && formatSize({ size: entry.size }, locale),
  ].filter(Boolean);
  return <small className="difm-pdfs-meta">{parts.join(' · ')}</small>;
}

/** Share, rename, download and trash. Shared with every row and the open viewer. */
function EntryTools({ entry, ports, action, choose }: { entry: PdfListEntry; ports: Ports; action: Action; choose: (dialog: Dialog) => void }) {
  const t = useT();
  const shared = entry.status === 'shared';
  const name = entry.name;
  return <div className="difm-pdfs-tools">
    <IconButton label={shared ? t('Stop sharing {name} with the assistant', { name }) : t('Share {name} with the assistant', { name })}
      icon={shared ? 'sparkling-2-fill' : 'sparkling-2-line'} aria-pressed={shared} disabled={action.busy}
      onClick={() => void action.run({ work: async () => {
        await ports.pdf.share({ id: entry.id, shared: !shared });
        return shared ? t('{name} is private again.', { name }) : t('The assistant can now use {name}.', { name });
      } })} />
    <IconButton label={t('Rename {name}', { name })} icon="edit-line" disabled={action.busy} onClick={() => choose({ type: 'rename', entry })} />
    <IconButton label={t('Download {name}', { name })} icon="download-2-line" disabled={action.busy}
      onClick={() => void action.run({ work: async () => {
        const saved = await ports.library.request({ type: 'export', id: entry.id });
        return saved ? t('Saved a copy of {name}.', { name }) : undefined;
      } })} />
    <IconButton label={t('Move {name} to Trash', { name })} icon="delete-bin-line" disabled={action.busy} onClick={() => choose({ type: 'trash', entry })} />
  </div>;
}

function EntryDialog({ dialog, ports, close, done }: { dialog: Dialog; ports: Ports; close: () => void; done: (message: string) => void }) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { entry } = dialog;
  const rename = dialog.type === 'rename';
  const submit = async (fields: FormData) => {
    setBusy(true);
    setError('');
    try {
      if (rename) {
        const renamed = await ports.pdf.rename({ id: entry.id, name: String(fields.get('name') ?? '') });
        done(t('Renamed to {name}.', { name: renamed.name }));
      } else {
        await ports.library.request({ type: 'delete', id: entry.id });
        done(t('Moved {name} to Trash.', { name: entry.name }));
      }
      close();
    } catch (problem) { setError(libraryError({ error: problem })); }
    finally { setBusy(false); }
  };
  return <PageDialog title={rename ? t('Rename PDF') : t('Move to Trash')} close={close}>
    <form className="difm-pdfs-form" onSubmit={(event) => { event.preventDefault(); void submit(new FormData(event.currentTarget)); }}>
      {rename ? <label>{t('Name')}<input name="name" maxLength={240} required autoFocus defaultValue={entry.name} /></label>
        : <p>{t('Move {name} to Trash? You can restore it from Trash.', { name: entry.name })}</p>}
      {error && <p role="alert">{t(error)}</p>}
      <footer>
        <button type="button" className="difm-button" onClick={close}><Glyph name="close-line" size={16} />{t('Cancel')}</button>
        <button type="submit" className={rename ? 'difm-button is-primary' : 'difm-button is-danger'} disabled={busy}>
          <Glyph name={rename ? 'check-line' : 'delete-bin-line'} size={16} />{rename ? t('Rename') : t('Move to Trash')}
        </button>
      </footer>
    </form>
  </PageDialog>;
}

/**
 * Status and errors belong to the view that started the action (the list or one open PDF),
 * so a message never follows the user into another PDF.
 */
function usePageAction(view: string | undefined) {
  const action = useLibraryAction();
  const [owner, setOwner] = useState(view);
  const current = owner === view;
  return {
    busy: action.busy, status: current ? action.status : '', error: current ? action.error : '',
    run: ({ work, scope = view }: { work: () => Promise<string | void>; scope?: string }) => {
      setOwner(scope);
      return action.run({ work });
    },
  };
}

function useImports({ pdf, library }: Ports, action: Action, changed: () => void) {
  const { t, locale } = useFormats();
  const [importing, setImporting] = useState(false);
  /** Only imports switch the drop zone to "Importing PDFs…"; other page actions just disable it. */
  const importWork = (work: () => Promise<string | void>) => void action.run({ work: async () => {
    setImporting(true);
    try { return await work(); } finally { setImporting(false); }
  } });
  const drop = (files: File[]) => {
    const pdfs = files.filter(isPdf);
    const skipped = files.length - pdfs.length;
    importWork(async () => {
      const note = skipped ? t(skipped === 1 ? 'Skipped {count} file that is not a PDF.' : 'Skipped {count} files that are not PDFs.', { count: skipped }) : '';
      if (!pdfs.length) return note;
      const result = await library.drop({ files: pdfs });
      if (result.imported) changed();
      return [importMessage(result, t, locale), note].filter(Boolean).join(' ');
    });
  };
  const pick = () => importWork(async () => {
    const added = await pdf.import({});
    if (!added.length) return;
    changed();
    return t(added.length === 1 ? 'Imported {count} PDF.' : 'Imported {count} PDFs.', { count: added.length.toLocaleString(locale) });
  });
  return { drop, pick, importing };
}

function DropZone({ busy, importing, pick, drop }: { busy: boolean; importing: boolean; pick: () => void; drop: (files: File[]) => void }) {
  const t = useT();
  const [over, setOver] = useState(false);
  const depth = useRef(0);
  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');
  return <button type="button" className="difm-pdfs-drop" data-over={over} disabled={busy} onClick={pick}
    onDragEnter={(event) => { if (hasFiles(event)) { depth.current++; setOver(true); } }}
    onDragLeave={() => { depth.current = Math.max(0, depth.current - 1); if (!depth.current) setOver(false); }}
    onDragOver={(event) => { if (hasFiles(event)) event.preventDefault(); }}
    onDrop={(event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      depth.current = 0;
      setOver(false);
      drop(Array.from(event.dataTransfer.files));
    }}>
    <Glyph name={importing ? 'loader-4-line' : 'file-upload-line'} size={34} />
    <strong>{importing ? t('Importing PDFs…') : over ? t('Release to add these PDFs') : t('Drop PDFs here')}</strong>
    <span>{t('or click to choose files. Up to 10 at a time, 64 MB each.')}</span>
  </button>;
}

function PdfRow({ entry, ...tools }: { entry: PdfListEntry } & Omit<Parameters<typeof EntryTools>[0], 'entry'>) {
  const t = useT();
  return <li className="difm-pdfs-row">
    <Glyph name="file-pdf-2-line" size={24} />
    <div className="difm-pdfs-row-name">
      <a href={pdfsHash(entry.id)} title={t('Open {name}', { name: entry.name })}>{entry.name}</a>
      <EntryMeta entry={entry} />
    </div>
    <StatusBadges entry={entry} />
    <EntryTools entry={entry} {...tools} />
  </li>;
}

function PdfResults({ entries, query, ...tools }: { entries?: PdfListEntry[]; query: string } & Omit<Parameters<typeof EntryTools>[0], 'entry'>) {
  const t = useT();
  if (!entries) return <p role="status">{t('Loading PDFs…')}</p>;
  const needle = query.trim().toLowerCase();
  const shown = needle ? entries.filter(({ name }) => name.toLowerCase().includes(needle)) : entries;
  if (!shown.length) return <EmptyState title={entries.length ? t('No PDFs match your search') : t('No PDFs yet')}
    hint={entries.length ? t('Try another name.') : t('Drop a PDF above to read, fill or sign it.')} />;
  return <ul className="difm-pdfs-rows" aria-label={t('PDFs')}>
    {shown.map((entry) => <PdfRow key={entry.id} entry={entry} {...tools} />)}
  </ul>;
}

/** The page's status line and errors, shown under the heading. */
function PageNotices({ notices }: { notices: string[] }) {
  const t = useT();
  const [error, status] = notices;
  return <>
    {error && <p role="alert">{t(error)}</p>}
    {status && <p role="status" className="difm-pdfs-badge difm-pdfs-status">{status}</p>}
  </>;
}

function PdfOpen({ id, signRoute, entry, notices, ...tools }: { id: string; signRoute: boolean; entry?: PdfListEntry; notices: string[] } & Omit<Parameters<typeof EntryTools>[0], 'entry'>) {
  const t = useT();
  const signedCopy = entry?.signing.signedCopyId;
  return <section className="difm-pdfs-open">
    <header className="difm-pdfs-open-head">
      <IconButton label={t('Back to all PDFs')} icon="arrow-left-line" onClick={() => { location.hash = pdfsHash(); }} />
      <div className="difm-pdfs-row-name">
        <h1>{entry?.name ?? t('PDF')}</h1>
        {entry && <EntryMeta entry={entry} />}
      </div>
      {entry && <StatusBadges entry={entry} />}
      {signedCopy && <IconButton label={t('Open the signed copy')} icon="quill-pen-line" onClick={() => { location.hash = pdfsHash(signedCopy); }} />}
      {entry && <EntryTools entry={entry} {...tools} />}
    </header>
    <PageNotices notices={notices} />
    <Suspense fallback={<p role="status">{t('Loading PDF viewer…')}</p>}><PdfFile key={id} id={id} title={entry?.name} bridge={tools.ports.pdf} signRoute={signRoute} /></Suspense>
  </section>;
}

export default function PdfsPage(ports: Ports) {
  const t = useT();
  const hash = usePageHash();
  const id = pdfIdFromHash(hash);
  const [revision, setRevision] = useState(0);
  const { entries, error } = usePdfList(ports, revision);
  const action = usePageAction(id);
  const imports = useImports(ports, action, () => setRevision((current) => current + 1));
  const [query, setQuery] = useState('');
  const [dialog, choose] = useState<Dialog>();
  const tools = { ports, action, choose };
  /** Dialog results share the action status line, so the newest message always wins. */
  const done = (message: string) => {
    const leaving = dialog?.type === 'trash' && dialog.entry.id === id;
    void action.run({ work: async () => message, scope: leaving ? undefined : id });
    if (leaving) location.hash = pdfsHash();
  };
  const notices = [action.error || error, action.status];
  return <div className="difm-pdfs" onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}
    onDrop={(event) => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      if (!action.busy) imports.drop(Array.from(event.dataTransfer.files));
    }}>
    {id ? <PdfOpen id={id} signRoute={hash.split('?')[0]?.endsWith('/sign') === true} entry={entries?.find((entry) => entry.id === id)} notices={notices} {...tools} /> : <section className="difm-pdfs-list">
      <PageHeading title={t('PDFs')} description={t('Drop in PDFs to read, fill and sign them.')}
        actions={<IconButton className="difm-button is-primary difm-pdfs-pick" label={t('Choose PDFs to import')} icon="add-line"
          disabled={action.busy} onClick={imports.pick} />} />
      <PageNotices notices={notices} />
      <DropZone busy={action.busy} importing={imports.importing} pick={imports.pick} drop={imports.drop} />
      <div className="difm-pdfs-filters">
        <Glyph name="search-line" size={16} />
        <input type="search" aria-label={t('Search PDFs')} placeholder={t('Search by name')} maxLength={240} value={query}
          onChange={(event) => setQuery(event.target.value)} />
      </div>
      <PdfResults entries={entries} query={query} {...tools} />
    </section>}
    {dialog && <EntryDialog dialog={dialog} ports={ports} close={() => choose(undefined)} done={done} />}
  </div>;
}
