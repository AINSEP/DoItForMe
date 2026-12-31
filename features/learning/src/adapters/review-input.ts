import { fetchModelCatalog, getModelInfo, type AgentHarnessProvider } from '@jini-ai/agent-harness';
import { fastApiId, redactSecrets, type AgentSelection, type DesktopAgentSummary } from '@difm/contracts';
import type { ReviewExchange } from '../core/review-prompt.js';
import { userWords } from '../core/user-words.js';
import type { EngineModels, SettledTurn } from './review.js';

export type Message = { id: string; role: string; content: string; runId?: string; runStatus?: string; attachments?: readonly unknown[] };

const clip = (text: string) => redactSecrets({ input: text }).slice(0, 4_000);

export function readExchange(messages: readonly Message[], turn: Pick<SettledTurn, 'messageId' | 'runId'>): (ReviewExchange & { successfulTurns: number; userMessageId: string }) | undefined {
  const index = messages.findIndex((message) => message.role === 'assistant' && (message.id === turn.messageId || message.runId === turn.runId));
  const reply = messages[index];
  if (!reply) return undefined;
  const before = messages.slice(0, index);
  const user = before.findLast(({ role }) => role === 'user');
  if (!user) return undefined;
  const previous = before.slice(0, before.lastIndexOf(user)).findLast(({ role }) => role === 'assistant');
  return { userMessageId: user.id, user: clip(user.content), assistant: clip(reply.content), ...(previous ? { previousAssistant: clip(previous.content) } : {}),
    successfulTurns: messages.filter(({ role, runStatus }) => role === 'assistant' && runStatus === 'succeeded').length };
}

/** This turn's message when the person typed it, with nothing pasted or attached. */
export function typedTurnMessage(messages: readonly Message[], typed: (id: string) => boolean) {
  const message = messages.findLast(({ role }) => role === 'user');
  if (!message || message.attachments?.length) return undefined;
  return userWords({ messages: [message], typed }).held ? undefined : message.content;
}

const providers: Record<string, AgentHarnessProvider> = { claude: 'anthropic', codex: 'openai', antigravity: 'google', gemini: 'google' };

export async function pricedModels(agentId: string, models: readonly { id: string; resolvedId?: string | undefined }[], load = fetchModelCatalog) {
  const provider = providers[agentId];
  if (!provider || models.length < 2) return models;
  // Share the single download within this decision only. No key goes to the public catalog.
  const catalog = load();
  return Promise.all(models.map(async (row) => {
    const { id, resolvedId } = row;
    const info = await getModelInfo(provider, resolvedId ?? id, { loadCatalog: () => catalog });
    return { ...row, cost: info?.cost };
  })).catch((error: unknown) => {
    if (error instanceof Error) return models;
    throw error;
  });
}

export function engineModels(agents: readonly DesktopAgentSummary[], agentId: string, selection: AgentSelection | null): EngineModels | undefined {
  const agent = agents.find(({ id }) => id === agentId);
  if (!agent?.available) return undefined;
  // A skipped review must not download the catalog.
  return { models: agent.models, prices: () => pricedModels(agentId, agent.models),
    reasoningOptions: (agent.reasoningOptions ?? []).map(({ id }) => id), selectedModel: selection?.agentId === agentId ? selection.model ?? null : null, fastApiOnly: agentId === fastApiId };
}
