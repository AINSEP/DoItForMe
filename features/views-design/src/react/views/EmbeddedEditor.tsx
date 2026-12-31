import { openRoute } from '@difm/contracts/route-location';
import { libraryFileHref, viewerRoute } from '@difm/contracts/files';
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { MenuAction, ToolMenu } from '@jini-ai/canvas/document-editor';
import '@jini-ai/canvas/document-editor/style.css';
import { WordProcessor, type WordProcessorHandle } from '@jini-ai/office/docs/tiptap';
import '@jini-ai/office/docs/styles.css';
import type { EditorAddress, EditorSelection, EditorSnapshot, EmbeddedPatch } from '@difm/contracts';
import { describeError } from '../../core/errors.ts';
import type { EditorUi } from './editor-ports.ts';
import { useDocumentImages, useUploadLimit } from './editor-image.ts';
import { useMountRevision } from './live-revision.ts';
import './embedded-editors.css';

type Props = EditorAddress & { ui: EditorUi; title: string; readOnly: boolean; fullScreen?: boolean; extra?: ReactNode };
type DocumentSnapshot = Extract<EditorSnapshot, { kind: 'Document' }>;
type Downloads = 'csv' | 'xlsx' | 'docx' | 'pdf' | 'md' | 'html';

function useEditorState({ ui, id, node }: Props) {
  const { open, onChanged, onNotesChanged } = ui;
  const [snapshot, setSnapshot] = useState<EditorSnapshot>();
  const [incoming, setIncoming] = useState<EditorSnapshot>();
  const [dirty, setDirty] = useState(false);
  const unsaved = useRef(false);
  // Only a failed load offers a retry; a failed save or action keeps its message alone.
  const [{ error, loadFailed }, setFailure] = useState({ error: '', loadFailed: false });
  const report = (message: string) => setFailure({ error: message, loadFailed: false });
  const [attempt, setAttempt] = useState(0);
  const retry = () => { report(''); setAttempt((count) => count + 1); };
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const revision = useRef(0);
  const working = useRef(false);
  const markDirty = (value: boolean) => { unsaved.current = value; setDirty(value); };
  const show = (next: EditorSnapshot) => {
    if (next.revision < revision.current) return;
    if (next.revision === revision.current) {
      setSnapshot((previous) => previous && previous.title !== next.title ? { ...previous, title: next.title } : previous);
      return;
    }
    if (unsaved.current || working.current) { setIncoming((older) => !older || next.revision > older.revision ? next : older); return; }
    revision.current = next.revision;
    setSnapshot(next);
  };
  const reload = () => {
    if (!incoming) return;
    markDirty(false);
    revision.current = incoming.revision;
    setSnapshot(incoming);
    setIncoming(undefined);
    report('');
  };
  useEffect(() => {
    let active = true;
    const refresh = () => void open({ id, node }).then((next) => {
      if (active) { show(next); report(''); }
    }, (problem: unknown) => { if (active) setFailure({ error: describeError(problem, 'Could not open the editor.'), loadFailed: true }); });
    refresh();
    const stop = onChanged(refresh);
    const stopNotes = onNotesChanged(refresh);
    return () => { active = false; stop(); stopNotes?.(); };
  }, [open, onChanged, onNotesChanged, id, node, attempt]);
  useEffect(() => {
    if (!busy && !dirty && incoming) reload();
  }, [busy, dirty, incoming]);
  return { snapshot, incoming, dirty, unsaved, markDirty, error, loadFailed, retry, report, busy, setBusy, status, setStatus, working, revision, setSnapshot, setIncoming, reload };
}

function useEditor({ ui, id, node, ...props }: Props) {
  const state = useEditorState({ ui, id, node, ...props });
  const run = async <T,>(work: () => Promise<T>) => {
    if (state.working.current) return;
    state.working.current = true;
    state.setBusy(true);
    state.report('');
    state.setStatus('');
    try { return await work(); }
    catch (error) { state.report(describeError(error, 'The editor operation failed.')); }
    finally { state.working.current = false; state.setBusy(false); }
  };
  const patch = (prepare: EmbeddedPatch | (() => Promise<EmbeddedPatch>)) => run(async () => {
    const change = typeof prepare === 'function' ? await prepare() : prepare;
    const next = await ui.patch({ id, node, revision: state.revision.current, patch: change });
    state.revision.current = next.revision;
    state.setSnapshot(next);
    state.setIncoming((incoming) => incoming && incoming.revision > next.revision ? incoming : undefined);
    state.markDirty(false);
    state.setStatus(change.op === 'undo' ? 'Edit undone.' : change.op === 'accept' ? 'Suggestions accepted.' : next.pending ? 'Suggestion saved for review.' : 'Changes saved.');
    return next;
  });
  const selection = (selected: EditorSelection | null) => {
    if (state.dirty || !state.revision.current || props.readOnly) return;
    void ui.selection({ id, node, revision: state.revision.current, selection: selected }).catch(ui.reportSelection);
  };
  const exportFile = (format: Downloads, sheet?: string) => run(async () => {
    const file = await ui.exportFile({ id, node, revision: state.revision.current, format, sheet });
    ui.download(file);
    state.setStatus(`Exported ${file.name}.`);
  });
  return { ...state, patch, selection, exportFile };
}

type Controls = ReturnType<typeof useEditor>;

function fileAsBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read the DOCX file.'));
    reader.readAsDataURL(file);
  });
}

function DocumentActions({ snapshot, editor, draft, section, ui }: { ui: EditorUi; snapshot: DocumentSnapshot; editor: Controls; draft: React.RefObject<string>; section: React.RefObject<HTMLElement | null> }) {
  const { t, IconButton, Glyph } = ui;
  const file = useRef<HTMLInputElement>(null);
  const [review, setReview] = useState(false);
  const blocked = editor.busy || Boolean(editor.incoming);
  const exportDisabled = blocked || editor.dirty || snapshot.pending > 0;
  const importFile = (selected: File | undefined) => {
    if (!selected) return;
    void editor.patch(async () => {
      if (!/\.docx$/iu.test(selected.name) || selected.size > 5 * 1024 * 1024) throw new Error('Choose a DOCX file up to 5 MB.');
      const bytes = await fileAsBase64(selected);
      return { op: 'doc.import', bytes };
    });
  };
  return <div className="difm-editor-file-actions" aria-label={t('Document file actions')}>
    <IconButton label={t('Suggestion mode')} icon="quill-pen-line" aria-pressed={review} disabled={blocked || snapshot.pending > 0}
      onClick={() => setReview((active) => !active)} />
    <IconButton label={review ? t('Save as suggestion') : t('Save document')} icon="save-line" disabled={blocked || !editor.dirty}
      onClick={() => void editor.patch({ op: 'doc.edit', html: draft.current, review })} />
    <ToolMenu label={t('Document files')} icon={<Glyph name="file-settings-line" size={16} />}>
      {exportDisabled ? <span>{t('Save or review your changes to use file actions.')}</span> : <>
        <MenuAction name={t('Import DOCX')} run={() => file.current?.click()} />
        <MenuAction name={t('Export DOCX')} run={() => void editor.exportFile('docx')} />
        <MenuAction name={t('Export PDF')} run={() => void editor.exportFile('pdf')} />
        <MenuAction name={t('Export Markdown')} run={() => void editor.exportFile('md')} />
        <MenuAction name={t('Export HTML')} run={() => void editor.exportFile('html')} />
        <MenuAction name={t('Print preview')} run={() => printDocument(section.current)} />
      </>}
    </ToolMenu>
    <input ref={file} type="file" hidden accept=".docx" aria-label={t('Choose DOCX')} onChange={(event) => {
      importFile(event.currentTarget.files?.[0]); event.currentTarget.value = '';
    }} />
  </div>;
}

function printRules(content: Element) {
  const config = content.querySelector<HTMLElement>('[data-page-size]')?.dataset;
  const { pageSize, pageMargin, orientation } = config ?? {};
  const paper = pageSize === 'a4' ? 'A4' : pageSize === 'legal' ? 'legal' : 'letter';
  const margin = pageMargin === 'narrow' ? '10mm' : pageMargin === 'wide' ? '26mm' : '18mm';
  return '@page { size: ' + paper + (orientation === 'landscape' ? ' landscape' : ' portrait') + '; margin: ' + margin + '; }';
}

function printDocument(section: HTMLElement | null) {
  const content = section?.querySelector('.tiptap');
  if (!content) return;
  const print = document.createElement('div');
  print.className = 'difm-document-print';
  const style = document.createElement('style');
  style.textContent = printRules(content);
  print.append(style, content.cloneNode(true));
  document.body.append(print);
  window.addEventListener('afterprint', () => print.remove(), { once: true });
  window.print();
}

// Documents saved before plain paths hold `#/library/...`. Refusing those would drop the link on the next save.
const libraryRoute = (href: string) => href.replace(/^#(?=\/)/u, '');

function isLibraryFileLink(href: string) {
  const link = libraryRoute(href);
  const route = viewerRoute(link);
  return route?.type === 'library' && link === libraryFileHref(route.id);
}

function openLibraryFileLink(event: React.MouseEvent<HTMLDivElement>) {
  const href = (event.target as Element).closest('a')?.getAttribute('href');
  if (!href || !isLibraryFileLink(href)) return;
  event.preventDefault();
  openRoute(libraryRoute(href));
}

type DocumentProps = { ui: EditorUi; editor: Controls; snapshot: DocumentSnapshot; readOnly: boolean; draft: React.RefObject<string>; address: EditorAddress };

/** Lets the assistant read, change and save the text that is open, including what has not been saved yet. */
function useLiveDocument({ ui, editor, snapshot, readOnly, address }: DocumentProps) {
  const live = useRef<WordProcessorHandle>(null);
  const base = useMountRevision();
  useEffect(() => {
    if (readOnly) return;
    const available = () => !editor.working.current && !editor.incoming;
    const read = () => {
      const word = live.current?.read();
      return word && { ...word, revision: base + word.revision };
    };
    return ui.registerLiveDocument(address, {
      apply: (operation) => {
        if (!available() || (operation.type === 'update' && !live.current?.update(operation.revision - base, operation.html))) return;
        const word = read();
        if (!word) return;
        const { html, revision, selection } = word;
        return { html, revision, storedRevision: editor.revision.current, dirty: editor.unsaved.current,
          selection: selection ? { ...selection, text: selection.text.slice(0, 40_000) } : undefined };
      },
      save: async ({ revision, storedRevision }) => {
        const changed = () => new Error('The document changed. Read the current revision and retry saving.');
        const word = available() && storedRevision === editor.revision.current ? read() : undefined;
        if (!word || (revision ?? word.revision) !== word.revision) throw changed();
        if (!editor.unsaved.current && !snapshot.pending) return storedRevision;
        const next = await editor.patch(snapshot.pending ? { op: 'accept' } : { op: 'doc.edit', html: word.html });
        if (!next) throw changed();
        return next.revision;
      },
    });
  }, [address.id, address.node, readOnly, snapshot.revision, snapshot.pending, editor.incoming]);
  return live;
}

function EmbeddedDocument({ useImages = useDocumentImages, useLimit = useUploadLimit, useLive = useLiveDocument, ...props }: DocumentProps & {
  useImages?: typeof useDocumentImages; useLimit?: typeof useUploadLimit; useLive?: typeof useLiveDocument;
}) {
  const { editor, snapshot, readOnly, draft, address, ui } = props;
  const { t, EditorGlyph } = ui;
  const imageSource = useImages(ui);
  const upload = useLimit();
  const live = useLive(props);
  const activate = (selection?: EditorSelection | null) => {
    if (readOnly) return;
    if (selection === undefined) {
      ui.focusDocument({ ...address, title: snapshot.title });
      return;
    }
    ui.selectObject({ ...address, kind: 'doc', title: snapshot.title, text: selection?.text.slice(0, 4000) });
    editor.selection(selection);
  };
  return <div className="difm-embedded-document" data-suggested={snapshot.pending > 0} onFocusCapture={() => activate()}
    onClick={openLibraryFileLink} onChangeCapture={upload.check}>
    {upload.issue && <p role="alert">{t(upload.issue)}</p>}
    <WordProcessor translate={t} handle={live} allowLocalLink={isLibraryFileLink} html={snapshot.html} label={snapshot.title + t(' content')} imageSource={imageSource} Glyph={EditorGlyph}
      readOnly={readOnly || snapshot.pending > 0 || editor.busy}
      onSelection={activate} onChange={(html) => {
        draft.current = html;
        editor.markDirty(true);
      }} />
  </div>;
}

function HistoryActions({ snapshot, editor, ui }: { ui: EditorUi; snapshot: EditorSnapshot; editor: Controls }) {
  const { t, IconButton } = ui;
  const blocked = editor.busy || editor.dirty || Boolean(editor.incoming);
  const undo = snapshot.pending > 0 ? 'Undo suggestion' : snapshot.latestEdit?.startsWith('AI ·') ? 'Undo AI edit' : 'Undo saved edit';
  return <div className="difm-editor-history" aria-label={t('Editor history')}>
    {snapshot.pending > 0 && <><span role="status">{snapshot.pending} {snapshot.pending === 1 ? t('suggestion') : t('suggestions')}</span>
      <button type="button" disabled={blocked} onClick={() => void editor.patch({ op: 'accept' })}>{t('Accept suggestions')}</button></>}
    {snapshot.canUndo && <IconButton label={t(undo)} icon="arrow-go-back-line" disabled={blocked} onClick={() => void editor.patch({ op: 'undo' })} />}
    {editor.dirty && <span role="status">{t('Unsaved changes')}</span>}
  </div>;
}

function editorContext({ id, node, fullScreen, ui }: Props, snapshot?: EditorSnapshot) {
  if (!snapshot) return;
  return ui.pageEntity({ kind: snapshot.kind === 'Document' ? 'doc' : 'sheet',
    id, node, revision: snapshot.revision, title: snapshot.title,
  }, Boolean(fullScreen));
}

export default function EmbeddedEditor(props: Props) {
  return <EditorScreen {...props} useEditor={useEditor} useSaveOnLeaveHook={useSaveOnLeave} />;
}

function EditorScreen({ useEditor: useModel, useSaveOnLeaveHook, ...props }: Props & {
  useEditor: typeof useEditor; useSaveOnLeaveHook: typeof useSaveOnLeave;
}) {
  const { ui } = props;
  const { t } = ui;
  const editor = useModel(props);
  const { snapshot } = editor;
  const draft = useRef('');
  const section = useRef<HTMLElement>(null);
  useSaveOnLeaveHook(editor, draft);
  const { id, node, readOnly } = props;
  const kind = snapshot?.kind;
  const drop = ui.useFileDrop({ id, node, snapshot, enabled: Boolean(props.fullScreen && !readOnly), blocked: blocksFileDrop(editor) });
  useEffect(() => {
    if (!snapshot || readOnly) return;
    const object = snapshot.kind === 'Document' ? 'doc' : 'sheet';
    if (!node) ui.selectObject({ id, kind: object, title: snapshot.title });
    return () => ui.clearObject(id, object, node);
  }, [id, node, kind, readOnly, snapshot?.title]);
  return <section ref={section} className="difm-embedded-editor" {...editorContext(props, snapshot)} {...drop.handlers} data-office={props.fullScreen} aria-label={props.title}>
    <EditorHeader props={props} editor={editor} draft={draft} section={section} />
    <EditorDropStatus ui={ui} drop={drop} />
    <EditorNotices t={t} editor={editor} quiet={props.fullScreen} />
    {snapshot ? <EditorContent ui={ui} snapshot={snapshot} editor={editor} readOnly={props.readOnly || drop.busy} draft={draft} address={{ id, node }} fullScreen={props.fullScreen} />
      : !editor.error && <p role="status">{t('Opening editor…')}</p>}
  </section>;
}

/** Switching file tabs unmounts the editor, so an unsaved document is saved first. Undo still reverses it. */
function useSaveOnLeave(editor: Controls, draft: React.RefObject<string>) {
  const leave = useRef(() => {});
  leave.current = () => {
    if (editor.snapshot?.kind !== 'Document' || !editor.unsaved.current || editor.incoming) return;
    void editor.patch({ op: 'doc.edit', html: draft.current, review: false });
  };
  useEffect(() => () => leave.current(), []);
}

function blocksFileDrop({ snapshot, busy, dirty, incoming }: Controls) {
  return !snapshot || busy || dirty || Boolean(incoming) || Boolean(snapshot.pending);
}

function EditorDropStatus({ drop, ui }: { ui: EditorUi; drop: ReturnType<EditorUi['useFileDrop']> }) {
  const { FileDropHint } = ui;
  return <>
    {drop.visible && (drop.over || drop.busy) && <FileDropHint label={drop.label} over={drop.over} busy={drop.busy} />}
    {drop.error && <p role="alert">{drop.error}</p>}
    {drop.status && <p role="status">{drop.status}</p>}
  </>;
}

function EditorNotices({ editor: { incoming, dirty, reload, error, loadFailed, retry, status }, quiet, t }: { editor: Controls; quiet?: boolean; t: EditorUi['t'] }) {
  return <>
    {incoming && dirty && <div role="status">{t('A newer revision is available.')} <button type="button" onClick={reload}>{t('Load latest and discard unsaved changes')}</button></div>}
    {error && <p role="alert">{t(error)}</p>}
    {loadFailed && <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button>}
    {status && !quiet && <p role="status">{status}</p>}
  </>;
}

function EditorContent({ snapshot, editor, readOnly, draft, address, fullScreen, ui }: { ui: EditorUi; fullScreen?: boolean; snapshot: EditorSnapshot; editor: Controls; readOnly: boolean; draft: React.RefObject<string>; address: EditorAddress }) {
  const { t, Workbook } = ui;
  return snapshot.kind === 'Document' ? <EmbeddedDocument ui={ui} editor={editor} snapshot={snapshot} readOnly={readOnly} draft={draft} address={address} />
    : <Suspense fallback={<p role="status">{t('Loading workbook controls…')}</p>}><Workbook ui={ui} editor={editor} snapshot={snapshot} readOnly={readOnly} address={address} fullScreen={fullScreen} /></Suspense>;
}

type HeaderProps = { props: Props; editor: Controls; draft: React.RefObject<string>; section: React.RefObject<HTMLElement | null> };

function EditorActions({ props, editor, draft, section }: HeaderProps) {
  const { snapshot, status, dirty } = editor;
  const { ui, fullScreen } = props;
  if (!snapshot || props.readOnly) return null;
  return <div className="difm-editor-file-actions">
    {fullScreen && status && !dirty && <span className="difm-editor-status" role="status">{status}</span>}
    {props.extra}<HistoryActions ui={ui} snapshot={snapshot} editor={editor} />
    {snapshot.kind === 'Document' && <DocumentActions ui={ui} snapshot={snapshot} editor={editor} draft={draft} section={section} />}
  </div>;
}

function EditorHeader(header: HeaderProps) {
  const { props: { ui, title, fullScreen }, editor: { snapshot } } = header;
  const { Glyph, FileTools } = ui;
  if (fullScreen) return <FileTools><EditorActions {...header} /></FileTools>;
  return <header><h3><Glyph name={snapshot?.kind === 'Spreadsheet' ? 'table-line' : 'file-text-line'} size={20} /> {snapshot?.title ?? title}</h3>
    <EditorActions {...header} />
  </header>;
}
