import { useId, useState, type FormEvent } from 'react';
import { apiKeyFormatWarning } from '@jini-ai/ui';
import type { ApiKeyRow } from '@difm/contracts';
import type { ApiKeyProvider } from '../../core/api-key-providers.ts';
import { keyText, type KeyText } from '../../core/api-keys-i18n.ts';
import { VaultSecretInput } from '../VaultSecretInput.tsx';
import { describeFailure } from '../failure.ts';
import { connectProblem } from './key-feedback.ts';
import type { ApiKeyActions, ApiKeyUi, KeyTranslate } from './ports.ts';

export type KeyRun = (work: () => Promise<unknown>, error: KeyText) => void;

export function KeyInput({ id, label, disabled, onBlur, autoFocus, t }: {
  id: string; label: string; disabled: boolean; t: KeyTranslate; autoFocus?: boolean; onBlur?: (value: string) => void;
}) {
  return <div className="difm-key-field">
    <label htmlFor={id}>{t(label)}</label>
    <VaultSecretInput id={id} label={t(label)} name="value" placeholder={t(keyText.paste)}
      autoComplete="new-password" autoCapitalize="none" maxLength={8192} required disabled={disabled} autoFocus={autoFocus}
      toggleLabels={{ show: t('Show secret value'), hide: t('Hide secret value') }}
      onBlur={onBlur && ((event) => onBlur(event.currentTarget.value))} />
  </div>;
}

function advisory(id: string, value: string, providers: readonly ApiKeyProvider[]) {
  const preset = providers.find((candidate) => id === `provider:${candidate.id}`);
  if (!preset || !value.trim()) return;
  const warning = apiKeyFormatWarning({ preset, config: { protocol: preset.protocol, providerId: preset.id,
    apiKey: value, baseUrl: preset.baseUrl, model: '' } }, { presets: providers });
  if (!warning) return;
  return { key: warning.vars['vendor'] ? keyText.foreign : keyText.short, vars: warning.vars };
}

function KeyForm({ row, disabled, save, cancel, ui }: {
  row: ApiKeyRow; disabled: boolean; ui: ApiKeyUi; save: (value: string, fields: Record<string, string>) => void; cancel: () => void;
}) {
  const t = ui.useT();
  const pluginText = ui.usePluginText(row.plugin?.i18n);
  const fieldId = useId();
  const [warning, setWarning] = useState<ReturnType<typeof advisory>>();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const fields = Object.fromEntries(row.fields?.map(({ name }) => [name, String(values.get(`field:${name}`) ?? '')]) ?? []);
    const value = String(values.get('value') ?? '');
    form.reset();
    setWarning(undefined);
    save(value, fields);
  };
  return <form className="difm-key-form" onSubmit={submit}>
    {row.fields?.map(({ name, label, hint, required }, index) => <label className="difm-key-field" key={name}>
      {pluginText(label)}
      <input name={`field:${name}`} maxLength={8192} required={required} disabled={disabled} autoFocus={index === 0} autoComplete="off" />
      {hint && <small>{pluginText(hint)}</small>}
    </label>)}
    <KeyInput id={fieldId} t={t} label={row.keyLabel ? pluginText(row.keyLabel) : t(keyText.value)} disabled={disabled} autoFocus={!row.fields?.length}
      onBlur={(value) => setWarning(advisory(row.id, value, ui.providers))} />
    {warning && <p className="difm-key-feedback" role="status">{t(warning.key, warning.vars)}</p>}
    <div className="difm-key-actions">
      <button type="submit" className="difm-button is-primary" disabled={disabled}>{t(keyText.save)}</button>
      <button type="button" className="difm-button" onClick={cancel} disabled={disabled}>{t(keyText.cancel)}</button>
    </div>
  </form>;
}

type OpenLink = (input: { url: string }) => Promise<void>;

function CredentialHelp({ row, openLink, ui }: { row: ApiKeyRow; openLink?: OpenLink; ui: ApiKeyUi }) {
  const t = ui.useT();
  const pluginText = ui.usePluginText(row.plugin?.i18n);
  const { helpUrl, helpLabel, mode } = row;
  const [failed, setFailed] = useState(false);
  if (!helpUrl) return null;
  return <>
    <a href={helpUrl} target="_blank" rel="noopener noreferrer" onClick={openLink && ((event) => {
      event.preventDefault();
      setFailed(false);
      void openLink({ url: helpUrl }).catch((error: unknown) => setFailed(Boolean(describeFailure(error, keyText.linkError))));
    })}>{helpLabel ? pluginText(helpLabel) : t(mode === 'oauth' ? keyText.oauthHelp : keyText.help)}</a>
    {failed && <small role="alert">{t(keyText.linkError)}</small>}
  </>;
}

function MaskedKey({ row, t }: { row: ApiKeyRow; t: KeyTranslate }) {
  const { credential, mode, status, last4 } = row;
  if (!credential && (mode !== 'channel' || status !== 'connected')) return null;
  const ending = credential?.last4 ?? last4;
  return <code aria-label={ending ? t(keyText.ending, { last4: ending }) : t(keyText.masked)}>••••••••{ending}</code>;
}

function RowDetails({ row, openLink, ui }: { row: ApiKeyRow; openLink?: OpenLink; ui: ApiKeyUi }) {
  const { t, list } = ui.useFormats();
  const { status, worksFor, plugin, description } = row;
  const pluginText = ui.usePluginText(plugin?.i18n);
  return <div className="difm-key-details">
    <div className="difm-key-row-title">
      <h3>{row.group === 'custom' ? row.label : pluginText(row.label)}</h3><span className="difm-key-status" data-status={status}>{t(keyText[status])}</span>
    </div>
    {plugin && plugin.name !== row.label && <small>{pluginText(plugin.name)}</small>}
    <MaskedKey row={row} t={t} />
    {worksFor?.length ? <small>{t(keyText.worksFor)} · {list(worksFor)}</small> : null}
    {description && <small>{pluginText(description)}</small>}
    {status === 'unavailable' && <small>{t(keyText.oauthUnavailable)}</small>}
    <CredentialHelp row={row} ui={ui} openLink={openLink} />
  </div>;
}

function canRemoveKey({ credential, mode, status }: ApiKeyRow) {
  return Boolean(credential) || ((mode === 'oauth' || mode === 'channel') && ['connected', 'invalid'].includes(status));
}

function availableActions(row: ApiKeyRow) {
  const { mode, credential, status, plugin, canTest } = row;
  const remove = canRemoveKey(row);
  const edit = mode === 'key' || (mode === 'channel' && status !== 'connected');
  const connect = (mode === 'oauth' && status !== 'unavailable') || (mode === 'channel' && status === 'saved');
  const locked = Boolean(row.requiresEnabled && !plugin?.enabled);
  return { remove, edit, connect, locked, test: Boolean(canTest && credential), hint: locked && status !== 'unavailable' };
}

function KeyActions({ row, busy, edit, remove, test, connect, t }: {
  row: ApiKeyRow; busy: boolean; t: KeyTranslate; edit: () => void; remove: () => void; test: () => void; connect: () => void;
}) {
  const available = availableActions(row);
  const actions = [
    { show: available.edit, label: row.credential ? keyText.replace : keyText.add, run: edit, locked: available.locked },
    { show: available.connect, label: available.remove && row.mode === 'oauth' ? keyText.reconnect : keyText.connect, run: connect, locked: available.locked },
    { show: available.test, label: keyText.test, run: test, locked: available.locked },
    { show: available.remove, label: keyText.remove, run: remove, locked: false },
  ] as const;
  return <div className="difm-key-actions">
    {actions.filter(({ show }) => show).map(({ label, run, locked }) =>
      <button type="button" className="difm-button" key={label} onClick={run} disabled={busy || locked}>{t(label)}</button>)}
    {available.hint && <small>{t(keyText.enablePlugin)}</small>}
  </div>;
}

export function KeyRow({ row, actions, busy, error, run, openLink, ui }: { row: ApiKeyRow; actions: ApiKeyActions; busy: boolean; error: string; run: KeyRun; openLink?: OpenLink; ui: ApiKeyUi }) {
  const t = ui.useT();
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [checked, setChecked] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const { id: target, credential, mode } = row;
  const current = credential ? { id: credential.id, expectedRevision: credential.expectedRevision } : null;
  const save = (value: string, fields: Record<string, string>) => run(async () => {
    await actions.update({ action: 'save', target, value, fields, current });
    setChecked(undefined);
    setEditing(false);
  }, mode === 'channel' ? keyText.channelError : keyText.saveError);
  const remove = () => run(async () => {
    await actions.update({ action: 'remove', target, current });
    setChecked(undefined);
    setConfirm(false);
  }, keyText.removeError);
  const test = () => {
    if (!credential) return;
    run(async () => {
      const result = await actions.test({ target, id: credential.id, expectedRevision: credential.expectedRevision });
      setChecked(result === 'connected' ? keyText.testPassed : result === 'invalid' ? keyText.testRejected : keyText.testError);
    }, keyText.testError);
  };
  // Sign-in failures show beside the button that started them, with the app's reason (e.g. the client ID to save first).
  const connect = () => run(async () => {
    setProblem(undefined);
    await actions.update({ action: 'connect', target }).catch((error: unknown) => setProblem(connectProblem(error)));
  }, keyText.connectError);
  return <article className="difm-key-row">
    <RowDetails row={row} ui={ui} openLink={openLink} />
    {!editing && <KeyActions row={row} t={t} busy={busy} edit={() => setEditing(true)}
      remove={() => setConfirm(true)} test={test} connect={connect} />}
    {problem && <p className="difm-key-problem" role="alert">{t(problem)}</p>}
    {editing && <KeyForm row={row} ui={ui} disabled={busy} save={save} cancel={() => setEditing(false)} />}
    {confirm && <RemoveKeyConfirmation busy={busy} t={t} WorkspaceConfirmation={ui.WorkspaceConfirmation} error={error} onCancel={() => setConfirm(false)} onConfirm={remove} />}
    {checked && <p className="difm-key-feedback" role="status">{t(checked)}</p>}
  </article>;
}

function RemoveKeyConfirmation({ busy, error, onCancel, onConfirm, t, WorkspaceConfirmation }: {
  busy: boolean; error: string; t: KeyTranslate; WorkspaceConfirmation: ApiKeyUi['WorkspaceConfirmation']; onCancel: () => void; onConfirm: () => void;
}) {
  return <WorkspaceConfirmation title={t('Remove credential?')} confirmLabel={t(keyText.remove)}
    pending={busy} onCancel={onCancel} onConfirm={onConfirm}
    body={<><p>{t(keyText.removeConfirm)}</p>{error && <p role="alert">{t(error)}</p>}</>} />;
}
