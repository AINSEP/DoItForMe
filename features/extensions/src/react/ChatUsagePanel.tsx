import { useEffect, useState } from 'react';
import type { useT } from '@jini-ai/ui';
import type { ChatUsage, ChatUsageByEngine, ChatUsageGroup, ChatUsageTotals } from '@difm/contracts';
import { fastApiId, fastApiLabel } from '@difm/contracts';
import { reportSettingsFailure } from './failures.js';

export type ChatUsageUi = { useT: typeof useT; readUsage: () => Promise<ChatUsage> };

const engineNames: Record<string, string> = { claude: 'Claude Code', codex: 'Codex CLI', antigravity: 'Antigravity', [fastApiId]: fastApiLabel };
const periods = [['today', 'Today'], ['sevenDays', 'Usage in the last 7 days'], ['thirtyDays', 'Usage in the last 30 days']] as const;

// English only: the translator shows an untranslated key as its English copy.
const copy = { periods: 'By period', period: 'Period', chat: 'Chat', replies: 'Replies', input: 'Tokens in', output: 'Tokens out',
  cached: 'Cached', cost: 'Cost', note: 'Cost is the engine’s estimate, not a bill.', reported: 'Replies that reported a cost: {count}',
  none: 'No chat usage yet.' } as const;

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

type Translate = ReturnType<ChatUsageUi['useT']>;

function numbers() {
  const locale = document.documentElement.lang || undefined;
  return {
    exact: new Intl.NumberFormat(locale),
    short: new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }),
    /** To the cent; an amount under a cent keeps four places so it does not read as nothing. */
    money: (value: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD',
      maximumFractionDigits: value > 0 && value < 0.01 ? 4 : 2 }).format(value),
  };
}

/** A short figure that keeps the exact one a hover away. */
function Count({ value }: { value: number }) {
  const { short, exact } = numbers();
  return <td title={exact.format(value)}>{short.format(value)}</td>;
}

function Row({ name, engine, totals, sub, ui }: { name: string; engine?: string; totals: ChatUsageTotals; sub?: boolean; ui: ChatUsageUi }) {
  const t = ui.useT();
  const { exact, money } = numbers();
  const { turns, turnsWithoutTokens, costUsd, costTurns } = totals;
  return <tr className={sub ? 'difm-usage-engine' : 'difm-usage-group'}>
    <th scope="row">{name}
      {engine && <small>{engine}</small>}
      {turnsWithoutTokens > 0 && <small>{t('Replies with no token count, not included: {count}', { count: exact.format(turnsWithoutTokens) })}</small>}
    </th>
    <Count value={turns} /><Count value={totals.inputTokens} /><Count value={totals.outputTokens} /><Count value={totals.cachedTokens} />
    <td title={costUsd === undefined ? undefined : t(copy.reported, { count: exact.format(costTurns) })}>
      {costUsd === undefined ? '—' : money(costUsd)}</td>
  </tr>;
}

function engineName({ engine, model }: ChatUsageByEngine) {
  return [engineNames[engine] ?? engine, model].filter(Boolean).join(' · ');
}

/** One engine's row would repeat the group's numbers, so only its name is added to the group. */
function GroupRows({ name, group, ui }: { name: string; group: ChatUsageGroup; ui: ChatUsageUi }) {
  const only = group.engines.length === 1 ? group.engines[0] : undefined;
  return <tbody>
    <Row name={name} engine={only && engineName(only)} totals={group} ui={ui} />
    {!only && group.engines.map((engine) => <Row key={`${engine.engine} ${engine.model ?? ''}`} sub name={engineName(engine)} totals={engine} ui={ui} />)}
  </tbody>;
}

function UsageTable({ caption, heading, rows, ui }: {
  caption: string; heading: string; rows: readonly { key: string; name: string; group: ChatUsageGroup }[]; ui: ChatUsageUi;
}) {
  const t = ui.useT();
  return <div className="difm-usage-scroll"><table>
    <caption>{caption}</caption>
    <thead><tr><th scope="col">{heading}</th>
      {[copy.replies, copy.input, copy.output, copy.cached, copy.cost].map((label) => <th key={label} scope="col">{t(label)}</th>)}
    </tr></thead>
    {rows.map(({ key, name, group }) => <GroupRows key={key} name={name} group={group} ui={ui} />)}
  </table></div>;
}

function periodRows(usage: ChatUsage, t: Translate) {
  return periods.map(([key, label]) => ({ key, name: t(label), group: usage[key] }));
}

function chatRows(usage: ChatUsage, t: Translate) {
  return usage.chats.map((chat) => ({ key: chat.conversationId, name: chat.title || t('Untitled chat'), group: chat }));
}

function UsageTables({ usage, ui }: { usage: ChatUsage; ui: ChatUsageUi }) {
  const t = ui.useT();
  return <>
    {!usage.chats.length && !usage.thirtyDays.turns && <p role="status">{t(copy.none)}</p>}
    <UsageTable ui={ui} caption={t(copy.periods)} heading={t(copy.period)} rows={periodRows(usage, t)} />
    {usage.chats.length > 0 && <UsageTable ui={ui} caption={t('By chat, last 30 days')} heading={t(copy.chat)} rows={chatRows(usage, t)} />}
    {usage.omittedChats > 0 && <p>{t('Older chats not listed: {count}', { count: String(usage.omittedChats) })}</p>}
    <p>{t(copy.note)} {t('Permanently deleted chats are not counted. Codex and Antigravity do not report tokens for each reply.')}</p>
  </>;
}

function UsageBody({ ui, useLoad = useUsage }: { ui: ChatUsageUi; useLoad?: typeof useUsage }) {
  const t = ui.useT();
  const { usage, failed, retry } = useLoad(ui.readUsage);
  if (failed) return <>
    <p role="alert">{t('Could not read chat usage.')}</p>
    <button className="difm-button" type="button" onClick={retry}>{t('Retry')}</button>
  </>;
  if (!usage) return <p role="status">{t('Reading chat usage…')}</p>;
  return <UsageTables usage={usage} ui={ui} />;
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
