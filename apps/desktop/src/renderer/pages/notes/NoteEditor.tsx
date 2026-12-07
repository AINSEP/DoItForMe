import { pageEntity } from '../../../features/first-call/renderer/index.ts';
import { useT } from '@jini-ai/ui';
import { Glyph, IconButton } from '../../shared/IconButton.tsx';
import { WorkspaceConfirmation } from '../../shared/WorkspaceDialog.tsx';
import { useRef, useState } from 'react';
import { RichTextEditor } from '@difm/editor';
import type { Note, NoteDraft, NoteLink } from '@difm/notes';
import type { NotesBridge, NotesMutation } from '../../../contracts/notes.ts';
import { Backlinks } from './Backlinks.tsx';
import { NoteLinks } from './NoteLinks.tsx';
import { copySource, type CopySourceOutcome, linkHref, notesError, useImageSource } from '../../shared/notes.ts';
import '@difm/editor/style.css';

type EditorProps = { bridge: NotesBridge; note?: Note; initial?: NoteDraft; onSaved(input: Note, state: { dirty: boolean }): void; onRemoved(): void; onEdit?(): void };

const empty: NoteDraft = { title: '', body: '', tags: [], links: [] };

function buildMutation({ draft, note, remove }: { draft: NoteDraft; note?: Note; remove: boolean }): NotesMutation {
  if (!note) return { ...draft, operation: 'create' };
  const { id, revision } = note;
  return remove ? { operation: 'remove', id, revision } : { ...draft, operation: 'update', id, revision };
}

function useNoteDraft({ bridge, note, initial, onSaved, onRemoved, onEdit }: EditorProps) {
  const seed = note ?? initial ?? empty;
  const [title, setTitle] = useState(seed.title);
  const [body, setBody] = useState(seed.body);
  const [tags, setTags] = useState(seed.tags.join(', '));
  const [links, setLinks] = useState<NoteLink[]>(seed.links);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | CopySourceOutcome>('');
  const draftVersion = useRef(0);
  const edit = () => { draftVersion.current++; onEdit?.(); };
  const save = async ({ remove = false }: { remove?: boolean }) => {
    const submittedVersion = draftVersion.current;
    onEdit?.();
    setBusy(true);
    setStatus('');
    const draft = { title, body, tags: tags.split(',').map((tag) => tag.trim()).filter(Boolean), links };
    try {
      const saved = await bridge.mutate(buildMutation({ draft, note, remove }));
      if (saved) { onSaved(saved, { dirty: draftVersion.current !== submittedVersion }); setStatus('Note saved.'); }
      else onRemoved();
    } catch (error) { setStatus(notesError({ error })); }
    finally { setBusy(false); }
  };
  return { title, setTitle, body, setBody, tags, setTags, links, setLinks, busy, status, setStatus, edit, save };
}

function NoteActions({ view, note }: { view: ReturnType<typeof useNoteDraft>; note?: Note }) {
  const t = useT();
  const [confirm, setConfirm] = useState(false);
  return <div className="difm-page-actions">
    <button type="submit" className="difm-button is-primary" disabled={view.busy || !view.title.trim()}><Glyph name="save-line" />{t('Save note')}</button>
    {note && <IconButton label={t('Copy chat reference')} icon="file-copy-line" onClick={() => {
      void copySource({ source: { kind: 'note', id: note.id } }).then(view.setStatus);
    }} />}
    {note && <button className="difm-button" type="button" disabled={view.busy} onClick={() => setConfirm(true)}>
      <Glyph name="delete-bin-line" />{t('Move to Trash')}</button>}
    {note && confirm && <WorkspaceConfirmation title={t('Move note to Trash?')} confirmLabel={t('Confirm move to Trash')}
      cancelLabel={t('Keep note')} tone="danger" pending={view.busy}
      body={<p>{t('Move “{title}” to Trash?', { title: note.title })}</p>}
      onCancel={() => setConfirm(false)} onConfirm={async () => { await view.save({ remove: true }); setConfirm(false); }} />}
  </div>;
}

function noteContext(note?: Note) {
  return note && pageEntity({ kind: 'note', id: note.id, title: note.title, revision: note.revision }, true);
}

export function NoteEditor(props: EditorProps) {
  const t = useT();
  const { bridge, note, initial } = props;
  const view = useNoteDraft(props);
  const imageSource = useImageSource({ bridge });
  return <form className="difm-card difm-note-editor" {...noteContext(props.note)} onSubmit={(event) => { event.preventDefault(); void view.save({}); }}>
    <div className="difm-note-fields">
      <label>{t('Title')}<input value={view.title} maxLength={160} onChange={(event) => { view.edit(); view.setTitle(event.target.value); }} /></label>
      <label>{t('Tags')}<input placeholder={t('Separate tags with commas')} value={view.tags} onChange={(event) => { view.edit(); view.setTags(event.target.value); }} /></label>
    </div>
    <RichTextEditor translate={t} icon={Glyph} label={t('Document content')} initialMarkdown={note?.body ?? initial?.body ?? ''} onChange={({ markdown }) => { view.edit(); view.setBody(markdown); }} imageSource={imageSource} />
    <NoteLinks bridge={bridge} links={view.links} exclude={note?.id} onChange={({ links }) => { view.edit(); view.setLinks(links); }} />
    <NoteActions note={note} view={view} />
    {view.status && <p role="status">{typeof view.status === 'string' ? t(view.status)
      : t(view.status.copied ? 'Reference copied. Paste it into your chat message.' : 'Paste this reference into chat: {reference}',
        { reference: view.status.reference })}</p>}
    {note && <Backlinks bridge={bridge} link={{ kind: 'note', id: note.id }} />}
  </form>;
}

export function openSavedNote({ id }: { id: string }) {
  location.hash = linkHref({ kind: 'note', id });
}
