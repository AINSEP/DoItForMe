import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import { useI18n } from '@jini-ai/ui';
import type { PluginBridge } from '../../contracts/plugins.ts';
import type { SkillCatalogEntry } from '../../contracts/skill-import.ts';
import { readBridge } from '../bridge.ts';
import { WorkspaceConfirmation } from '../components/WorkspaceDialog.tsx';
import './packages.css';

const source = 'hermes';

function errorText(error: unknown) {
  return error instanceof Error ? error.message : 'The skill request failed.';
}

function SkillGrant({ item, busy, error, cancel, submit }: {
  item: SkillCatalogEntry; busy: boolean; error: string; cancel: () => void; submit: () => void;
}) {
  const { locale, t } = useI18n();
  const access = new Intl.ListFormat(locale, { type: 'conjunction' })
    .format(item.capabilities.map((capability) => t(capability === 'files' ? 'file access' : 'terminal access')));
  return <WorkspaceConfirmation title={t('Grant access to {name}', { name: item.name })}
    confirmLabel={t('Grant access and enable')} pending={busy} onCancel={cancel} onConfirm={submit}
    body={<>
      <p>{t('Allow {name} to request {access} when selected in chat. DIFM asks you to approve each operation.', { name: item.name, access })}</p>
      {error && <p role="alert">{error}</p>}
    </>} />;
}

function rowAction(item: SkillCatalogEntry) {
  if (item.enabled || !['works', 'needs capability'].includes(item.status)) return '';
  return item.installed ? 'Enable' : 'Import';
}

function SkillImportRow({ item, busy, error, pending, select, cancel, submit }: {
  item: SkillCatalogEntry; busy: boolean; error: string; pending: boolean; select: () => void; cancel: () => void; submit: () => void;
}) {
  const t = useT();
  const action = rowAction(item);
  const request = item.capabilities.length && item.installed ? select : submit;
  return <li className="difm-skill-import-row">
    <div className="difm-skill-import-info">
      <strong>{item.name}</strong>
      <small>{item.category} · {item.version}{item.bundled ? t(' · In the Hermes Skills bundle') : ''}</small>
      {item.capabilities.map((capability) => <small key={capability}>{capability === 'files' ? t('File access') : t('Terminal access')}</small>)}
      <p>{item.description}</p>
      {item.reasons.map((reason) => <small key={reason}>{reason}</small>)}
    </div>
    <div className="difm-skill-import-actions">
      <span className="difm-skill-status">{item.enabled && item.status === 'works' ? t('Works · Enabled') : item.status}</span>
      {action && <button type="button" className="difm-button" disabled={busy} aria-label={t('{kind} {id}', { kind: action, id: item.name })} onClick={request}>{action}</button>}
    </div>
    {pending && <SkillGrant item={item} busy={busy} error={error} cancel={cancel} submit={submit} />}
  </li>;
}

function useSourceCatalog(bridge: PluginBridge | undefined) {
  const [items, setItems] = useState<SkillCatalogEntry[]>();
  const [error, setError] = useState('');
  const [revision, refresh] = useState(0);
  const reload = () => refresh((current) => current + 1);
  useEffect(() => {
    let current = true;
    bridge?.skillCatalog?.({ source }).then((catalog) => { if (current) setItems(catalog); },
      (reason) => { if (current) setError(errorText(reason)); });
    return () => { current = false; };
  }, [bridge, revision]);
  useEffect(() => bridge?.onChanged?.({ listener: () => refresh((current) => current + 1) }), [bridge]);
  return { items, error, setError, reload };
}

function useSkillImport() {
  const bridge = readBridge({ win: window })?.plugins;
  const { items, error, setError, reload } = useSourceCatalog(bridge);
  const [query, setQuery] = useState('');
  const [pending, setPending] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const apply = async (item: SkillCatalogEntry) => {
    setBusy(true);
    setError('');
    setNotice('');
    const input = { source, skill: item.skill };
    try {
      const result = item.installed
        ? await bridge?.enableSkill?.({ ...input, grants: item.capabilities })
        : await bridge?.importSkill?.(input);
      setPending(undefined);
      setNotice(result?.enabled ? `${item.name} is enabled. Start a chat request with /skill ${item.name}.`
        : `${item.name} was imported. Review its access to enable it.`);
      reload();
    } catch (reason) { setError(errorText(reason)); }
    finally { setBusy(false); }
  };
  const choose = (item?: string) => { setError(''); setPending(item); };
  return { bridge, items, error, query, setQuery, pending, choose, busy, notice, apply };
}

function matchSkill(item: SkillCatalogEntry, query: string) {
  return [item.name, item.description, item.category, ...item.tags].join(' ').toLowerCase().includes(query.trim().toLowerCase());
}

function CatalogFeedback({ error, notice, loading, canLoad }: { error: string; notice: string; loading: boolean; canLoad: boolean }) {
  const t = useT();
  return <>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {loading && <p role="status">{canLoad ? t('Loading Hermes skills…') : t('Skill import is unavailable.')}</p>}
  </>;
}

export function SkillImport() {
  const t = useT();
  const { bridge, items, error, query, setQuery, pending, choose, busy, notice, apply } = useSkillImport();
  const visible = (items ?? []).filter((item) => matchSkill(item, query));
  return <section className="difm-skill-import">
    <label>{t('Search Hermes skills')} <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} /></label>
    <CatalogFeedback error={error} notice={notice} loading={!items && !error} canLoad={Boolean(bridge?.skillCatalog)} />
    {items && visible.length === 0 && <p role="status">{t('No matching skills.')}</p>}
    {visible.length > 0 && <ul className="difm-package-list">{visible.map((item) => <SkillImportRow key={item.skill}
      item={item} busy={busy} error={error} pending={pending === item.skill} select={() => choose(item.skill)} cancel={() => choose()}
      submit={() => { void apply(item); }} />)}</ul>}
  </section>;
}
