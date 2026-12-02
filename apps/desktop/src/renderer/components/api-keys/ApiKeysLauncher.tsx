import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { ApiKeyInventory, ApiKeyRow, ApiKeysBridge } from '../../../contracts/api-keys.ts';
import { t } from '../../i18n/index.ts';
import { Glyph } from '../ShellChrome.tsx';
import { KeyInput, KeyRow, type KeyRun } from './KeyRow.tsx';
import './api-keys.css';

const sections = ['providers', 'plugins', 'custom'] as const;
type Section = ApiKeyRow['group'];

function useInventory(bridge: ApiKeysBridge) {
  const [inventory, setInventory] = useState<ApiKeyInventory>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const load = useCallback(async () => { setInventory(await bridge.list()); }, [bridge]);
  const refresh = useCallback(() => {
    setError('');
    void load().catch(() => setError(t('keys.loadError')));
  }, [load]);
  useEffect(refresh, [refresh]);
  const run: KeyRun = (work, failure) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    void work().then(load).catch(() => {
      setError(t(failure));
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
  const id = useId();
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input = { action: 'custom' as const, label: String(data.get('label') ?? ''),
      value: String(data.get('value') ?? ''), worksFor: data.getAll('targets').map(String) };
    form.reset();
    form.querySelector('details')?.removeAttribute('open');
    run(() => bridge.update(input), 'keys.saveError');
  };
  return <form className="difm-key-custom" onSubmit={submit}>
    <p>{t('keys.customIntro')}</p>
    <label className="difm-key-field">{t('keys.name')}
      <input name="label" maxLength={120} required disabled={busy} placeholder={t('keys.nameHint')} />
    </label>
    <KeyInput id={id} label={t('keys.value')} disabled={busy} />
    <details>
      <summary>{t('keys.targets')}</summary>
      <div className="difm-key-targets">
        {targets.map(({ id, label }) => <label key={id}><input name="targets" type="checkbox" value={id} disabled={busy} />{label}</label>)}
      </div>
    </details>
    <div><button type="submit" className="difm-button is-primary" disabled={busy}>{t('keys.save')}</button></div>
  </form>;
}

function Sections({ section, select }: { section: Section; select: (value: Section) => void }) {
  return <div role="group" aria-label={t('keys.title')} className="difm-key-sections">
    {sections.map((id) => <button type="button" key={id} aria-pressed={section === id} onClick={() => select(id)}>
      {t(`keys.${id}`)}
    </button>)}
  </div>;
}

type LauncherProps = { bridge: ApiKeysBridge; managed: () => void; openLink?: (input: { url: string }) => Promise<void> };

function KeySectionContent({ inventory, section, error, busy, bridge, run, openLink, refresh }: {
  inventory?: ApiKeyInventory; section: Section; error: string; busy: boolean; bridge: ApiKeysBridge;
  run: KeyRun; openLink?: LauncherProps['openLink']; refresh: () => void;
}) {
  if (!inventory) return error
    ? <button type="button" className="difm-button" onClick={refresh}>{t('keys.retry')}</button>
    : <p role="status">{t('keys.loading')}</p>;
  const rows = inventory.rows.filter(({ group }) => group === section);
  return <>
    {section === 'custom' && <CustomKeyForm targets={inventory.targets} busy={busy} bridge={bridge} run={run} />}
    {section === 'plugins' && !rows.length && <p>{t('keys.noPlugins')}</p>}
    {rows.map((row) => <KeyRow key={row.id} row={row} busy={busy} bridge={bridge} run={run} openLink={openLink} />)}
  </>;
}

export function ApiKeysDialog({ bridge, close, managed, openLink, initialSection = 'providers', saved }: LauncherProps & {
  close: () => void; initialSection?: Section; saved?: () => void;
}) {
  const { inventory, error, busy, refresh, run } = useInventory(bridge);
  const runAndNotify: KeyRun = (work, failure) => run(async () => { await work(); saved?.(); }, failure);
  const [section, setSection] = useState<Section>(initialSection);
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="difm-keys-dialog" aria-labelledby={id} onClose={close}>
    <header className="difm-key-header">
      <span className="difm-key-emblem"><Glyph name="key-2-line" /></span>
      <div><h2 id={id}>{t('keys.title')}</h2><p>{t('keys.intro')}</p></div>
      <button type="button" className="difm-icon-button" aria-label={t('keys.close')} title={t('keys.close')}
        autoFocus onClick={() => dialog.current?.close()}><Glyph name="close-line" /></button>
    </header>
    <Sections section={section} select={setSection} />
    <div className="difm-key-body" key={section} aria-busy={busy}>
      {error && <p className="difm-key-error" role="alert">{error}</p>}
      <KeySectionContent {...{ inventory, section, error, busy, bridge, run: runAndNotify, openLink, refresh }} />
    </div>
    <footer className="difm-key-footer">
      <span><Glyph name="lock-2-line" /> {t('keys.vault')}</span>
      <a href="#/secrets" onClick={() => { managed(); dialog.current?.close(); }}>{t('keys.manage')} <Glyph name="arrow-right-line" /></a>
    </footer>
  </dialog>;
}

export function ApiKeysLauncher({ bridge, managed, openLink }: LauncherProps) {
  const [open, setOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  useEffect(() => bridge.onOpen({ listener: () => setOpen(true) }), [bridge]);
  const label = t('keys.open');
  return <>
    <button ref={launcher} type="button" className="difm-icon-button" aria-label={label} title={label}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => { void bridge.open().catch(() => setOpen(true)); }}><Glyph name="key-2-line" /></button>
    {open && <ApiKeysDialog bridge={bridge} managed={managed} openLink={openLink} close={() => { setOpen(false); launcher.current?.focus(); }} />}
  </>;
}
