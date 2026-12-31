import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { type AgentSelection, type DesktopAgentSummary } from '@difm/contracts';
import { groundedInTypedMessage, pickReviewModel } from '@difm/learning';
import { createLearningService, createLearningStore, createReviewer, migrateLearning, engineModels, readExchange, typedTurnMessage, type Message, type LearningMemory, type Reviewer, type SettledTurn } from '@difm/learning/adapters';
import { buildLearningCommands } from '@difm/learning/tools';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { sqliteClient } from '../../sqlite-client.ts';
import type { DesktopRegistry } from '../../commands/service.ts';
import type { MemoryProposalPolicy } from '@difm/chat/tools';

export type LearningEngine = {
  /** Runs one cheap review turn on the same engine and returns the reply text. */
  run: (input: { agentId: string; model: string | null; reasoning: string | null; prompt: string }) => Promise<string>;
  agents: () => readonly DesktopAgentSummary[];
  selection: () => AgentSelection | null;
  /** Starts the skill review the person can also start from a reply. */
  proposeSkill?: (turn: SettledTurn) => Promise<unknown>;
};

const reviewNotice = '[difm] Learning review failed.';
const tidyNotice = '[difm] Skill tidy-up failed.';
function logLearning(notice: string, error: unknown) {
  console.warn(notice, error instanceof Error ? error.message : 'error');
}

export async function bindLearning({ db, file, memory, registry, loadMessages, changed, now = Date.now, newId = randomUUID }: {
  db: DatabaseSync; file: string; memory: LearningMemory; registry: DesktopRegistry; changed: () => void; now?: () => number; newId?: () => string;
  loadMessages: (input: { conversationId: string }) => Promise<readonly Message[]> | readonly Message[];
}) {
  await migrateLearning({ kernel: sqliteKernel({ source: sqliteClient({ db, file }) }) });
  const service = createLearningService({ store: createLearningStore({ db }), memory, now, newId, changed });
  let engine: LearningEngine | undefined;
  let reviewer: Reviewer | undefined;
  const reviewModel = async () => {
    const selected = engine?.selection();
    const picked = selected && engineModels(engine?.agents() ?? [], selected.agentId, selected);
    if (!selected || !picked) return null;
    const settings = service.settings();
    return pickReviewModel({ agentId: selected.agentId, models: await picked.prices?.() ?? picked.models, reasoningOptions: picked.reasoningOptions, overrideModel: settings.reviewModel,
      overrideReasoning: settings.reviewReasoning, selectedModel: picked.selectedModel }).model;
  };
  for (const command of buildLearningCommands({ service, reviewModel })) registry.register(command);
  const policy: MemoryProposalPolicy = async ({ draft, runId, chatId }) => {
    const messages = chatId ? await loadMessages({ conversationId: chatId }) : [];
    const typedMessage = typedTurnMessage(messages, service.wasTyped);
    return service.applyProposal({ draft, runId, held: !groundedInTypedMessage({ proposal: draft.text, typedMessage }) });
  };
  return {
    service, policy,
    /** Called once the chat engine is ready. Reviews only start after this. */
    attachEngine: (next: LearningEngine) => {
      engine = next;
      reviewer = createReviewer({ service, report: (error) => logLearning(reviewNotice, error),
        exchange: async (turn) => readExchange(await Promise.resolve(loadMessages({ conversationId: turn.conversationId })), turn),
        models: async (agentId) => engineModels(next.agents(), agentId, next.selection()), run: next.run, proposeSkill: next.proposeSkill });
    },
    onSettled: (turn: SettledTurn) => {
      reviewer?.onSettled(turn);
      // Tidying learned skills must never fail the finished turn.
      try { service.curateIfDue(); } catch (error) { logLearning(tidyNotice, error); }
    },
    drain: async () => { await reviewer?.drain(); },
  };
}
export type DesktopLearning = Awaited<ReturnType<typeof bindLearning>>;

/** Opens the ledger and connects it to memory writes and to every saved chat turn. */
export async function startLearning({ memory, runs, ...ports }: Omit<Parameters<typeof bindLearning>[0], 'memory'> & {
  memory: {
    raw: LearningMemory; setProposalPolicy: (policy: MemoryProposalPolicy) => void;
    setManualSaveHandler: (save: (id: string) => void) => void;
  };
  runs: { onSettled: (listener: (turn: SettledTurn) => void) => void };
}) {
  const learning = await bindLearning({ ...ports, memory: memory.raw });
  memory.setProposalPolicy(learning.policy);
  memory.setManualSaveHandler(learning.service.memorySavedManually);
  runs.onSettled(learning.onSettled);
  return learning;
}
