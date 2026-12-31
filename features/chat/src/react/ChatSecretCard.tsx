import { recordFailureCopy, reportRendererFailure } from './failures.js';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { useT } from '@jini-ai/ui';
import type { ComponentProps, ComponentType } from 'react';
import type { ExtEventRenderProps } from '@jini-ai/chat/react';
import type { z } from 'zod';
import { secretCard, type secretAnswer, type secretCardQuery, type secretCardState } from '@difm/contracts';

type SecretInputProps = ComponentProps<'input'> & { label: string; toggleLabels: { show: string; hide: string } };
export type SecretCardUi = {
  useT: typeof useT;
  actions: () => {
    answer?: (input: z.infer<typeof secretAnswer>) => Promise<void>;
    status?: (input: z.infer<typeof secretCardQuery>) => Promise<z.infer<typeof secretCardState>>;
    openKeys?: () => Promise<unknown>;
  };
  VaultSecretInput: ComponentType<SecretInputProps>;
  noCaptureAttrs: ComponentProps<'input'>;
  saved: () => void;
};

const statusText = {
  saved: 'Credential saved.',
  closed: 'Credential request closed.',
  expired: 'This credential request expired or was stopped. Nothing was saved; ask the assistant to show it again.',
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

function ChatSecretForm({ id, description, fields = defaultFields, submitLabel, onAnswered, recheck, ui, useBox = useFieldBox }: Pending & { onAnswered?: () => void; recheck: () => void; ui: SecretCardUi; useBox?: typeof useFieldBox }) {
  const t = ui.useT();
  const { answer } = ui.actions();
  const fieldId = useId();
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const send: Send = (input) => {
    if (!answer || submitted) return;
    setSubmitted(true);
    setError('');
    void answer({ id, ...input }).then(() => { recheck(); onAnswered?.(); }).catch((error: unknown) => {
      recheck();
      setError(recordFailureCopy(error, 'This request has closed or a field is invalid.'));
      setSubmitted(false);
    });
  };
  const { box, submit, cancel, onKeyDown } = useBox(send);
  return <div ref={box} role="group" aria-label={t('Credential request')} className="difm-secret-form" onKeyDown={onKeyDown}>
    {description && <p>{t(description)}</p>}
    {fields.map(({ name, label, hint, required, masked, secret }, index) => {
      const id = `${fieldId}-${index}`;
      const input = { ...ui.noCaptureAttrs, id, name, maxLength: 8192, required, disabled: submitted, 'aria-describedby': hint ? id + '-hint' : undefined };
      return <div className="difm-secret-field" key={name}>
        <label htmlFor={id}>{t(label)}</label>
        {hint && <p id={id + '-hint'}>{t(hint)}</p>}
        {(masked ?? secret) !== false ? <ui.VaultSecretInput {...input} label={t(label)} toggleLabels={{ show: t('Show secret value'), hide: t('Hide secret value') }} /> : <input {...input} />}
      </div>;
    })}
    <div className="difm-mcp-actions">
      <button className="difm-button is-primary" type="button" disabled={submitted || !answer} onClick={submit}>{t(submitLabel ?? 'Save key')}</button>
      <button className="difm-button" type="button" disabled={submitted || !answer}
        onClick={cancel}>{t('Cancel')}</button>
    </div>
    {submitted && <p role="status">{t('Submitting…')}</p>}
    {error && <p role="alert">{t(error)}</p>}
  </div>;
}

function CredentialLinks({ ui }: { ui: SecretCardUi }) {
  const t = ui.useT();
  const { openKeys } = ui.actions();
  return <nav className="difm-mcp-actions" aria-label={t('Manage credentials')}>
    {openKeys && <button type="button" className="difm-button" onClick={() => { void openKeys().catch((error: unknown) => reportRendererFailure(error, 'Open API Keys')); }}>{t('Open API Keys')}</button>}
    <a href="/secrets">{t('Open Secrets')}</a>
  </nav>;
}

/** A reply that stopped streaming says nothing about its card, so ask the app whether it still takes an answer. */
function useCardState({ ui, id, stale }: { ui: SecretCardUi; id?: string; stale: boolean }) {
  const [read, setRead] = useState<{ id: string } & z.infer<typeof secretCardState>>();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!stale || !id) return;
    let current = true;
    const show = (status: z.infer<typeof secretCardState>['status']) => { if (current) setRead({ id, status }); };
    const query = ui.actions().status;
    if (!query) show('expired');
    else void query({ id }).then((state) => show(state.status)).catch((error: unknown) => {
      reportRendererFailure(error, 'Check credential card');
      show('expired');
    });
    return () => { current = false; };
  }, [ui, id, stale, revision]);
  return { checked: read && read.id === id ? read.status : undefined, recheck: () => setRevision((count) => count + 1) };
}

/** While the reply streams the card takes answers; afterwards the app's word counts, once it arrives. */
function waitingStatus({ runStreaming, checked, wasLive }: {
  runStreaming: boolean; checked?: z.infer<typeof secretCardState>['status']; wasLive: boolean;
}) {
  if (runStreaming) return 'pending';
  // Keeps a form that is already on screen, and what was typed into it, while the app is being asked.
  return checked ?? (wasLive ? 'pending' : undefined);
}

function useShownStatus({ ui, card, runStreaming }: {
  ui: SecretCardUi; card?: z.infer<typeof secretCard>; runStreaming: boolean;
}) {
  const waiting = card?.status === 'pending';
  const { checked, recheck } = useCardState({ ui, id: card?.id, stale: waiting && !runStreaming });
  const wasLive = useRef(false);
  if (waiting && runStreaming) wasLive.current = true;
  return { status: waiting ? waitingStatus({ runStreaming, checked, wasLive: wasLive.current }) : card?.status, recheck };
}

export function ChatSecretCard({ events, runStreaming, answered, onAnswered, ui, useStatus = useShownStatus }: ExtEventRenderProps & { ui: SecretCardUi; useStatus?: typeof useShownStatus }) {
  const t = ui.useT();
  const card = secretCard.safeParse(events.at(-1)).data;
  const { status, recheck } = useStatus({ ui, card, runStreaming });
  // Jini tracks answers per document. The outcome replaces the form that reported the click.
  useEffect(() => {
    if (status && status !== 'pending' && !answered) onAnswered?.();
  }, [status, answered, onAnswered]);
  useEffect(() => { if (status === 'saved') ui.saved(); }, [status, ui]);
  if (!card) return null;
  const title = card.title ?? secretCard.safeParse(events[0]).data?.title;
  return <div className="difm-card difm-secret-card" aria-label={t('Credential request')}>
    {title && <strong>{t(title)}</strong>}
    {card.status === 'pending' && status === 'pending'
      ? <ChatSecretForm ui={ui} key={card.id} {...card} onAnswered={onAnswered} recheck={recheck} />
      : status && status !== 'pending' && <><p role="status">{t(statusText[status])}</p><CredentialLinks ui={ui} /></>}
  </div>;
}
