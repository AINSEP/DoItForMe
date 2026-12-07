import { useT } from '@jini-ai/ui';
import { Glyph } from '../../shared/IconButton.tsx';
import { useState } from 'react';
import { RichTextEditor } from '@difm/editor';
import type { NotesBridge } from '../../../contracts/notes.ts';
import type { TaskArtifact } from '../../../contracts/tasks.ts';
import { notesError, useImageSource } from '../../shared/notes.ts';
import '@difm/editor/style.css';
import './notes.css';

export default function TaskArtifactDraft({ artifact, bridge, close }: { artifact: TaskArtifact; bridge: NotesBridge; close(): void }) {
  const t = useT();
  const [body, setBody] = useState(artifact.content);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const imageSource = useImageSource({ bridge });
  const save = async () => {
    setBusy(true);
    setError('');
    try { await bridge.editTaskDraft({ id: artifact.id, expected: artifact.content, content: body }); close(); }
    catch (error) { setError(notesError({ error })); }
    finally { setBusy(false); }
  };
  return <div className="difm-note-editor">
    <RichTextEditor translate={t} icon={Glyph} label={t(artifact.kind)} initialMarkdown={artifact.content} onChange={({ markdown }) => setBody(markdown)} imageSource={imageSource} />
    <div className="difm-page-actions">
      <button type="button" className="difm-button is-primary" disabled={busy || !body.trim() || body === artifact.content} onClick={() => void save()}><Glyph name="save-line" />{t('Save draft')}</button>
      <button type="button" className="difm-button" disabled={busy} onClick={close}>{t('Cancel')}</button>
    </div>
    {error && <p role="alert">{t(error)}</p>}
  </div>;
}
