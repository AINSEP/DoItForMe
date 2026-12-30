import type { AgentSelection, DesktopAgentSummary } from '@difm/contracts';
import type { DesktopChat } from '../desktop-chat-main.ts';
import { type Reply, streamChatRun } from '../composition/bridges/chat-adapters.ts';
import type { DesktopLearning } from '../composition/slices/learning.ts';

type Ports = { chat: () => Promise<DesktopChat>; available: () => readonly DesktopAgentSummary[]; selection: () => AgentSelection | null };

/** One review turn on the user's own engine. It is text only and can write nothing outside the reply. */
async function reviewTurn({ host, agentId, model, reasoning, prompt }: { host: DesktopChat['host']; agentId: string; model: string | null; reasoning: string | null; prompt: string }) {
  const { runId } = await host.startTurn({ agentId, prompt }, { model: model ?? undefined, reasoning: reasoning ?? undefined, scope: { skillLearning: true, externalWritesAllowed: false } });
  const signal = AbortSignal.timeout(120_000);
  let finish!: (reply: Reply) => void;
  const reply = new Promise<Reply>((resolve) => { finish = resolve; });
  try {
    await streamChatRun({ lifecycle: host.lifecycle, runId, agentId, finish });
    await host.lifecycle.waitForTerminal({ runId }, { signal });
    const result = await reply;
    if (result.status !== 'succeeded' || result.cutOff) throw new Error('The learning review turn failed.');
    return result.content;
  } catch (error) {
    await stopReview(host, runId, error);
    throw error;
  }
}

function stopReview(host: DesktopChat['host'], runId: string, cause: unknown) {
  const reason = cause instanceof Error ? cause.message : String(cause);
  return host.lifecycle.cancel({ runId, reason }).catch((cancelFailure: unknown) => cancelFailure);
}

/** Attaches the review engine once chat is ready, and returns one drain for shutdown. */
export function startSelfLearning({ chat, available, selection, learning, skills }: Ports & { learning: DesktopLearning; skills: {
  correct: (reference: { runId: string; conversationId: string }) => Promise<unknown>;
  drain: () => Promise<unknown>;
} }) {
  let host: DesktopChat['host'] | undefined;
  void chat().then((ready) => { host = ready.host; }, () => undefined);
  learning.attachEngine({
    agents: available, selection,
    proposeSkill: ({ runId, conversationId }) => skills.correct({ runId, conversationId }),
    run: async (input) => {
      if (!host) throw new Error('The chat engine is not ready.');
      return reviewTurn({ ...input, host });
    },
  });
  // In order: a last review can still start a skill draft, which skills.drain must then wait for.
  return { drain: async () => { await learning.drain(); await skills.drain(); } };
}
