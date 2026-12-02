import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from 'react';
import type { ApiKeyInventory, ApiKeyRow, ApiKeysBridge } from '../../../contracts/api-keys.ts';
import { t } from '../../i18n/index.ts';
import { WorkspaceDialog } from '../WorkspaceDialog.tsx';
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
    {rows.map((row) => <KeyRow key={row.id} row={row} busy={busy} error={error} bridge={bridge} run={run} openLink={openLink} />)}
  </>;
}

export function ApiKeysDialog({ bridge, close, managed, openLink, initialSection = 'providers', saved }: LauncherProps & {
  close: () => void; initialSection?: Section; saved?: () => void;
}) {
  const translate = useT();
  const { inventory, error, busy, refresh, run } = useInventory(bridge);
  const runAndNotify: KeyRun = (work, failure) => run(async () => { await work(); saved?.(); }, failure);
  const [section, setSection] = useState<Section>(initialSection);
  const title = translate(t('keys.title'));
  const tabs = sections.map((id) => ({ id, label: translate(t(`keys.${id}`)) }));
  return <WorkspaceDialog title={title} pending={busy} onClose={close}>
    <div className="difm-dialog-layout difm-key-layout">
      <div className="difm-key-navigation">
        <p>{translate(t('keys.intro'))}</p>
        <TabBar ariaLabel={title} tabs={tabs} activeId={section} onChange={(id) => setSection(sections.find((value) => value === id) ?? 'providers')} />
      </div>
      <div className="difm-dialog-body difm-key-body" key={section} aria-busy={busy}
        role="tabpanel" tabIndex={0} aria-label={translate(t(`keys.${section}`))}>
        {error && <p className="difm-key-error" role="alert">{error}</p>}
        <KeySectionContent {...{ inventory, section, error, busy, bridge, run: runAndNotify, openLink, refresh }} />
      </div>
      <footer className="difm-dialog-footer difm-key-footer">
        <span><Glyph name="lock-2-line" /> {translate(t('keys.vault'))}</span>
        <a href="#/secrets" onClick={() => { managed(); close(); }}>{translate(t('keys.manage'))} <Glyph name="arrow-right-line" /></a>
      </footer>
    </div>
  </WorkspaceDialog>;
}

export function ApiKeysLauncher({ bridge, managed, openLink }: LauncherProps) {
  const [open, setOpen] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  useEffect(() => bridge.onOpen({ listener: () => setOpen(true) }), [bridge]);
  const label = useT()(t('keys.open'));
  return <>
    <button ref={launcher} type="button" className="difm-icon-button" aria-label={label} title={label}
      aria-haspopup="dialog" aria-expanded={open} onClick={() => { void bridge.open().catch(() => setOpen(true)); }}><Glyph name="key-2-line" /></button>
    {open && <ApiKeysDialog bridge={bridge} managed={managed} openLink={openLink} close={() => { setOpen(false); launcher.current?.focus(); }} />}
  </>;
}
