import { operationError } from '@difm/contracts';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { MessageDraftView, MessagingChannelView } from '@difm/contracts';
import type { MessageDraftControls, MessagingUi } from '../ports.ts';
import { unavailable } from './messaging-error.ts';

export function useMessageDrafts(controls: MessageDraftControls) {
  const [drafts, setDrafts] = useState<MessageDraftView[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(() => controls.list().then((value) => { setDrafts(value.drafts); })
    .catch((error: unknown) => { setError(operationError({ error, fallback: unavailable })); }), [controls]);
  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 5_000);
    return () => window.clearInterval(timer);
  }, [refresh]);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try { await work(); return true; }
    catch (error) { setError(operationError({ error, fallback: unavailable })); return false; }
    finally { await refresh(); setBusy(false); }
  };
  return { drafts, error, busy,
    save: (input: { id: string; revision: number; text: string }) => run(() => controls.edit(input)),
    cancel: (input: { id: string; revision: number }) => run(() => controls.cancel(input)) };
}

type Actions = Pick<ReturnType<MessagingUi['useMessageDrafts']>, 'busy' | 'save' | 'cancel'>;

function DraftEditor({ ui, draft, busy, save, close }: { ui: MessagingUi; draft: MessageDraftView; close: () => void } & Actions) {
  const t = ui.useT();
  const [text, setText] = useState(draft.text);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void save({ id: draft.id, revision: draft.revision, text }).then((saved) => { if (saved) close(); });
  };
  return <form className="difm-messaging-settings" onSubmit={submit}>
    <textarea aria-label={t('Draft text')} value={text} maxLength={512} rows={3} required disabled={busy} onChange={(event) => setText(event.target.value)} />
    <div className="difm-page-actions">
      <button className="difm-button is-primary" type="submit" disabled={busy || !text.trim()}>{t('Save draft')}</button>
      <button className="difm-button" type="button" disabled={busy} onClick={close}>{t('Close editor')}</button>
    </div>
  </form>;
}

function DraftRow({ ui, draft, channel, ...actions }: { ui: MessagingUi; draft: MessageDraftView; channel: string } & Actions) {
  const t = ui.useT();
  const [editing, setEditing] = useState(false);
  const { busy, cancel } = actions;
  return <li className="difm-messaging-settings">
    <p>{channel}{draft.files.length > 0 && ` · ${draft.files.map((file) => file.name).join(', ')}`}</p>
    {draft.state === 'unknown' && <p role="status">{t('This message may have been delivered. Check the chat before writing it again.')}</p>}
    {draft.state === 'sending' && <p role="status">{t('Sending…')}</p>}
    {editing && draft.state === 'draft' ? <DraftEditor ui={ui} draft={draft} close={() => setEditing(false)} {...actions} /> : <p className="difm-message-draft-text">{draft.text}</p>}
    <div className="difm-page-actions">
      {draft.state === 'draft' && !editing && <button className="difm-button" type="button" disabled={busy} onClick={() => setEditing(true)}>{t('Edit draft')}</button>}
      {draft.state !== 'sending' && <button className="difm-button" type="button" disabled={busy} onClick={() => void cancel({ id: draft.id, revision: draft.revision })}>{t('Discard draft')}</button>}
    </div>
  </li>;
}

export function MessageDrafts({ ui, controls, channels }: { ui: MessagingUi; controls: MessageDraftControls; channels: MessagingChannelView[] }) {
  const t = ui.useT();
  const pluginText = ui.usePluginText();
  const { drafts, error, ...actions } = ui.useMessageDrafts(controls);
  const open = drafts.filter(({ state }) => state !== 'sent' && state !== 'cancelled');
  if (open.length === 0 && !error) return null;
  return <section className="difm-messaging-settings">
    <h3>{t('Message drafts')}</h3>
    <p>{t('Ask the assistant to send a draft. You approve it on a card first.')}</p>
    {error && <p role="alert">{pluginText(error)}</p>}
    {open.length > 0 && <ul className="difm-message-drafts">
      {open.map((draft) => <DraftRow key={draft.id} ui={ui} draft={draft} {...actions}
        channel={pluginText(channels.find(({ id }) => id === draft.channel)?.name ?? draft.channel)} />)}
    </ul>}
  </section>;
}
