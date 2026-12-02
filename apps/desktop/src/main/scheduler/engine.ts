import { fastApiId } from '../../contracts/fast-api.ts';
import type { JobContext } from '@difm/scheduler';
import type { RunProtocolEvent } from '@jini-ai/protocol';
import type { DesktopChat } from '../desktop-chat-main.ts';
import { backgroundToolProfile } from '../desktop-agent-turn-policy.ts';
import { streamChatRun } from '../chat-run-stream.ts';
import type { Reply } from '../chat-run-projection.ts';
import type { ScheduledEngine } from './run-prompt.ts';

function monitorUsage({ context, cancel }: { context: JobContext; cancel: () => void }) {
  let recorded = 0;
  return (event: RunProtocolEvent) => {
    if (event.kind !== 'agent' || event.payload.type !== 'usage') return;
    const { usage } = event.payload;
    const total = (usage?.input_tokens ?? 0) + (usage?.output_tokens ?? 0);
    if (!Number.isSafeInteger(total) || total <= recorded) return;
    try { context.reserve({ tokens: total - recorded, costMicros: 0 }); recorded = total; }
    catch { cancel(); }
  };
}

export function bindScheduledEngine({ chat }: { chat: () => Promise<DesktopChat> }): ScheduledEngine {
  return async ({ engine, model, prompt, context }) => {
    const { host, isAgentInstalled, supportsFastModel } = await chat();
    if (engine === fastApiId && !supportsFastModel?.(model)) throw new Error('Save an API key for the scheduled preset in Secrets → API keys.');
    if (!isAgentInstalled({ id: engine })) throw new Error('The selected engine is unavailable. Check its installation and sign-in.');
    context.check();
    const { runId } = await host.startTurn({ prompt, agentId: engine }, {
      model, scope: { externalWritesAllowed: false, scheduled: true, libraryChatId: context.scheduleId, reportProgress: (text) => context.record({ text }), toolProfile: backgroundToolProfile({ id: engine }) },
    });
    const cancel = () => { void host.lifecycle.cancel({ runId, reason: 'The schedule stopped.' }).catch(() => {}); };
    const { signal } = context;
    signal.addEventListener('abort', cancel, { once: true });
    let finish!: (reply: Reply) => void;
    const reply = new Promise<Reply>((resolve) => { finish = resolve; });
    try {
      context.check();
      await streamChatRun({ lifecycle: host.lifecycle, runId, agentId: engine, finish,
        observe: monitorUsage({ context, cancel }) });
      await host.lifecycle.waitForTerminal({ runId }, { signal });
      const result = await reply;
      context.check();
      if (result.status !== 'succeeded') {
        const detail = result.events.find((event) => event.kind === 'status');
        throw new Error(detail?.kind === 'status' ? detail.label : 'The engine could not finish the prompt.');
      }
      return result.content;
    } catch (error) { cancel(); throw error; }
    finally { signal.removeEventListener('abort', cancel); }
  };
}
