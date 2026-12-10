import { TabBar } from '@jini-ai/ui/tab-strip';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { ApiKeyInventory, ApiKeyRow } from '@difm/contracts';
import { keyText, type KeyText } from '../../core/api-keys-i18n.ts';
import { describeFailure } from '../failure.ts';
import { KeyInput, KeyRow, type KeyRun } from './KeyRow.tsx';
import { targetMatches } from './key-feedback.ts';
import { exactRedactable } from '@difm/contracts';
import { RedactToggle, ShortWarning } from '../RedactToggle.tsx';
import type { ApiKeyActions, ApiKeyUi, KeyTranslate } from './ports.ts';
import './api-keys.css';

const sections = ['providers', 'plugins', 'custom'] as const;
type Section = ApiKeyRow['group'];

function failureCopy(error: unknown, fallback: KeyText) {
  return describeFailure(error, fallback) ? fallback : undefined;
}

export function useKeyInventory(actions: ApiKeyActions) {
  const [inventory, setInventory] = useState<ApiKeyInventory>();
  const [error, setError] = useState<KeyText>();
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const pending = useRef(false);
  const load = useCallback(async () => { setInventory(await actions.list()); }, [actions]);
  const refresh = useCallback(() => {
    setLoading(true);
    setError(undefined);
    void load().catch((error: unknown) => setError(failureCopy(error, keyText.loadError)))
      .finally(() => setLoading(false));
  }, [load]);
  useEffect(refresh, [refresh]);
  const run: KeyRun = (work, failure) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    void work().then(load).catch(async (error: unknown) => {
      setError(failureCopy(error, failure));
      try { await load(); }
      catch (refreshError) {
        setError((previous) => previous ?? failureCopy(refreshError, keyText.loadError));
      }
    }).finally(() => {
      pending.current = false;
      setBusy(false);
    });
  };
  return { inventory, error, busy, loading, refresh, run };
}

function CustomKeyForm({ targets, busy, actions, run, t }: {
  targets: ApiKeyInventory['targets']; busy: boolean; actions: ApiKeyActions; run: KeyRun; t: KeyTranslate;
}) {
  const id = useId();
  const [value, setValue] = useState('');
  const [redact, setRedact] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const entered = String(data.get('value') ?? '');
    const input = { action: 'custom' as const, label: String(data.get('label') ?? ''),
      value: entered, worksFor: data.getAll('targets').map(String), redactInChat: redact && exactRedactable(entered) };
    form.reset();
    setValue('');
    setRedact(false);
    form.querySelector('details')?.removeAttribute('open');
    run(() => actions.update(input), keyText.saveError);
  };
  return <form className="difm-key-custom" onSubmit={submit}
    onInput={(event) => { const field = event.target; if (field instanceof HTMLInputElement && field.name === 'value') setValue(field.value); }}>
    <p>{t(keyText.customIntro)}</p>
    <label className="difm-key-field">{t(keyText.name)}
      <input name="label" maxLength={120} required disabled={busy} placeholder={t(keyText.nameHint)} />
    </label>
    <KeyInput id={id} t={t} label={t(keyText.value)} disabled={busy} />
    <ShortWarning value={value} t={t} />
    <RedactToggle on={redact && exactRedactable(value)} allowed={exactRedactable(value)} busy={busy} change={setRedact} t={t} />
    <details>
      <summary>{t(keyText.targets)}</summary>
      <TargetChoices targets={targets} busy={busy} t={t} />
    </details>
    <div><button type="submit" className="difm-button is-primary" disabled={busy}>{t(keyText.save)}</button></div>
  </form>;
}

/** Narrows the checkboxes as you type; hidden boxes stay in the form so earlier picks are kept. */
function TargetChoices({ targets, busy, t }: { targets: ApiKeyInventory['targets']; busy: boolean; t: KeyTranslate }) {
  const [query, setQuery] = useState('');
  const shown = (label: string) => targetMatches({ label, query });
  const matches = targets.filter(({ label }) => shown(label)).length;
  return <>
    <input type="search" className="difm-key-target-search" maxLength={120} aria-label={t(keyText.filterTargets)}
      placeholder={t(keyText.filterTargets)} value={query} disabled={busy}
      onChange={(event) => setQuery(event.currentTarget.value)} onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }} />
    <div className="difm-key-targets">
      {targets.map(({ id, label }) => <label key={id} hidden={!shown(label)}><input name="targets" type="checkbox" value={id} disabled={busy} />{label}</label>)}
    </div>
    {!matches && <small role="status">{t(keyText.noTargets)}</small>}
  </>;
}

type OpenLink = (input: { url: string }) => Promise<void>;
type KeyView = { actions: ApiKeyActions; ui: ApiKeyUi; useInventory: typeof useKeyInventory; usePasswords(): ReactNode };
export type ApiKeysLauncherProps = { managed: () => void; openLink?: OpenLink };
export type ApiKeysDialogProps = ApiKeysLauncherProps & { close: () => void; initialSection?: Section; saved?: () => void };

function KeySectionContent({ inventory, section, error, busy, loading, actions, run, openLink, refresh, ui, t }: {
  inventory?: ApiKeyInventory; section: Section; error?: KeyText; busy: boolean; loading: boolean; actions: ApiKeyActions;
  run: KeyRun; openLink?: OpenLink; refresh: () => void; ui: ApiKeyUi; t: KeyTranslate;
}) {
  if (!inventory) return loading
    ? <p role="status">{t(keyText.loading)}</p>
    : <button type="button" className="difm-button" onClick={refresh}>{t(keyText.retry)}</button>;
  const rows = inventory.rows.filter(({ group }) => group === section);
  return <>
    {section === 'custom' && <CustomKeyForm targets={inventory.targets} busy={busy} actions={actions} run={run} t={t} />}
    {section === 'plugins' && !rows.length && <p>{t(keyText.noPlugins)}</p>}
    {rows.map((row) => <KeyRow key={row.id} row={row} busy={busy} error={error ?? ''} actions={actions} ui={ui} run={run} openLink={openLink} />)}
  </>;
}

export function ApiKeysDialog({ actions, close, managed, openLink, initialSection = 'providers', saved, ui, usePasswords, useInventory }: ApiKeysDialogProps & KeyView) {
  const translate = ui.useT();
  const { Glyph, WorkspaceDialog } = ui;
  const passwords = usePasswords();
  const { inventory, error, busy, loading, refresh, run } = useInventory(actions);
  const runAndNotify: KeyRun = (work, failure) => run(async () => { await work(); saved?.(); }, failure);
  const [section, setSection] = useState<Section | 'passwords'>(initialSection);
  const title = translate(keyText.title);
  const tabs: { id: Section | 'passwords'; label: string }[] = sections.map((id) => ({ id, label: translate(keyText[id]) }));
  if (passwords) tabs.push({ id: 'passwords', label: translate('Passwords') });
  const active = tabs.find(({ id }) => id === section);
  return <WorkspaceDialog title={title} pending={busy} onClose={close}>
    <div className="difm-dialog-layout difm-key-layout">
      <div className="difm-key-navigation">
        <p>{translate(keyText.intro)}</p>
        <TabBar ariaLabel={title} tabs={tabs} activeId={section} onChange={(id) => setSection(tabs.find((tab) => tab.id === id)?.id ?? 'providers')} />
      </div>
      <div className="difm-dialog-body difm-key-body" key={section} aria-busy={busy}
        role="tabpanel" tabIndex={0} aria-label={active?.label}>
        {error && <p className="difm-key-error" role="alert">{translate(error)}</p>}
        {section === 'passwords' ? passwords
          : <KeySectionContent {...{ inventory, section, error, busy, loading, actions, run: runAndNotify, openLink, refresh, ui, t: translate }} />}
      </div>
      <footer className="difm-dialog-footer difm-key-footer">
        <span><Glyph name="lock-2-line" /> {translate(keyText.vault)}</span>
        <a href="#/secrets" onClick={() => { managed(); close(); }}>{translate(keyText.manage)} <Glyph name="arrow-right-line" /></a>
      </footer>
    </div>
  </WorkspaceDialog>;
}

export function ApiKeysLauncher({ actions, managed, openLink, ui, usePasswords, useInventory }: ApiKeysLauncherProps & KeyView) {
  const t = ui.useT();
  const { Glyph } = ui;
  const [open, setOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  useEffect(() => actions.onOpen({ listener: () => setOpen(true) }), [actions]);
  const label = t(keyText.open);
  return <>
    <button ref={launcher} type="button" className="difm-icon-button" aria-label={label} title={label}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => { void actions.open().catch((error: unknown) => { if (failureCopy(error, keyText.loadError)) setOpen(true); }); }}><Glyph name="key-2-line" /></button>
    {open && <ApiKeysDialog {...{ actions, managed, openLink, ui, usePasswords, useInventory }} close={() => { setOpen(false); launcher.current?.focus(); }} />}
  </>;
}
