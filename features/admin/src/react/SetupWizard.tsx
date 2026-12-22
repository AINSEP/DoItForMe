import type { LocalePreference } from '@difm/contracts';
import type { AdminUi } from './ports.ts';
import { useEffect, useState, type ReactNode } from 'react';
import type { ApiKeysBridge, InstalledPackage, PluginBridge } from '@difm/contracts';
import type { SetupBridge, SetupEngine } from '@difm/contracts';
import { WorkspaceDialog } from './WorkspaceDialog.tsx';

export type SetupControls = {
  plugins: { list: PluginBridge['list']; runToggle: PluginBridge['toggle'] };
  apiKeys?: ApiKeysBridge;
  setup: { scanEngines: SetupBridge['engines']; finishSetup: SetupBridge['complete'] };
  openLink: AdminUi['openLink'];
};
type Language = { locale: LocalePreference; changeLocale: (locale: Language['locale']) => void };
function catalogSetupFailure(error: unknown, fallback: string) {
  return error instanceof Error && /ERR-[A-F0-9-]+/u.test(error.message) ? error.message : fallback;
}

const steps = ['Check your engines', 'Add API keys', 'Choose plugins', 'Choose a language', 'Try a sample task'] as const;
const statusLabel = { 'missing-cli': 'Not installed', ok: 'Authenticated', missing: 'Sign-in needed', unknown: 'Sign-in status unverified' } as const;
const sample = 'Suggest three ways to organize a busy week, with one small first step for each.';

export function useSetupWizard(bridge?: SetupBridge) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let current = true;
    void bridge?.read().then(({ complete }) => { if (current && !complete) setOpen(true); }).catch((error: unknown) => { if (current && error instanceof Error) setOpen(false); });
    return () => { current = false; };
  }, [bridge]);
  return { open, launch: () => setOpen(true), close: () => setOpen(false) };
}

function useEngineScan(setup: SetupControls['setup']) {
  const [engines, setEngines] = useState<SetupEngine[]>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [request, setRequest] = useState(0);
  useEffect(() => {
    let current = true;
    setLoading(true);
    setError(false);
    void setup.scanEngines().then((rows) => { if (current) setEngines(rows); })
      .catch((error: unknown) => { if (current && error !== null) setError(true); })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [setup, request]);
  return { engines, loading, error, rescan: () => setRequest((previous) => previous + 1) };
}

function EngineStep({ ui, scan }: { scan: ReturnType<typeof useEngineScan> } & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  return <>
    <p>{t('These engines run on the computer hosting this workspace. If an engine needs sign-in, use its CLI in a terminal and then rescan.')}</p>
    <div className="difm-workspace-list">
      {scan.engines?.map(({ id, name, command, status }) => <div key={id} className="difm-workspace-list-row">
        <span><strong>{name}</strong> <code>{command}</code></span>
        <span>{t(statusLabel[status])}</span>
      </div>)}
    </div>
    {scan.loading && <p role="status">{t('Checking engines…')}</p>}
    {scan.error && <p role="alert">{t('Could not check the engines. Rescan to try again.')}</p>}
    <button type="button" className="difm-button" onClick={scan.rescan} disabled={scan.loading}>{t('Rescan engines')}</button>
  </>;
}

function useRecommendations(plugins: SetupControls['plugins']) {
  const [packages, setPackages] = useState<InstalledPackage[]>();
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState(false);
  const [request, setRequest] = useState(0);
  useEffect(() => {
    let current = true;
    setError(false);
    void plugins.list().then((rows) => {
      if (current) setPackages(rows.filter(({ bundled, contributions }) => bundled && contributions?.recommendedForSetup));
    }).catch((error: unknown) => { if (current && error !== null) setError(true); });
    return () => { current = false; };
  }, [plugins, request]);
  const pick = (id: string, checked: boolean) => setSelected((old) => checked ? [...old, id] : old.filter((entry) => entry !== id));
  const apply = async () => {
    for (const id of selected) await plugins.runToggle({ id, enabled: true });
    if (selected.length) setPackages((old) => old?.map((record) => selected.includes(record.id) ? { ...record, enabled: true } : record));
    setSelected([]);
  };
  return { packages, selected, error, pick, apply, retry: () => setRequest((old) => old + 1) };
}

function PluginStep({ ui, recommendations, busy }: { recommendations: ReturnType<typeof useRecommendations>; busy: boolean } & { ui: AdminUi }) {
  const { useI18n, pluginTranslator } = ui;
  const i18n = useI18n();
  const { t } = i18n;
  return <>
    <p>{t('Select the plugins you want to enable. You can change these choices in Agent Plugins.')}</p>
    {recommendations.error && <p role="alert">{t('Could not load plugin recommendations.')}
      {' '}<button className="difm-button" type="button" onClick={recommendations.retry}>{t('Retry')}</button></p>}
    {!recommendations.packages && !recommendations.error && <p role="status">{t('Loading plugin recommendations…')}</p>}
    {recommendations.packages?.length === 0 && <p>{t('No recommended plugins are available.')}</p>}
    <div className="difm-workspace-list">
      {recommendations.packages?.map(({ id, name, description, enabled, i18n: catalogs }) => <label key={id} className="difm-workspace-list-row">
        <span><strong>{pluginTranslator(catalogs, i18n)(name)}</strong><small>{enabled ? t('Already enabled') : pluginTranslator(catalogs, i18n)(description)}</small></span>
        <input type="checkbox" checked={enabled || recommendations.selected.includes(id)} disabled={busy || enabled}
          aria-label={pluginTranslator(catalogs, i18n)(name)} onChange={(event) => recommendations.pick(id, event.currentTarget.checked)} />
      </label>)}
    </div>
  </>;
}

function SetupLanguage({ ui, locale, changeLocale }: Language & { ui: AdminUi }) {
  const { useT, locales } = ui;
  const t = useT();
  return <label className="difm-workspace-field">{t('Interface language')}
    <select value={locale} onChange={(event) => changeLocale(event.currentTarget.value as Language['locale'])}>
      <option value="system">{t('System language')}</option>
      {Object.entries(locales).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
    </select>
  </label>;
}

function SetupActions({ ui, step, busy, back, next, close, finish }: {
  step: number; busy: boolean; back: () => void; next: () => void; close: () => void; finish: (sample: boolean) => void;
} & { ui: AdminUi }) {
  const { useT } = ui;
  const t = useT();
  return <footer className="difm-workspace-actions">
    <button className="difm-button" type="button" disabled={busy} onClick={step ? back : close}>{t(step ? 'Back' : 'Set up later')}</button>
    {step < steps.length - 1
      ? <button className="difm-button is-primary" type="button" disabled={busy} onClick={next}>{t('Next')}</button>
      : <>
        <button className="difm-button" type="button" disabled={busy} onClick={() => finish(false)}>{t('Finish')}</button>
        <button className="difm-button is-primary" type="button" disabled={busy} onClick={() => finish(true)}>{t('Finish and open sample task')}</button>
      </>}
  </footer>;
}

export function SetupWizard({ ui, ports, language, close, openSample, useScan = useEngineScan, usePlugins = useRecommendations }: {
  ports: SetupControls; language: Language; close: () => void; openSample: (prompt: string) => void; useScan?: typeof useEngineScan; usePlugins?: typeof useRecommendations;
} & { ui: AdminUi }) {
  const { useFormats, ApiKeysDialog } = ui;
  const { t, number } = useFormats();
  const [step, setStep] = useState(0);
  const [keysOpen, setKeysOpen] = useState(false);
  const [keysSaved, setKeysSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const scan = useScan(ports.setup);
  const recommended = usePlugins(ports.plugins);
  const perform = (operation: () => Promise<void>, failure: string) => {
    setBusy(true);
    setError('');
    void operation().catch((problem: unknown) => setError(catalogSetupFailure(problem, failure))).finally(() => setBusy(false));
  };
  const defer = () => perform(async () => { await ports.setup.finishSetup(); close(); }, 'Could not save your setup preference. Try again.');
  const go = (next: number) => { setError(''); setStep(next); };
  const panels: ReactNode[] = [
    <EngineStep ui={ui} scan={scan} />,
    <><p>{t('You can store an API key for a compatible connection. You can also add one later in Secrets.')}</p>
      <button type="button" className="difm-button" disabled={!ports.apiKeys} onClick={() => setKeysOpen(true)}>{t('Add API key')}</button>
      {keysSaved && <p role="status">{t('API key saved.')}</p>}</>,
    <PluginStep ui={ui} recommendations={recommended} busy={busy} />,
    <SetupLanguage ui={ui} {...language} />,
    <><p>{t('Prepare this prompt in a new chat. You can edit it before sending.')}</p><blockquote>{t(sample)}</blockquote></>,
  ];
  return <>
    <WorkspaceDialog ui={ui} title={t('Set up your workspace')} onClose={defer} busy={busy}>
      <p className="difm-workspace-meta">{t('Step {step} of {total}', { step: number(step + 1), total: number(steps.length) })}</p>
      <h3>{t(steps[step]!)}</h3>
      <div className="difm-workspace-fields">{panels[step]}</div>
      {error && <p role="alert">{t(error)}</p>}
      <SetupActions ui={ui} step={step} busy={busy} close={defer} back={() => go(step - 1)}
        next={() => step === 2 ? perform(async () => { await recommended.apply(); go(step + 1); }, 'Could not enable the selected plugins. Try again.') : go(step + 1)}
        finish={(withSample) => perform(async () => {
          await ports.setup.finishSetup();
          if (withSample) openSample(t(sample));
          close();
        }, 'Could not finish setup. Try again.')} />
    </WorkspaceDialog>
    {keysOpen && ports.apiKeys && <ApiKeysDialog bridge={ports.apiKeys} openLink={ports.openLink}
      close={() => setKeysOpen(false)} managed={close} saved={() => setKeysSaved(true)} />}
  </>;
}
