import type { PackageActions } from './ui-actions.ts';
import type { ExtensionUi } from './ui.ts';
import { useEffect, useState } from 'react';
import type { SkillCatalogEntry } from '@difm/contracts';
import { operationError } from '@difm/contracts';
import { SkillFindings } from './skills/SkillFindings.tsx';
import './packages.css';

const source = 'hermes';

const errorText = (error: unknown) => operationError({ error, fallback: 'The skill request failed.' });

function SkillGrant({ ui, item, busy, error, cancel, submit }: {
  item: SkillCatalogEntry; busy: boolean; error: string; cancel: () => void; submit: () => void;
} & { ui: ExtensionUi }) {
  const { useI18n } = ui;
  const { locale, t } = useI18n();
  const access = new Intl.ListFormat(locale, { type: 'conjunction' })
    .format(item.capabilities.map((capability) => t(capability === 'files' ? 'file access' : 'terminal access')));
  return <ui.WorkspaceConfirmation title={t(item.capabilities.length ? 'Grant access to {name}' : 'Review {name}', { name: item.name })}
    confirmLabel={t(item.capabilities.length ? 'Grant access and enable' : 'Enable')} pending={busy} onCancel={cancel} onConfirm={submit}
    body={<>
      {access && <p>{t('Allow {name} to request {access} when selected in chat. Do It For Me asks you to approve each operation.', { name: item.name, access })}</p>}
      <SkillFindings ui={ui} findings={item.findings} />
      {error && <p role="alert">{t(error)}</p>}
    </>} />;
}

function rowAction(item: SkillCatalogEntry) {
  if (!['works', 'needs capability'].includes(item.status)) return '';
  if (item.enabled && item.status === 'works') return '';
  return item.installed ? 'Enable' : 'Import';
}

function SkillImportRow({ ui, item, busy, error, pending, select, cancel, submit }: {
  item: SkillCatalogEntry; busy: boolean; error: string; pending: boolean; select: () => void; cancel: () => void; submit: () => void;
} & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  const action = rowAction(item);
  const request = item.installed ? select : submit;
  return <li className="difm-skill-import-row">
    <div className="difm-skill-import-info">
      <strong>{item.name}</strong>
      <small>{item.category} · {item.version}{item.bundled ? t(' · In the Hermes Skills bundle') : ''}</small>
      {item.capabilities.map((capability) => <small key={capability}>{capability === 'files' ? t('File access') : t('Terminal access')}</small>)}
      <p>{item.description}</p>
      {action === 'Import' && <SkillFindings ui={ui} findings={item.findings} />}
      {item.reasons.map((reason) => <small key={reason}>{reason}</small>)}
    </div>
    <div className="difm-skill-import-actions">
      <span className="difm-skill-status">{t(item.enabled && item.status === 'works' ? 'Works · Enabled' : item.status)}</span>
      {action && <button type="button" className="difm-button" disabled={busy} aria-label={t('{kind} {id}', { kind: t(action), id: item.name })} onClick={request}>{t(action)}</button>}
    </div>
    {pending && <SkillGrant ui={ui} item={item} busy={busy} error={error} cancel={cancel} submit={submit} />}
  </li>;
}

function useSourceCatalog(bridge: PackageActions | undefined) {
  const [items, setItems] = useState<SkillCatalogEntry[]>();
  const [error, setError] = useState('');
  const [revision, refresh] = useState(0);
  const reload = () => refresh((current) => current + 1);
  useEffect(() => {
    let current = true;
    bridge?.runSkillCatalog?.({ source }).then((catalog) => { if (current) setItems(catalog); },
      (reason) => { if (current) setError(errorText(reason)); });
    return () => { current = false; };
  }, [bridge, revision]);
  useEffect(() => bridge?.onChanged?.({ listener: () => refresh((current) => current + 1) }), [bridge]);
  return { items, error, setError, reload };
}

function enabledAfterAction(item: SkillCatalogEntry, result?: { enabled: boolean }) {
  return item.installed || (result?.enabled && item.status === 'works');
}

function useSkillImport({ ui }: { ui: ExtensionUi }) {
  const t = ui.useT();
  const bridge = ui.readBridge()?.plugins;
  const { items, error, setError, reload } = useSourceCatalog(bridge);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const apply = async (item: SkillCatalogEntry) => {
    const confirmsEnable = item.installed;
    setBusy(true);
    setError('');
    setNotice('');
    const input = { source, skill: item.skill };
    try {
      const result = confirmsEnable
        ? await bridge?.runEnableSkill?.({ ...input, grants: item.capabilities })
        : await bridge?.runImportSkill?.(input);
      setPending(undefined);
      setNotice(t(enabledAfterAction(item, result) ? '{name} is enabled. Start a chat request with /skill {name}.'
        : '{name} was imported. Review its access to enable it.', { name: item.name }));
      reload();
    } catch (reason) { setError(operationError({ error: reason, fallback: 'The skill request failed.' })); }
    finally { setBusy(false); }
  };
  const choose = (item?: string) => { setError(''); setPending(item); };
  return { bridge, items, error, query, setQuery, pending, choose, busy, notice, apply };
}

function matchSkill(item: SkillCatalogEntry, query: string) {
  return [item.name, item.description, item.category, ...item.tags].join(' ').toLowerCase().includes(query.trim().toLowerCase());
}

function CatalogFeedback({ ui, error, notice, loading, canLoad }: { error: string; notice: string; loading: boolean; canLoad: boolean } & { ui: ExtensionUi }) {
  const { useT } = ui;
  const t = useT();
  return <>
    {error && <p role="alert">{t(error)}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading && <p role="status">{canLoad ? t('Loading Hermes skills…') : t('Skill import is unavailable.')}</p>}
  </>;
}

export function SkillImport({ ui, useSkillImportHook = useSkillImport }: { ui: ExtensionUi; useSkillImportHook?: typeof useSkillImport }) {
  const { useT } = ui;
  const t = useT();
  const { bridge, items, error, query, setQuery, pending, choose, busy, notice, apply } = useSkillImportHook({ ui });
  const visible = (items ?? []).filter((item) => matchSkill(item, query));
  return <section className="difm-skill-import">
    <label>{t('Search Hermes skills')} <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    <CatalogFeedback ui={ui} error={error} notice={notice} loading={!items && !error} canLoad={Boolean(bridge?.runSkillCatalog)} />
    {items && visible.length === 0 && <p role="status">{t('No matching skills.')}</p>}
    {visible.length > 0 && <ul className="difm-package-list">{visible.map((item) => <SkillImportRow ui={ui} key={item.skill}
      item={item} busy={busy} error={error} pending={pending === item.skill} select={() => choose(item.skill)} cancel={() => choose()}
      submit={() => { void apply(item); }} />)}</ul>}
  </section>;
}
