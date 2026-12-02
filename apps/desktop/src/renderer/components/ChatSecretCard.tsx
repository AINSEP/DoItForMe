import { useEffect, useId, useState, type FormEvent } from 'react';
import { useT } from '@jini-ai/ui';
import { SecretInput } from '@jini-ai/ui-kit/react';
import type { ExtEventRenderProps } from '@jini-ai/chat/react';
import type { z } from 'zod';
import { secretCard, secretCardSavedEvent, type secretAnswer } from '../../contracts/secrets.ts';
import { readBridge } from '../bridge.ts';

const status = {
  saved: 'Credential saved.',
  closed: 'Credential request closed.',
  failed: 'Could not save the credential. Check the value and vault settings.',
};

export function secretCardSlot({ data }: { data: unknown }) {
  return secretCard.safeParse(data).data?.id;
}

const defaultFields = [{ name: 'token', label: 'API key', required: true, masked: true }];
type Pending = Extract<z.infer<typeof secretCard>, { status: 'pending' }>;

function ChatSecretForm({ id, description, fields = defaultFields, submitLabel, onAnswered }: Pending & { onAnswered?: () => void }) {
  const t = useT();
  const bridge = readBridge({ win: window })?.secrets;
  const fieldId = useId();
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const send = (input: Omit<z.infer<typeof secretAnswer>, 'id'>) => {
    if (!bridge || submitted) return;
    setSubmitted(true);
    setError('');
    void bridge.answer({ id, ...input }).then(() => onAnswered?.()).catch(() => {
      setError('This request has closed or a field is invalid.');
      setSubmitted(false);
    });
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const { token, ...extra } = Object.fromEntries([...new FormData(form)].map(([name, value]) => [name, String(value)]));
    send({ value: token ?? '', fields: extra });
    form.reset();
  };
  return <form className="difm-secret-form" onSubmit={submit}>
    {description && <p>{t(description)}</p>}
    {fields.map(({ name, label, hint, required, masked, secret }, index) => {
      const id = `${fieldId}-${index}`;
      const input = { id, name, autoComplete: 'off', maxLength: 8192, required, disabled: submitted, 'aria-describedby': hint ? id + '-hint' : undefined };
      return <div className="difm-secret-field" key={name}>
        <label htmlFor={id}>{t(label)}</label>
        {hint && <p id={id + '-hint'}>{t(hint)}</p>}
        {(masked ?? secret) !== false ? <SecretInput {...input} label={t(label)} toggleLabels={{ show: t('Show secret value'), hide: t('Hide secret value') }} /> : <input {...input} />}
      </div>;
    })}
    <div className="difm-mcp-actions">
      <button className="difm-button is-primary" type="submit" disabled={submitted || !bridge}>{t(submitLabel ?? 'Save key')}</button>
      <button className="difm-button" type="button" disabled={submitted || !bridge}
        onClick={(event) => { event.currentTarget.form?.reset(); send({ value: null }); }}>{t('Cancel')}</button>
    </div>
    {submitted && <p role="status">{t('Submitting…')}</p>}
    {error && <p role="alert">{t(error)}</p>}
  </form>;
}

function CredentialLinks() {
  const t = useT();
  const keys = readBridge({ win: window })?.apiKeys;
  return <nav className="difm-mcp-actions" aria-label={t('Manage credentials')}>
    {keys && <button type="button" className="difm-button" onClick={() => { void keys.open().catch(() => {}); }}>{t('Open API Keys')}</button>}
    <a href="#/secrets">{t('Open Secrets')}</a>
  </nav>;
}

export function ChatSecretCard({ events, runStreaming, onAnswered }: ExtEventRenderProps) {
  const t = useT();
  const card = secretCard.safeParse(events.at(-1)).data;
  const saved = card?.status === 'saved';
  useEffect(() => { if (saved) window.dispatchEvent(new Event(secretCardSavedEvent)); }, [saved]);
  if (!card) return null;
  const title = card.title ?? secretCard.safeParse(events[0]).data?.title;
  const pending = card.status === 'pending' && runStreaming;
  return <div className="difm-card difm-secret-card" aria-label={t('Credential request')}>
    {title && <strong>{t(title)}</strong>}
    {pending
      ? <ChatSecretForm key={card.id} {...card} onAnswered={onAnswered} />
      : <><p role="status">{t(card.status === 'pending' ? status.closed : status[card.status])}</p><CredentialLinks /></>}
  </div>;
}
