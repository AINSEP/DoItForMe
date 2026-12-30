import { operationError } from '@difm/contracts';
import { useState, type FormEvent } from 'react';
import type { ChartNotes } from '@difm/contracts';
import type { PlaygroundUi } from './ports.ts';
import { viewFailureCopy } from '../../core/errors.ts';

const text = (data: FormData, name: string) => String(data.get(name) ?? '').trim();

/** Name, description and notes for a saved chart. They are what search, and the assistant, look through later. */
export function ChartNotesDialog({ ui, title, initial, submitLabel, submit, close }: {
  ui: PlaygroundUi; title: string; initial: ChartNotes; submitLabel: string;
  submit: (notes: ChartNotes) => Promise<void>; close: () => void;
}) {
  const { t, WorkspaceDialog, DialogForm } = ui;
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setFailed('');
    try {
      await submit({ name: text(data, 'name'), description: text(data, 'description') || undefined, notes: text(data, 'notes') || undefined });
      close();
    } catch (error) { setFailed(operationError({ error, fallback: viewFailureCopy.chartSave })); setBusy(false); }
  }
  return <WorkspaceDialog title={title} size="small" onClose={close}>
    <DialogForm onSubmit={(event) => void save(event)} actions={<>
      <button type="button" className="difm-button" onClick={close} disabled={busy}>{t('Cancel')}</button>
      <button type="submit" className="difm-button is-primary" disabled={busy}>{submitLabel}</button>
    </>}>
      <fieldset className="difm-playground-notes" disabled={busy}>
        <label>{t('Name')}<input name="name" defaultValue={initial.name} maxLength={120} required autoFocus /></label>
        <label>{t('Description')}<textarea name="description" defaultValue={initial.description} maxLength={500} rows={2} /></label>
        <label>{t('Notes')}<textarea name="notes" defaultValue={initial.notes} maxLength={4000} rows={5} /></label>
        <small>{t('Search looks through the name, description and notes.')}</small>
      </fieldset>
      {failed && <p className="difm-playground-error" role="alert">{t(failed)}</p>}
    </DialogForm>
  </WorkspaceDialog>;
}
