import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { ApiKeyInventory, ApiKeyRow, ApiKeysBridge } from '../../../contracts/api-keys.ts';
import { WorkspaceDialog } from '../../shared/WorkspaceDialog.tsx';
import { keyText, type KeyText } from './api-keys-i18n.ts';
import { Passwords } from '../../pages/passwords/Passwords.tsx';
import { readBridge } from '../../bridge.ts';
import { Glyph } from '../../shared/IconButton.tsx';
import { KeyInput, KeyRow, type KeyRun } from './KeyRow.tsx';
import './api-keys.css';

const sections = ['providers', 'plugins', 'custom'] as const;
type Section = ApiKeyRow['group'];

function useInventory(bridge: ApiKeysBridge) {
  const [inventory, setInventory] = useState<ApiKeyInventory>();
  const [error, setError] = useState<KeyText>();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const load = useCallback(async () => { setInventory(await bridge.list()); }, [bridge]);
  const refresh = useCallback(() => {
    setError(undefined);
    void load().catch(() => setError(keyText.loadError));
  }, [load]);
  useEffect(refresh, [refresh]);
  const run: KeyRun = (work, failure) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError(undefined);
    void work().then(load).catch(() => {
      setError(failure);
      return load().catch(() => {});
    }).finally(() => {
      pending.current = false;
      setBusy(false);
    });
  };
  return { inventory, error, busy, refresh, run };
}

function CustomKeyForm({ targets, busy, bridge, run }: {
  targets: ApiKeyInventory['targets']; busy: boolean; bridge: ApiKeysBridge; run: KeyRun;
}) {
  const t = useT();
  const id = useId();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input = { action: 'custom' as const, label: String(data.get('label') ?? ''),
      value: String(data.get('value') ?? ''), worksFor: data.getAll('targets').map(String) };
    form.reset();
    form.querySelector('details')?.removeAttribute('open');
    run(() => bridge.update(input), keyText.saveError);
  };
  return <form className="difm-key-custom" onSubmit={submit}>
    <p>{t(keyText.customIntro)}</p>
    <label className="difm-key-field">{t(keyText.name)}
      <input name="label" maxLength={120} required disabled={busy} placeholder={t(keyText.nameHint)} />
    </label>
    <KeyInput id={id} label={t(keyText.value)} disabled={busy} />
    <details>
      <summary>{t(keyText.targets)}</summary>
      <div className="difm-key-targets">
        {targets.map(({ id, label }) => <label key={id}><input name="targets" type="checkbox" value={id} disabled={busy} />{label}</label>)}
      </div>
    </details>
    <div><button type="submit" className="difm-button is-primary" disabled={busy}>{t(keyText.save)}</button></div>
  </form>;
}

type LauncherProps = { bridge: ApiKeysBridge; managed: () => void; openLink?: (input: { url: string }) => Promise<void> };

function KeySectionContent({ inventory, section, error, busy, bridge, run, openLink, refresh }: {
  inventory?: ApiKeyInventory; section: Section; error?: KeyText; busy: boolean; bridge: ApiKeysBridge;
  run: KeyRun; openLink?: LauncherProps['openLink']; refresh: () => void;
}) {
  const t = useT();
  if (!inventory) return error
    ? <button type="button" className="difm-button" onClick={refresh}>{t(keyText.retry)}</button>
    : <p role="status">{t(keyText.loading)}</p>;
  const rows = inventory.rows.filter(({ group }) => group === section);
  return <>
    {section === 'custom' && <CustomKeyForm targets={inventory.targets} busy={busy} bridge={bridge} run={run} />}
    {section === 'plugins' && !rows.length && <p>{t(keyText.noPlugins)}</p>}
    {rows.map((row) => <KeyRow key={row.id} row={row} busy={busy} error={error ?? ''} bridge={bridge} run={run} openLink={openLink} />)}
  </>;
}

export function ApiKeysDialog({ bridge, close, managed, openLink, initialSection = 'providers', saved }: LauncherProps & {
  close: () => void; initialSection?: Section; saved?: () => void;
}) {
  const translate = useT();
  const { inventory, error, busy, refresh, run } = useInventory(bridge);
  const runAndNotify: KeyRun = (work, failure) => run(async () => { await work(); saved?.(); }, failure);
  const logins = readBridge({ win: window })?.logins;
  const [section, setSection] = useState<Section | 'passwords'>(initialSection);
  const title = translate(keyText.title);
  const tabs: { id: Section | 'passwords'; label: string }[] = sections.map((id) => ({ id, label: translate(keyText[id]) }));
  if (logins) tabs.push({ id: 'passwords', label: translate('Passwords') });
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
        {section === 'passwords' ? logins && <Passwords bridge={logins} />
          : <KeySectionContent {...{ inventory, section, error, busy, bridge, run: runAndNotify, openLink, refresh }} />}
      </div>
      <footer className="difm-dialog-footer difm-key-footer">
        <span><Glyph name="lock-2-line" /> {translate(keyText.vault)}</span>
        <a href="#/secrets" onClick={() => { managed(); close(); }}>{translate(keyText.manage)} <Glyph name="arrow-right-line" /></a>
      </footer>
    </div>
  </WorkspaceDialog>;
}

export function ApiKeysLauncher({ bridge, managed, openLink }: LauncherProps) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  useEffect(() => bridge.onOpen({ listener: () => setOpen(true) }), [bridge]);
  const label = t(keyText.open);
  return <>
    <button ref={launcher} type="button" className="difm-icon-button" aria-label={label} title={label}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => { void bridge.open().catch(() => setOpen(true)); }}><Glyph name="key-2-line" /></button>
    {open && <ApiKeysDialog bridge={bridge} managed={managed} openLink={openLink} close={() => { setOpen(false); launcher.current?.focus(); }} />}
  </>;
}
