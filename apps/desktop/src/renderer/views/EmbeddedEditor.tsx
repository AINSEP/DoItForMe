import { useEffect, useRef, useState } from 'react';
import { WordProcessor } from '@difm/editor';
import '@difm/editor/style.css';
import type { EditorAddress, EditorDownload, EditorSelection, EditorSnapshot, EmbeddedPatch } from '../../contracts/embedded-editors.ts';
import type { ViewsBridge } from '../../contracts/views.ts';
import { readBridge } from '../bridge.ts';
import { useImageSource } from '../pages/notes/shared.ts';
import { EmbeddedSheet } from './EmbeddedSheet.tsx';
import { describeError } from './live-data.ts';
import './embedded-editors.css';

type Props = EditorAddress & { bridge: ViewsBridge; title: string; readOnly: boolean };
type DocumentSnapshot = Extract<EditorSnapshot, { kind: 'Document' }>;
type Downloads = 'csv' | 'xlsx' | 'docx' | 'pdf';

function download({ bytes, mime, name }: EditorDownload) {
  const url = URL.createObjectURL(new Blob([Uint8Array.from(bytes)], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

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
    if (next.revision <= revision.current) return;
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
  return { snapshot, incoming, dirty, markDirty, error, report, busy, setBusy, status, setStatus, working, revision, setSnapshot, setIncoming, reload };
}

function useEditor({ bridge, id, node, ...props }: Props) {
  const state = useEditorState({ bridge, id, node, ...props });
  const run = async (work: () => Promise<void>) => {
    if (state.working.current) return;
    state.working.current = true;
    state.setBusy(true);
    state.report('');
    state.setStatus('');
    try { await work(); }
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
    state.setStatus(change.op === 'undo' ? 'Edit undone.' : change.op === 'accept' ? 'Suggestions accepted.' : 'Changes saved.');
  });
  const selection = (selected: EditorSelection | null) => {
    if (state.dirty || !state.revision.current || props.readOnly) return;
    void bridge.request({ type: 'editorSelection', id, node, revision: state.revision.current, selection: selected }).catch(() => {});
  };
  const exportFile = (format: Downloads, sheet?: string) => run(async () => {
    const file = await bridge.request({ type: 'editorExport', id, node, revision: state.revision.current, format, sheet });
    download(file);
    state.setStatus(`Exported ${file.name}.`);
  });
  return { ...state, patch, selection, exportFile };
}

type Controls = ReturnType<typeof useEditor>;
export type EditorControls = Pick<Controls, 'busy' | 'dirty' | 'markDirty' | 'patch' | 'exportFile' | 'incoming'>;

function fileAsBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '');
    reader.onerror = () => reject(new Error('Could not read the DOCX file.'));
    reader.readAsDataURL(file);
  });
}

function DocumentActions({ snapshot, editor, draft }: { snapshot: DocumentSnapshot; editor: Controls; draft: React.RefObject<string> }) {
  const file = useRef<HTMLInputElement>(null);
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
  return <div className="difm-view-controls" aria-label="Document file actions">
    <button type="button" disabled={blocked || !editor.dirty} onClick={() => void editor.patch({ op: 'doc.edit', html: draft.current })}>Save document</button>
    <button type="button" disabled={exportDisabled} onClick={() => file.current?.click()}>Import DOCX</button>
    <input ref={file} type="file" hidden accept=".docx" aria-label="Choose DOCX" onChange={(event) => {
      importFile(event.currentTarget.files?.[0]); event.currentTarget.value = '';
    }} />
    <button type="button" disabled={exportDisabled} onClick={() => void editor.exportFile('docx')}>Export DOCX</button>
    <button type="button" disabled={exportDisabled} onClick={() => void editor.exportFile('pdf')}>Export PDF</button>
    <button type="button" disabled={exportDisabled} onClick={(event) => printDocument(event.currentTarget.closest('section'))}>Print</button>
  </div>;
}

function printDocument(section: HTMLElement | null) {
  const content = section?.querySelector('.tiptap');
  if (!content) return;
  const print = document.createElement('div');
  print.className = 'difm-document-print';
  print.append(content.cloneNode(true));
  document.body.append(print);
  window.addEventListener('afterprint', () => print.remove(), { once: true });
  window.print();
}

function EmbeddedDocument({ editor, snapshot, readOnly }: { editor: Controls; snapshot: DocumentSnapshot; readOnly: boolean }) {
  const imageSource = useImageSource({ bridge: readBridge({ win: window })?.notes });
  const draft = useRef(snapshot.html);
  return <>
    {!readOnly && <DocumentActions snapshot={snapshot} editor={editor} draft={draft} />}
    <div className="difm-embedded-document" data-suggested={snapshot.pending > 0}>
      <WordProcessor html={snapshot.html} label={snapshot.title + ' content'} imageSource={imageSource}
        readOnly={readOnly || snapshot.pending > 0 || editor.busy}
        onSelection={editor.selection} onChange={(html) => {
          draft.current = html;
          editor.markDirty(true);
        }} />
    </div>
  </>;
}

function HistoryActions({ snapshot, editor }: { snapshot: EditorSnapshot; editor: Controls }) {
  const blocked = editor.busy || editor.dirty || Boolean(editor.incoming);
  return <div className="difm-view-controls" aria-label="Editor history">
    {snapshot.pending > 0 && <><span role="status">{snapshot.pending} AI {snapshot.pending === 1 ? 'suggestion' : 'suggestions'}</span>
      <button type="button" disabled={blocked} onClick={() => void editor.patch({ op: 'accept' })}>Accept suggestions</button></>}
    <button type="button" disabled={blocked || !snapshot.canUndo} onClick={() => void editor.patch({ op: 'undo' })}>
      {snapshot.pending > 0 ? 'Undo suggestion' : snapshot.latestEdit?.startsWith('AI ·') ? 'Undo AI edit' : 'Undo saved edit'}
    </button>
    {editor.dirty && <span role="status">Unsaved changes</span>}
  </div>;
}

export default function EmbeddedEditor(props: Props) {
  const editor = useEditor(props);
  const { snapshot, error, incoming, status } = editor;
  return <section className="difm-embedded-editor" aria-label={props.title}>
    <header><h3>{props.title}</h3>{snapshot && !props.readOnly && <HistoryActions snapshot={snapshot} editor={editor} />}</header>
    {incoming && editor.dirty && <div role="status">A newer revision is available. <button type="button" onClick={editor.reload}>Load latest and discard unsaved changes</button></div>}
    {error && <p role="alert">{error}</p>}
    {status && <p role="status">{status}</p>}
    {snapshot ? <EditorContent snapshot={snapshot} editor={editor} readOnly={props.readOnly} /> : !error && <p role="status">Opening editor…</p>}
  </section>;
}

function EditorContent({ snapshot, editor, readOnly }: { snapshot: EditorSnapshot; editor: Controls; readOnly: boolean }) {
  return snapshot.kind === 'Document' ? <EmbeddedDocument editor={editor} snapshot={snapshot} readOnly={readOnly} />
    : <EmbeddedSheet editor={editor} snapshot={snapshot} readOnly={readOnly} />;
}
