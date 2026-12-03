import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { useT } from '@jini-ai/ui';
import type { ExtEventRenderProps } from '@jini-ai/chat/react';
import type { z } from 'zod';
import { secretCard, secretCardSavedEvent, type secretAnswer } from '../../contracts/secrets.ts';
import { readBridge } from '../bridge.ts';
import { noCaptureAttrs, VaultSecretInput } from './VaultSecretInput.tsx';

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

type Send = (input: Omit<z.infer<typeof secretAnswer>, 'id'>) => void;

/** Reads the card's fields without a <form>: a native submit is what makes browsers offer to save a password. */
function useFieldBox(send: Send) {
  const box = useRef<HTMLDivElement>(null);
  const inputs = () => [...box.current?.querySelectorAll<HTMLInputElement>('input[name]') ?? []];
  const clear = () => { for (const field of inputs()) field.value = ''; };
  const submit = () => {
    const fields = inputs();
    const invalid = fields.find((field) => !field.checkValidity());
    if (invalid) { invalid.reportValidity(); return; }
    const { token, ...extra } = Object.fromEntries(fields.map((field) => [field.name, field.value]));
    clear();
    send({ value: token ?? '', fields: extra });
  };
  const cancel = () => { clear(); send({ value: null }); };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Enter' || !(event.target instanceof HTMLInputElement)) return;
    event.preventDefault();
    submit();
  };
  return { box, submit, cancel, onKeyDown };
}

function ChatSecretForm({ id, description, fields = defaultFields, submitLabel, onAnswered }: Pending & { onAnswered?: () => void }) {
  const t = useT();
  const bridge = readBridge({ win: window })?.secrets;
  const fieldId = useId();
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const send: Send = (input) => {
    if (!bridge || submitted) return;
    setSubmitted(true);
    setError('');
    void bridge.answer({ id, ...input }).then(() => onAnswered?.()).catch(() => {
      setError('This request has closed or a field is invalid.');
      setSubmitted(false);
    });
  };
  const { box, submit, cancel, onKeyDown } = useFieldBox(send);
  return <div ref={box} role="group" aria-label={t('Credential request')} className="difm-secret-form" onKeyDown={onKeyDown}>
    {description && <p>{t(description)}</p>}
    {fields.map(({ name, label, hint, required, masked, secret }, index) => {
      const id = `${fieldId}-${index}`;
      const input = { ...noCaptureAttrs, id, name, maxLength: 8192, required, disabled: submitted, 'aria-describedby': hint ? id + '-hint' : undefined };
      return <div className="difm-secret-field" key={name}>
        <label htmlFor={id}>{t(label)}</label>
        {hint && <p id={id + '-hint'}>{t(hint)}</p>}
        {(masked ?? secret) !== false ? <VaultSecretInput {...input} label={t(label)} toggleLabels={{ show: t('Show secret value'), hide: t('Hide secret value') }} /> : <input {...input} />}
      </div>;
    })}
    <div className="difm-mcp-actions">
      <button className="difm-button is-primary" type="button" disabled={submitted || !bridge} onClick={submit}>{t(submitLabel ?? 'Save key')}</button>
      <button className="difm-button" type="button" disabled={submitted || !bridge}
        onClick={cancel}>{t('Cancel')}</button>
    </div>
    {submitted && <p role="status">{t('Submitting…')}</p>}
    {error && <p role="alert">{t(error)}</p>}
  </div>;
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
