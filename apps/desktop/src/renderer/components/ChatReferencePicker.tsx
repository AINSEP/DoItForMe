import { useEffect, useState } from 'react';
import { useT } from '@jini-ai/ui';
import { maxChatFiles, type ChatFilesBridge, type ChatReference } from '../../contracts/chat-files.ts';
import { libraryReference } from '../../contracts/library.ts';
import { invoke, readBridge } from '../bridge.ts';
import { notesError } from '../shared/notes.ts';
import { DialogForm, WorkspaceDialog } from '../shared/WorkspaceDialog.tsx';

async function findReferences(query: string): Promise<ChatReference[]> {
  const bridge = readBridge({ win: window });
  const [files, notes] = await Promise.all([
    bridge?.library?.request({ type: 'list', filter: { query, limit: 40 } }),
    bridge?.notes?.search({ query }),
  ]);
  return [
    ...(files?.items.map((item) => ({ reference: libraryReference(item), name: item.name, kind: item.kind })) ?? []),
    ...(notes?.notes.map(({ id, title }) => ({ reference: `NOTE:${id}`, name: title, kind: 'note' })) ?? []),
  ];
}

function useReferenceResults(query: string) {
  const [result, setResult] = useState<{ query: string; rows?: ChatReference[]; error?: string }>();
  useEffect(() => {
    let current = true;
    void findReferences(query).then(
      (rows) => { if (current) setResult({ query, rows }); },
      (error: unknown) => { if (current) setResult({ query, error: notesError({ error }) }); },
    );
    return () => { current = false; };
  }, [query]);
  return result?.query === query ? result : undefined;
}

function useReferenceDraft({ bridge, conversationId, close }: PickerProps) {
  const [selected, setSelected] = useState<ChatReference[]>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void bridge.references({ conversationId }).then(
      (items) => { if (current) setSelected(items); },
      (error: unknown) => { if (current) setError(notesError({ error })); },
    );
    return () => { current = false; };
  }, [bridge, conversationId]);
  const toggle = (item: ChatReference, checked: boolean) => setSelected((items) => items && (checked
    ? [...items, item] : items.filter(({ reference }) => reference !== item.reference)));
  async function save() {
    if (!selected || saving) return;
    setSaving(true);
    setError('');
    try {
      await invoke('chat.saveReferences', { conversationId, references: selected.map(({ reference }) => reference) });
      close();
    } catch (error) {
      setError(notesError({ error }));
      setSaving(false);
    }
  }
  return { selected, saving, error, toggle, save };
}

type PickerProps = { bridge: ChatFilesBridge; conversationId: string; close: () => void };

function ReferenceChoices({ rows, draft }: { rows: ChatReference[]; draft: ReturnType<typeof useReferenceDraft> }) {
  const t = useT();
  const { selected, saving, toggle } = draft;
  if (!selected) return null;
  const choices = new Map([...selected, ...rows].map((item) => [item.reference, item]));
  if (choices.size === 0) return <p role="status">{t('No matching references.')}</p>;
  const active = new Set(selected.map(({ reference }) => reference));
  const images = selected.filter(({ kind }) => kind === 'image').length;
  return <fieldset disabled={saving} className="difm-reference-choices">
    <legend>{t('Library files and notes')}</legend>
    {[...choices.values()].map((item) => <label key={item.reference}>
      <input type="checkbox" checked={active.has(item.reference)} onChange={(event) => toggle(item, event.target.checked)}
        disabled={!active.has(item.reference) && (selected.length >= maxChatFiles || (item.kind === 'image' && images >= 6))} />
      <span>{item.name} <small>· {t(item.kind === 'note' ? 'Note' : 'Library file')}</small></span>
    </label>)}
  </fieldset>;
}

export function ChatReferencePicker(props: PickerProps) {
  const t = useT();
  const [query, setQuery] = useState('');
  const result = useReferenceResults(query.trim());
  const draft = useReferenceDraft(props);
  const error = draft.error || result?.error;
  return <WorkspaceDialog title={t('References for this chat')} size="small" pending={draft.saving} onClose={props.close}>
    <DialogForm onSubmit={(event) => { event.preventDefault(); void draft.save(); }} actions={<>
      <button type="button" className="difm-button" onClick={props.close} disabled={draft.saving}>{t('Cancel')}</button>
      <button type="submit" className="difm-button is-primary" disabled={!draft.selected || draft.saving}>{t('Save references')}</button>
    </>}>
      <div className="difm-reference-form">
        <p>{t('Give this conversation access to selected files and notes. Edit the selection here at any time.')}</p>
        <label>{t('Search files and notes')}<input type="search" value={query} maxLength={240} data-jini-autofocus
          onChange={(event) => setQuery(event.target.value)} /></label>
        {!result && <p role="status">{t('Loading references…')}</p>}
        <ReferenceChoices rows={result?.rows ?? []} draft={draft} />
        {error && <p role="alert">{t(error)}</p>}
      </div>
    </DialogForm>
  </WorkspaceDialog>;
}
