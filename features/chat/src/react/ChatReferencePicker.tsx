import { operationError } from '@difm/contracts';
import { useEffect, useState } from 'react';
import type { useT } from '@jini-ai/ui';
import { maxChatFiles, type ChatFilesBridge, type ChatReference } from '@difm/contracts';

export type ReferenceUi = {
  useT: typeof useT;
  find: (query: string) => Promise<ChatReference[]>;
  save: (input: { conversationId: string; references: string[] }) => Promise<unknown>;
  DialogForm: React.ComponentType<{ onSubmit: React.FormEventHandler<HTMLFormElement>; actions: React.ReactNode; children: React.ReactNode }>;
  WorkspaceDialog: React.ComponentType<{ title: string; size: 'small'; pending: boolean; onClose: () => void; children: React.ReactNode }>;
};

function useReferenceResults(query: string, ui: ReferenceUi) {
  const [result, setResult] = useState<{ query: string; rows?: ChatReference[]; error?: string }>();
  useEffect(() => {
    let current = true;
    void ui.find(query).then(
      (rows) => { if (current) setResult({ query, rows }); },
      (error: unknown) => { if (current) setResult({ query, error: operationError({ error, fallback: 'The operation could not finish.' }) }); },
    );
    return () => { current = false; };
  }, [query, ui]);
  return result?.query === query ? result : undefined;
}

function useReferenceDraft({ bridge, conversationId, close, ui }: PickerProps) {
  const [selected, setSelected] = useState<ChatReference[]>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void bridge.references({ conversationId }).then(
      (items) => { if (current) setSelected(items); },
      (error: unknown) => { if (current) setError(operationError({ error, fallback: 'The operation could not finish.' })); },
    );
    return () => { current = false; };
  }, [bridge, conversationId, ui]);
  const toggle = (item: ChatReference, checked: boolean) => setSelected((items) => items && (checked
    ? [...items, item] : items.filter(({ reference }) => reference !== item.reference)));
  async function save() {
    if (!selected || saving) return;
    setSaving(true);
    setError('');
    try {
      await ui.save({ conversationId, references: selected.map(({ reference }) => reference) });
      close();
    } catch (error) {
      setError(operationError({ error, fallback: 'The operation could not finish.' }));
      setSaving(false);
    }
  }
  return { selected, saving, error, toggle, save };
}

type PickerProps = { ui: ReferenceUi; bridge: ChatFilesBridge; conversationId: string; close: () => void };

function ReferenceChoices({ rows, draft, ui }: { ui: ReferenceUi; rows: ChatReference[]; draft: ReturnType<typeof useReferenceDraft> }) {
  const t = ui.useT();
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

export function ChatReferencePicker({ useResults = useReferenceResults, useDraft = useReferenceDraft, ...props }: PickerProps & { useResults?: typeof useReferenceResults; useDraft?: typeof useReferenceDraft }) {
  const { ui, ui: { WorkspaceDialog, DialogForm } } = props;
  const t = ui.useT();
  const [query, setQuery] = useState('');
  const result = useResults(query.trim(), ui);
  const draft = useDraft(props);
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
        <ReferenceChoices ui={ui} rows={result?.rows ?? []} draft={draft} />
        {error && <p role="alert">{t(error)}</p>}
      </div>
    </DialogForm>
  </WorkspaceDialog>;
}
