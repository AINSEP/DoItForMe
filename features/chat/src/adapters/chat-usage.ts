import { createHash } from 'node:crypto';
import { redactSecrets, type ChatUsage, type ChatUsageGroup, type ChatUsageTotals } from '@difm/contracts';
import { turnUsage } from '@jini-ai/chat';
import { parseUsageEvent } from '@jini-ai/chat/core/run-events';

type Payload = Record<string, unknown>;
type UsagePayload = Parameters<typeof parseUsageEvent>[0]['payload'];
export type UsageRun = { runId: string; conversationId: string; engine: string | null; at: number };
export type ChatUsageTurn = {
  conversationId: string; engine: string; model?: string; at: number;
  tokens?: { input: number; output: number; cached: number };
  costUsd?: number;
};

export const dayMs = 86_400_000;
const maxChats = 20;
// Codex and Antigravity can report a running total for the whole resumed conversation, or only the
// last model call. Neither is a count for one turn, so their tokens stay out of every total.
const withoutTurnCounts = new Set(['codex', 'antigravity']);

const count = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;

function tokensOf(payload: Payload) {
  const usage = (payload['usage'] ?? {}) as Payload;
  const input = count(usage['input_tokens']);
  const output = count(usage['output_tokens']);
  if (input === undefined || output === undefined) return undefined;
  // Claude reports cache writes and reads beside input_tokens rather than inside it.
  return { input: input + (count(usage['cache_creation_input_tokens']) ?? 0), output,
    cached: count(usage['cache_read_input_tokens']) ?? count(usage['cached_read_tokens']) ?? 0 };
}

function turnTokens(engine: string, payloads: Payload[]) {
  if (withoutTurnCounts.has(engine)) return undefined;
  const counted = payloads.flatMap((payload) => tokensOf(payload) ?? []);
  if (!counted.length) return undefined;
  return counted.reduce((total, next) => ({ input: total.input + next.input,
    output: total.output + next.output, cached: total.cached + next.cached }));
}

export type CostReading = { kind: 'usage'; costSessionId: string; costUsd?: number; cumulativeCostUsd?: number };

export function projectUsage(run: UsageRun, events: Payload[]) {
  const engine = run.engine ?? 'unknown';
  const usage = events.filter((payload) => payload['type'] === 'usage');
  const model = events.find((payload) => typeof payload['model'] === 'string')?.['model'] as string | undefined;
  const readings = new Map<string, CostReading[]>();
  const direct = [];
  for (const payload of usage) {
    const event = parseUsageEvent({ payload: payload as UsagePayload });
    if (event.kind !== 'usage') continue;
    if (!event.costSessionId) { direct.push(event); continue; }
    const key = createHash('sha256').update(JSON.stringify([engine, event.costSessionId])).digest('hex');
    const reading: CostReading = { kind: 'usage', costSessionId: key, costUsd: event.costUsd, cumulativeCostUsd: event.cumulativeCostUsd };
    const previous = readings.get(key);
    if (previous) previous.push(reading);
    else readings.set(key, [reading]);
  }
  const costUsd = turnUsage({ events: direct })?.costUsd;
  return { engine, model: model && redactSecrets({ input: model }), tokens: turnTokens(engine, usage), costUsd, readings };
}

function addTurn(total: ChatUsageTotals, { tokens, costUsd }: ChatUsageTurn) {
  total.turns += 1;
  total.turnsWithoutTokens += tokens ? 0 : 1;
  total.inputTokens += tokens?.input ?? 0;
  total.outputTokens += tokens?.output ?? 0;
  total.cachedTokens += tokens?.cached ?? 0;
  if (costUsd !== undefined) {
    total.costTurns += 1;
    total.costUsd = (total.costUsd ?? 0) + costUsd;
  }
  return total;
}

function totals(turns: ChatUsageTurn[]): ChatUsageTotals {
  return turns.reduce<ChatUsageTotals>(addTurn, { turns: 0, turnsWithoutTokens: 0, inputTokens: 0,
    outputTokens: 0, cachedTokens: 0, costTurns: 0 });
}

function groupBy(turns: ChatUsageTurn[], key: (turn: ChatUsageTurn) => string) {
  const groups = new Map<string, ChatUsageTurn[]>();
  for (const turn of turns) {
    const id = key(turn);
    const list = groups.get(id);
    if (list) list.push(turn);
    else groups.set(id, [turn]);
  }
  return [...groups.values()];
}

function group(turns: ChatUsageTurn[]): ChatUsageGroup {
  return { ...totals(turns), engines: groupBy(turns, ({ engine, model }) => JSON.stringify([engine, model ?? '']))
    .map((list) => ({ engine: list[0]!.engine, model: list[0]!.model, ...totals(list) })) };
}

/** `turns` must be oldest first. */
export function summarizeChatUsage({ turns, now, conversationId, title }: {
  turns: ChatUsageTurn[]; now: number; conversationId?: string;
  /** Returns undefined for a chat that is no longer listed. */
  title: (conversationId: string) => { title: string | null } | undefined;
}): ChatUsage {
  const scoped = conversationId ? turns.filter((turn) => turn.conversationId === conversationId) : turns;
  const since = (start: number) => scoped.filter((turn) => turn.at >= start);
  const recent = conversationId ? scoped : since(now - 30 * dayMs);
  const chats = groupBy(recent, (turn) => turn.conversationId)
    .sort((a, b) => b.at(-1)!.at - a.at(-1)!.at)
    .flatMap((list) => {
      const id = list[0]!.conversationId;
      const chat = title(id);
      return chat ? [{ conversationId: id, title: chat.title, ...group(list) }] : [];
    });
  return {
    today: group(since(new Date(now).setHours(0, 0, 0, 0))),
    sevenDays: group(since(now - 7 * dayMs)),
    thirtyDays: group(since(now - 30 * dayMs)),
    chats: chats.slice(0, maxChats),
    omittedChats: Math.max(0, chats.length - maxChats),
  };
}

// Legacy reader rationale for the migration and the windowing regression fixtures.

// Saving a message bumps the chat's updated_at, so the first test skips old chats without reading their messages.

/**
 * Totals from the run event log. Call only after chat history is ready: the log's table is created then.
 * Without a conversationId it reads every run of each chat used in the last 30 days, older runs included,
 * so a session's cumulative cost is not charged whole to its first turn inside the window.
 */
