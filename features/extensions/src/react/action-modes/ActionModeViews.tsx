import { actionableFailure } from '../failures.ts';
import type { ExtensionBridge, ExtensionUi } from '../ui.ts';
import { useState } from 'react';
import { bannerCopy, modeCopy } from './copy.ts';
import { readModeAudit, readModeState, useActionData } from './use-action-modes.ts';
import './action-modes.css';

export function ActionModeBanners({ ui, useActionDataHook = useActionData, bridge: app }: { bridge?: ExtensionBridge } & { ui: ExtensionUi; useActionDataHook?: typeof useActionData }) {
  const { useT } = ui;
  const { actionModes: bridge, computerUse: computer } = app ?? {};
  const t = useT();
  const { value } = useActionDataHook(bridge, readModeState);
  const [failed, setFailed] = useState(false);
  const modes = ['browser-tab', 'computer'] as const;
  if (!bridge || !modes.some((mode) => value?.active[mode])) return null;
  return <div className="difm-action-banners">
    {modes.map((mode) => value?.active[mode] && <div key={mode} className="difm-action-banner" data-mode={mode}>
      <strong role="status">{t(bannerCopy[mode])}</strong>
      {mode === 'browser-tab' && <span>{value.active[mode]}</span>}
      <button type="button" className="difm-button" onClick={() => {
        setFailed(false);
        const stop = mode === 'computer' ? computer?.run({ type: 'stop' }) : bridge.run({ action: 'stop', mode });
        void stop?.catch((error: unknown) => { if (actionableFailure(error)) setFailed(true); });
      }}>{t('Stop')}</button>
    </div>)}
    {failed && <p role="alert">{t('Could not stop the action mode.')}</p>}
  </div>;
}

export function ActionRunModes({ ui, useActionDataHook = useActionData }: { ui: ExtensionUi; useActionDataHook?: typeof useActionData }) {
  const { useI18n } = ui;
  const { t, locale } = useI18n();
  const { value } = useActionDataHook(ui.readBridge()?.actionModes, readModeAudit);
  if (!value?.runs.length) return null;
  return <section className="difm-card difm-action-card" aria-label={t('Recent action runs')}>
    <h2>{t('Recent action runs')}</h2>
    <ul className="difm-action-runs">{value.runs.map(({ id, at, modes, conversationId, messageId }) => <li key={id}>
      <time dateTime={new Date(at).toISOString()}>{new Date(at).toLocaleString(locale)}</time>
      {conversationId && messageId
        ? <a href={`#/chat?conversation=${encodeURIComponent(conversationId)}&message=${encodeURIComponent(messageId)}`}>{t('Open run in chat')}</a>
        : <code>{id}</code>}
      <span>{modes.map((mode) => t(modeCopy[mode].title)).join(' · ')}</span>
    </li>)}</ul>
  </section>;
}

const operations = {
  'integration.call': 'Call integration tool',
  'tab.snapshot': 'Read page',
  'tab.navigate': 'Open page',
  'tab.click': 'Click page element',
  'tab.fill': 'Fill field',
  'tab.submit': 'Submit form',
  'tab.select': 'Select option',
  'tab.scroll': 'Scroll page',
  'tab.wait_for': 'Wait for page element',
  'tab.extract_table': 'Read table',
  'tab.screenshot': 'Take page screenshot',
} as const satisfies Record<string, string>;
const operationNames: Readonly<Partial<Record<string, string>>> = operations;
const outcomes = { completed: 'Completed', stopped: 'Stopped', failed: 'Failed', declined: 'Declined' } as const;
export function ActionModeAudit({ ui, useActionDataHook = useActionData }: { ui: ExtensionUi; useActionDataHook?: typeof useActionData }) {
  const { useI18n } = ui;
  const { t, locale } = useI18n();
  const bridge = ui.readBridge()?.actionModes;
  const { value, failed, retry } = useActionDataHook(bridge, readModeAudit);
  return <section className="difm-card difm-action-card" aria-label={t('Action mode audit')}>
    <h3>{t('Action mode audit')}</h3>
    {failed && <><p role="alert">{t('Could not load action mode activity.')}</p>
      <button type="button" className="difm-button" onClick={retry}>{t('Retry')}</button></>}
    {bridge && !value && !failed && <p role="status">{t('Loading…')}</p>}
    {value && (value.entries.length ? <div className="difm-task-table"><table aria-label={t('Action mode audit')}>
      <thead><tr>{(['Time', 'Action mode', 'Target', 'Operation', 'Outcome', 'Run'] as const).map((label) =>
        <th key={label} scope="col">{t(label)}</th>)}</tr></thead>
      <tbody>{value.entries.map(({ at, mode, target, targetName, operation, operationLabel, outcome, runId, runDisplay }, i) => {
        const runTitle = runDisplay?.title || t('Run');
        return <tr key={i}><td><time dateTime={new Date(at).toISOString()}>{new Date(at).toLocaleString(locale)}</time></td>
          <td>{t(modeCopy[mode].title)}</td>
          <td title={target}>{targetName || t('Unknown target')}</td>
          <td title={operation}>{t(operationNames[operation] ?? operationLabel ?? 'Unknown operation')}</td>
          <td>{t(outcomes[outcome])}</td>
          <td title={runId}>{runDisplay?.href ? <a href={runDisplay.href}>{runTitle}</a> : runTitle}</td>
        </tr>;
      })}</tbody>
    </table></div> : <p>{t('No action modes used yet.')}</p>)}
  </section>;
}
