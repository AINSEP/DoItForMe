import { useT } from '@jini-ai/ui';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { ApiKeyInventory, ApiKeyRow, ApiKeysBridge } from '../../../contracts/api-keys.ts';
import { keyText, type KeyText } from './api-keys-i18n.ts';
import { Glyph } from '../ShellChrome.tsx';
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

function Sections({ section, select }: { section: Section; select: (value: Section) => void }) {
  const t = useT();
  return <div role="group" aria-label={t(keyText.title)} className="difm-key-sections">
    {sections.map((id) => <button type="button" key={id} aria-pressed={section === id} onClick={() => select(id)}>
      {t(keyText[id])}
    </button>)}
  </div>;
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
    {rows.map((row) => <KeyRow key={row.id} row={row} busy={busy} bridge={bridge} run={run} openLink={openLink} />)}
  </>;
}

function ApiKeysDialog({ bridge, close, managed, openLink }: LauncherProps & { close: () => void }) {
  const t = useT();
  const { inventory, error, busy, refresh, run } = useInventory(bridge);
  const [section, setSection] = useState<Section>('providers');
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="difm-keys-dialog" aria-labelledby={id} onClose={close}>
    <header className="difm-key-header">
      <span className="difm-key-emblem"><Glyph name="key-2-line" /></span>
      <div><h2 id={id}>{t(keyText.title)}</h2><p>{t(keyText.intro)}</p></div>
      <button type="button" className="difm-icon-button" aria-label={t(keyText.close)} title={t(keyText.close)}
        autoFocus onClick={() => dialog.current?.close()}><Glyph name="close-line" /></button>
    </header>
    <Sections section={section} select={setSection} />
    <div className="difm-key-body" key={section} aria-busy={busy}>
      {error && <p className="difm-key-error" role="alert">{t(error)}</p>}
      <KeySectionContent {...{ inventory, section, error, busy, bridge, run, openLink, refresh }} />
    </div>
    <footer className="difm-key-footer">
      <span><Glyph name="lock-2-line" /> {t(keyText.vault)}</span>
      <a href="#/secrets" onClick={() => { managed(); dialog.current?.close(); }}>{t(keyText.manage)} <Glyph name="arrow-right-line" /></a>
    </footer>
  </dialog>;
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
