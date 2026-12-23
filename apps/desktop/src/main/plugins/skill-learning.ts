import { bindSkillLearning as bindLearning } from '../composition/bridges/extensions-adapters.ts';
import type { DesktopChat } from '../desktop-chat-main.ts';
import { type Reply, streamChatRun } from '../composition/bridges/chat-adapters.ts';

async function reviewTurn({ host, agentId, model, prompt }: { host: DesktopChat['host']; agentId: string; model?: string; prompt: string }) {
  const { runId } = await host.startTurn({ agentId, prompt }, { model, scope: { skillLearning: true, externalWritesAllowed: false } });
  const signal = AbortSignal.timeout(120_000);
  let finish!: (reply: Reply) => void;
  const reply = new Promise<Reply>((resolve) => { finish = resolve; });
  try {
    await streamChatRun({ lifecycle: host.lifecycle, runId, agentId, finish });
    await host.lifecycle.waitForTerminal({ runId }, { signal });
    const result = await reply;
    if (result.status === 'canceled') throw new DOMException('The skill review was cancelled.', 'AbortError');
    if (result.status !== 'succeeded' || result.cutOff) throw new Error('The skill review turn failed.');
    return result;
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) await cancelReview(host, runId);
    throw error;
  }
}

export function bindSkillLearning({ chat, ...ports }: Omit<Parameters<typeof bindLearning>[0], 'chat'> & { chat: () => Promise<DesktopChat> }) {
  return bindLearning({ ...ports, chat: async () => {
    const { host, isAgentInstalled, supportsFastModel } = await chat();
    return { isAgentInstalled, supportsFastModel, review: (turn) => reviewTurn({ ...turn, host }) };
  } });
}

async function cancelReview(host: DesktopChat['host'], runId: string) {
  const reason = 'Skill review stopped.';
  await host.lifecycle.cancel({ runId, reason }).catch(reportCancelFailure);
}

function reportCancelFailure(error: unknown) {
  if (error instanceof Error && error.name === 'AbortError') return;
  console.warn('[difm] Could not cancel a skill review.', error instanceof Error ? 'error' : 'rejection');
}
