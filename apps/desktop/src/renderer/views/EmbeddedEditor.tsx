import { FileDropHint, docsDropLabel, sheetsDropLabel, useOfficeDrop } from '../pages/office/office-drop.ts';
import { libraryFileHref, viewerRoute } from '../../features/files/contracts/index.ts';
import { pageEntity } from '../../features/first-call/renderer/index.ts';
import { registerLiveDocument } from '../live-document.ts';
import { useT } from '@jini-ai/ui';
import { clearAssistantObject, focusAssistantDocument, selectAssistantObject } from '../assistant-context.ts';
import { Glyph, IconButton } from '../components/IconButton.tsx';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { MenuAction, ToolMenu, WordProcessor, type WordProcessorHandle } from '@difm/editor';
import '@difm/editor/style.css';
import type { EditorAddress, EditorSelection, EditorSnapshot, EmbeddedPatch } from '../../contracts/embedded-editors.ts';
import type { ViewsBridge } from '../../contracts/views.ts';
import { downloadOfficeFile } from '../../features/command-gate/renderer/index.ts';
import { invoke, readBridge } from '../bridge.ts';
import { useImageSource } from '../pages/notes/shared.ts';
import { describeError } from './live-data.ts';
import './embedded-editors.css';

const EmbeddedWorkbook = lazy(() => import('./EmbeddedSheet.tsx').then(({ EmbeddedWorkbook }) => ({ default: EmbeddedWorkbook })));

type Props = EditorAddress & { bridge: ViewsBridge; title: string; readOnly: boolean; fullScreen?: boolean; extra?: ReactNode };
type DocumentSnapshot = Extract<EditorSnapshot, { kind: 'Document' }>;
type Downloads = 'csv' | 'xlsx' | 'docx' | 'pdf' | 'md' | 'html';

function useEditorState({ bridge, id, node }: Props) {
  const [snapshot, setSnapshot] = useState<EditorSnapshot>();
  const [incoming, setIncoming] = useState<EditorSnapshot>();
  const [dirty, setDirty] = useState(false);
  const unsaved = useRef(false);
  const [error, report] = useState('');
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
    const refresh = () => void bridge.request({ type: 'editorOpen', id, node }).then((next) => {
      if (active) { show(next); report(''); }
    }, (problem: unknown) => { if (active) report(describeError(problem, 'Could not open the editor.')); });
    refresh();
    const stop = bridge.onChanged({ listener: refresh });
    const stopNotes = readBridge({ win: window })?.notes.onChanged({ listener: refresh });
    return () => { active = false; stop(); stopNotes?.(); };
  }, [bridge, id, node]);
  useEffect(() => {
    if (!busy && !dirty && incoming) reload();
  }, [busy, dirty, incoming]);
  return { snapshot, incoming, dirty, unsaved, markDirty, error, report, busy, setBusy, status, setStatus, working, revision, setSnapshot, setIncoming, reload };
}

function useEditor({ bridge, id, node, ...props }: Props) {
  const state = useEditorState({ bridge, id, node, ...props });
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
    const next = await bridge.request({ type: 'editorPatch', id, node, revision: state.revision.current, patch: change });
    state.revision.current = next.revision;
    state.setSnapshot(next);
    state.setIncoming((incoming) => incoming && incoming.revision > next.revision ? incoming : undefined);
    state.markDirty(false);
    state.setStatus(change.op === 'undo' ? 'Edit undone.' : change.op === 'accept' ? 'Suggestions accepted.' : next.pending ? 'Suggestion saved for review.' : 'Changes saved.');
    return next;
  });
  const selection = (selected: EditorSelection | null) => {
    if (state.dirty || !state.revision.current || props.readOnly) return;
    void bridge.request({ type: 'editorSelection', id, node, revision: state.revision.current, selection: selected }).catch(() => {});
  };
  const exportFile = (format: Downloads, sheet?: string) => run(async () => {
    const file = await invoke('office.export', { id, node, revision: state.revision.current, format, sheet });
    downloadOfficeFile(file);
    state.setStatus(`Exported ${file.name}.`);
  });
  return { ...state, patch, selection, exportFile };
}

type Controls = ReturnType<typeof useEditor>;
export type EditorControls = Pick<Controls, 'busy' | 'dirty' | 'markDirty' | 'patch' | 'exportFile' | 'incoming' | 'error'>;

function fileAsBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read the DOCX file.'));
    reader.readAsDataURL(file);
  });
}

function DocumentActions({ snapshot, editor, draft }: { snapshot: DocumentSnapshot; editor: Controls; draft: React.RefObject<string> }) {
  const t = useT();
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
        <MenuAction name="Import DOCX" run={() => file.current?.click()} />
        <MenuAction name="Export DOCX" run={() => void editor.exportFile('docx')} />
        <MenuAction name="Export PDF" run={() => void editor.exportFile('pdf')} />
        <MenuAction name="Export Markdown" run={() => void editor.exportFile('md')} />
        <MenuAction name="Export HTML" run={() => void editor.exportFile('html')} />
        <MenuAction name="Print preview" run={() => printDocument(file.current?.closest('section') ?? null)} />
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

function EditorGlyph({ name }: { name: string }) {
  return <Glyph name={name} size={16} />;
}

function isLibraryFileLink(href: string) {
  const route = viewerRoute(href);
  return route?.type === 'library' && href === libraryFileHref(route.id);
}

function openLibraryFileLink(event: React.MouseEvent<HTMLDivElement>) {
  const href = (event.target as Element).closest('a')?.getAttribute('href');
  if (!href || !isLibraryFileLink(href)) return;
  event.preventDefault();
  location.hash = href;
}

function EmbeddedDocument({ editor, snapshot, readOnly, draft, address }: { editor: Controls; snapshot: DocumentSnapshot; readOnly: boolean; draft: React.RefObject<string>; address: EditorAddress }) {
  const t = useT();
  const imageSource = useImageSource({ bridge: readBridge({ win: window })?.notes });
  const live = useRef<WordProcessorHandle>(null);
  useEffect(() => {
    if (readOnly) return;
    const available = () => !editor.working.current && !editor.incoming;
    return registerLiveDocument(address, {
      apply: (operation) => {
        const word = live.current;
        if (!word || !available()
          || (operation.type === 'update' && !word.update(operation.revision, operation.html))) return;
        const { html, revision, selection } = word.read();
        return { html, revision, storedRevision: editor.revision.current, dirty: editor.unsaved.current,
          selection: selection ? { ...selection, text: selection.text.slice(0, 40_000) } : undefined };
      },
      save: async ({ revision, storedRevision }) => {
        const changed = () => new Error('The document changed. Read the current revision and retry saving.');
        if (!live.current || !available() || storedRevision !== editor.revision.current) throw changed();
        const word = live.current.read();
        if ((revision ?? word.revision) !== word.revision) throw changed();
        if (!editor.unsaved.current && !snapshot.pending) return storedRevision;
        const next = await editor.patch(snapshot.pending ? { op: 'accept' } : { op: 'doc.edit', html: word.html });
        if (!next) throw changed();
        return next.revision;
      },
    });
  }, [address.id, address.node, readOnly, snapshot.revision, snapshot.pending, editor.incoming]);
  const activate = (selection?: EditorSelection | null) => {
    if (readOnly) return;
    if (selection === undefined) {
      focusAssistantDocument({ ...address, title: snapshot.title });
      return;
    }
    selectAssistantObject({ ...address, kind: 'doc', title: snapshot.title, text: selection?.text.slice(0, 4000) });
    editor.selection(selection);
  };
  return <div className="difm-embedded-document" data-suggested={snapshot.pending > 0} onFocusCapture={() => activate()}
    onClick={openLibraryFileLink}>
    <WordProcessor handle={live} allowLocalLink={isLibraryFileLink} html={snapshot.html} label={snapshot.title + t(' content')} imageSource={imageSource} Glyph={EditorGlyph}
      readOnly={readOnly || snapshot.pending > 0 || editor.busy}
      onSelection={activate} onChange={(html) => {
        draft.current = html;
        editor.markDirty(true);
      }} />
  </div>;
}

function HistoryActions({ snapshot, editor }: { snapshot: EditorSnapshot; editor: Controls }) {
  const t = useT();
  const blocked = editor.busy || editor.dirty || Boolean(editor.incoming);
  const undo = snapshot.pending > 0 ? 'Undo suggestion' : snapshot.latestEdit?.startsWith('AI ·') ? 'Undo AI edit' : 'Undo saved edit';
  return <div className="difm-editor-history" aria-label={t('Editor history')}>
    {snapshot.pending > 0 && <><span role="status">{snapshot.pending} {snapshot.pending === 1 ? t('suggestion') : t('suggestions')}</span>
      <button type="button" disabled={blocked} onClick={() => void editor.patch({ op: 'accept' })}>{t('Accept suggestions')}</button></>}
    {snapshot.canUndo && <IconButton label={undo} icon="arrow-go-back-line" disabled={blocked} onClick={() => void editor.patch({ op: 'undo' })} />}
    {editor.dirty && <span role="status">{t('Unsaved changes')}</span>}
  </div>;
}

function editorContext({ id, node, fullScreen }: Props, snapshot?: EditorSnapshot) {
  if (!snapshot) return;
  return pageEntity({ kind: snapshot.kind === 'Document' ? 'doc' : 'sheet',
    id, node, revision: snapshot.revision, title: snapshot.title,
  }, Boolean(fullScreen));
}

export default function EmbeddedEditor(props: Props) {
  const t = useT();
  const editor = useEditor(props);
  const { snapshot } = editor;
  const draft = useRef('');
  const { id, node, readOnly } = props;
  const kind = snapshot?.kind;
  const drop = useEditorFileDrop(props, editor);
  useEffect(() => {
    if (!snapshot || readOnly) return;
    const object = snapshot.kind === 'Document' ? 'doc' : 'sheet';
    if (!node) selectAssistantObject({ id, kind: object, title: snapshot.title });
    return () => clearAssistantObject(id, object, node);
  }, [id, node, kind, readOnly, snapshot?.title]);
  return <section className="difm-embedded-editor" {...editorContext(props, snapshot)} {...drop.handlers} data-office={props.fullScreen} aria-label={props.title}>
    <EditorHeader props={props} editor={editor} draft={draft} />
    <EditorDropStatus drop={drop} />
    <EditorNotices editor={editor} />
    {snapshot ? <EditorContent snapshot={snapshot} editor={editor} readOnly={props.readOnly || drop.busy} draft={draft} address={{ id, node }} />
      : !editor.error && <p role="status">{t('Opening editor…')}</p>}
  </section>;
}

function blocksFileDrop({ snapshot, busy, dirty, incoming }: Controls) {
  return !snapshot || busy || dirty || Boolean(incoming) || Boolean(snapshot.pending);
}

function useEditorFileDrop({ id, node, fullScreen, readOnly }: Props, editor: Controls) {
  const { snapshot } = editor;
  const library = fullScreen && !readOnly ? readBridge({ win: window })?.library : undefined;
  const kind = snapshot?.kind ?? 'Document';
  const drop = useOfficeDrop({ library, kind, target: snapshot && { id, node, revision: snapshot.revision },
    blocked: blocksFileDrop(editor) });
  return { ...drop, handlers: library ? drop.handlers : undefined, visible: Boolean(library && snapshot), kind };
}

function EditorDropStatus({ drop }: { drop: ReturnType<typeof useEditorFileDrop> }) {
  const t = useT();
  return <>
    {drop.visible && <FileDropHint label={t(drop.kind === 'Spreadsheet' ? sheetsDropLabel : docsDropLabel)} over={drop.over} busy={drop.busy} />}
    {drop.error && <p role="alert">{drop.error}</p>}
    {drop.status && <p role="status">{drop.status}</p>}
  </>;
}

function EditorNotices({ editor: { incoming, dirty, reload, error, status } }: { editor: Controls }) {
  const t = useT();
  return <>
    {incoming && dirty && <div role="status">{t('A newer revision is available.')} <button type="button" onClick={reload}>{t('Load latest and discard unsaved changes')}</button></div>}
    {error && <p role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
  </>;
}

function EditorContent({ snapshot, editor, readOnly, draft, address }: { snapshot: EditorSnapshot; editor: Controls; readOnly: boolean; draft: React.RefObject<string>; address: EditorAddress }) {
  const t = useT();
  return snapshot.kind === 'Document' ? <EmbeddedDocument editor={editor} snapshot={snapshot} readOnly={readOnly} draft={draft} address={address} />
    : <Suspense fallback={<p role="status">{t('Loading workbook controls…')}</p>}><EmbeddedWorkbook editor={editor} snapshot={snapshot} readOnly={readOnly} address={address} /></Suspense>;
}

function EditorHeader({ props, editor, draft }: { props: Props; editor: Controls; draft: React.RefObject<string> }) {
  const { snapshot } = editor;
  return <header><h3><Glyph name={snapshot?.kind === 'Spreadsheet' ? 'table-line' : 'file-text-line'} size={20} /> {snapshot?.title ?? props.title}</h3>
    {snapshot && !props.readOnly && <div className="difm-editor-file-actions">
      {props.extra}<HistoryActions snapshot={snapshot} editor={editor} />
      {snapshot.kind === 'Document' && <DocumentActions snapshot={snapshot} editor={editor} draft={draft} />}
    </div>}
  </header>;
}
