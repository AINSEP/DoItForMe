import { useEffect, useState } from 'react';
import type { useT } from '@jini-ai/ui';
import type { ChatUsage, ChatUsageGroup, ChatUsageTotals } from '@difm/contracts';
import { fastApiId, fastApiLabel } from '@difm/contracts';
import { reportSettingsFailure } from './failures.js';

export type ChatUsageUi = { useT: typeof useT; readUsage: () => Promise<ChatUsage> };

const engineNames: Record<string, string> = { claude: 'Claude Code', codex: 'Codex CLI', antigravity: 'Antigravity', [fastApiId]: fastApiLabel };
const periods = [['today', 'Usage today'], ['sevenDays', 'Usage in the last 7 days'], ['thirtyDays', 'Usage in the last 30 days']] as const;

function useUsage(readUsage: ChatUsageUi['readUsage']) {
  const [state, setState] = useState<{ usage?: ChatUsage; failed?: boolean }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setState({});
    void readUsage().then((usage) => { if (active) setState({ usage }); }, (error: unknown) => {
      reportSettingsFailure(error, 'Read chat usage');
      if (active) setState({ failed: true });
    });
    return () => { active = false; };
  }, [readUsage, attempt]);
  return { ...state, retry: () => setAttempt((value) => value + 1) };
}

function Totals({ label, totals, ui }: { label: string; totals: ChatUsageTotals; ui: ChatUsageUi }) {
  const t = ui.useT();
  const format = (value: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(document.documentElement.lang || undefined, options).format(value);
  const { turns, turnsWithoutTokens, costUsd, costTurns } = totals;
  return <div>
    <strong>{label}</strong>
    <span>{t('Replies: {count}', { count: format(turns) })}</span>
    <span>{t('Tokens: {input} in, {output} out, {cached} cached', { input: format(totals.inputTokens),
      output: format(totals.outputTokens), cached: format(totals.cachedTokens) })}</span>
    {turnsWithoutTokens > 0 && <span>{t('Replies with no token count, not included: {count}', { count: format(turnsWithoutTokens) })}</span>}
    {costUsd !== undefined && <span>{t('Engine cost estimate, not a bill: {cost} (replies that reported one: {count})',
      { cost: format(costUsd, { style: 'currency', currency: 'USD', maximumFractionDigits: 4 }), count: format(costTurns) })}</span>}
  </div>;
}

function Group({ label, group, ui }: { label: string; group: ChatUsageGroup; ui: ChatUsageUi }) {
  return <li>
    <Totals label={label} totals={group} ui={ui} />
    <ul>{group.engines.map((row) => <li key={`${row.engine} ${row.model ?? ''}`}>
      <Totals label={[engineNames[row.engine] ?? row.engine, row.model].filter(Boolean).join(' · ')} totals={row} ui={ui} />
    </li>)}</ul>
  </li>;
}

function UsageBody({ ui, useLoad = useUsage }: { ui: ChatUsageUi; useLoad?: typeof useUsage }) {
  const t = ui.useT();
  const { usage, failed, retry } = useLoad(ui.readUsage);
  if (failed) return <>
    <p role="alert">{t('Could not read chat usage.')}</p>
    <button className="difm-button" type="button" onClick={retry}>{t('Retry')}</button>
  </>;
  if (!usage) return <p role="status">{t('Reading chat usage…')}</p>;
  return <>
    <ul>{periods.map(([key, label]) => <Group key={key} label={t(label)} group={usage[key]} ui={ui} />)}</ul>
    {usage.chats.length > 0 && <>
      <h3>{t('By chat, last 30 days')}</h3>
      <ul>{usage.chats.map((chat) => <Group key={chat.conversationId} label={chat.title || t('Untitled chat')} group={chat} ui={ui} />)}</ul>
    </>}
    {usage.omittedChats > 0 && <p>{t('Older chats not listed: {count}', { count: String(usage.omittedChats) })}</p>}
    <p>{t('Permanently deleted chats are not counted. Codex and Antigravity do not report tokens for each reply.')}</p>
  </>;
}

/** Closed until asked for, so settings stay quiet; reopening reads the totals again. */
export function ChatUsagePanel({ ui }: { ui: ChatUsageUi }) {
  const t = ui.useT();
  const [open, setOpen] = useState(false);
  return <details className="difm-card difm-usage" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>{t('Chat usage')}</summary>
    {open && <UsageBody ui={ui} />}
  </details>;
}
