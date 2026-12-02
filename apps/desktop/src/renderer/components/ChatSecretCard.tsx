import { useT } from '@jini-ai/ui';
import { useId, useState, type FormEvent } from 'react';
import { SecretInput } from './SecretInput.tsx';
import type { ExtEventRenderProps } from '@jini-ai/chat/react';
import { secretCard } from '../../contracts/secrets.ts';
import { readBridge } from '../bridge.ts';

const status = {
  saved: 'Key saved.',
  closed: 'Credential request closed.',
  failed: 'Could not save the key. Check the value and vault settings.',
};

export function secretCardSlot({ data }: { data: unknown }) {
  return secretCard.safeParse(data).data?.id;
}

function ChatSecretForm({ id, title, description, onAnswered }: {
  id: string; title: string; description: string; onAnswered?: () => void;
}) {
  const t = useT();
  const bridge = readBridge({ win: window })?.secrets;
  const fieldId = useId();
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const send = ({ value }: { value: string | null }) => {
    if (!bridge || submitted) return;
    setSubmitted(true);
    setError('');
    void bridge.answer({ id, value }).then(() => onAnswered?.()).catch(() => {
      setError('This request has closed or the key is invalid.');
      setSubmitted(false);
    });
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    send({ value: String(new FormData(form).get('token') ?? '') });
    form.reset();
  };
  return <form className="difm-secret-form" onSubmit={submit}>
    <strong>{title}</strong>
    <p>{description}</p>
    <label htmlFor={fieldId}>{t('API key')}</label>
    <SecretInput id={fieldId} label={t('API key')} autoComplete="off" name="token" maxLength={8192} required disabled={submitted} />
    <div className="difm-mcp-actions">
      <button className="difm-button is-primary" type="submit" disabled={submitted || !bridge}>{t('Save key')}</button>
      <button className="difm-button" type="button" disabled={submitted || !bridge}
        onClick={(event) => { event.currentTarget.form?.reset(); send({ value: null }); }}>{t('Cancel')}</button>
    </div>
    {submitted && <p role="status">{t('Submitting…')}</p>}
    {error && <p role="alert">{t(error)}</p>}
  </form>;
}

export function ChatSecretCard({ events, runStreaming, onAnswered }: ExtEventRenderProps) {
  const t = useT();
  const parsed = secretCard.safeParse(events.at(-1));
  if (!parsed.success) return null;
  const card = parsed.data;
  return <div className="difm-card difm-secret-card" aria-label={t('MCP credential request')}>
    {card.status === 'pending' && runStreaming
      ? <ChatSecretForm key={card.id} {...card} onAnswered={onAnswered} />
      : <p role="status">{t(card.status === 'pending' ? status.closed : status[card.status])}</p>}
  </div>;
}
