import { fastApiId, type ApprovalSubject, type BrowserAccess, type ChatFailureReporter, type ChatReplyEvent, type ChatRunStreamPort, type ChatToolProfile } from '@difm/contracts';
import type { JobContext } from '@difm/scheduler';
import type { ScheduledEngine } from './run-prompt.ts';

type RunEvent = Parameters<Parameters<ChatRunStreamPort['stream']>[0]['onEvent']>[0];
type Reply = { status: string; content: string; events: readonly ChatReplyEvent[]; cutOff?: string };
type Lifecycle = ChatRunStreamPort & {
  cancel(input: { runId: string; reason: string }): Promise<unknown>;
  waitForTerminal(input: { runId: string }, options: { signal: AbortSignal }): Promise<unknown>;
};
type ScheduledChat = {
  isAgentInstalled(input: { id: string }): boolean;
  supportsFastModel?(model: string | undefined): boolean;
  host: {
    startTurn(input: { prompt: string; agentId: string }, options: {
      model?: string;
      scope: { externalWritesAllowed: false; scheduled: true; browserAccess: BrowserAccess; libraryChatId: string; scheduleApproval?: (subject: ApprovalSubject) => boolean | Promise<boolean>; reportProgress: (text: string) => void; toolProfile: ChatToolProfile };
    }): Promise<{ runId: string }>;
    lifecycle: Lifecycle;
  };
};
type Ports = {
  chat: () => Promise<ScheduledChat>;
  toolProfile: (input: { id: string; model?: string }) => ChatToolProfile;
  report?: ChatFailureReporter;
  tokenLimit?: (runId: string) => void;
  streamChatRun(ports: {
    lifecycle: ChatRunStreamPort; runId: string; agentId: string;
    finish: (reply: Reply) => void; observe: (event: RunEvent) => void;
  }): Promise<void>;
};

function usedTokens(event: RunEvent) {
  if (event.kind !== 'agent' || event.payload.type !== 'usage') return;
  const { usage } = event.payload;
  return (usage?.input_tokens ?? 0) + (usage?.output_tokens ?? 0);
}

function monitorUsage({ context, cancel, report }: { context: JobContext; cancel: () => void; report?: ChatFailureReporter }) {
  let recorded = 0;
  return (event: RunEvent) => {
    const total = usedTokens(event);
    if (total === undefined || !Number.isSafeInteger(total) || total <= recorded) return;
    try { context.reserve({ tokens: total - recorded, costMicros: 0 }); recorded = total; }
    catch (error) {
      cancel();
      if (!context.signal.aborted) report?.({ operation: 'schedule.engine_usage', error });
    }
  };
}

export function bindScheduledEngine({ chat, toolProfile, streamChatRun, report, tokenLimit }: Ports): ScheduledEngine {
  return async ({ engine, model, prompt, context, browserAccess, approve }) => {
    const { host, isAgentInstalled, supportsFastModel } = await chat();
    if (engine === fastApiId && !supportsFastModel?.(model)) throw new Error('Save an API key for the scheduled preset in Secrets → API keys.');
    if (!isAgentInstalled({ id: engine })) throw new Error('The selected engine is unavailable. Check its installation and sign-in.');
    context.check();
    const { runId } = await host.startTurn({ prompt, agentId: engine }, {
      model, scope: { externalWritesAllowed: false, scheduled: true, browserAccess, libraryChatId: context.scheduleId, scheduleApproval: approve, reportProgress: (text) => context.record({ text }), toolProfile: toolProfile({ id: engine, model }) },
    });
    let cancelled = false;
    const cancel = () => {
      if (cancelled) return;
      cancelled = true;
      const limited = context.signal.reason instanceof Error && context.signal.reason.message === 'Token limit reached.';
      if (limited) tokenLimit?.(runId);
      void host.lifecycle.cancel({ runId, reason: limited ? 'Token limit reached.' : 'The schedule stopped.' }).catch((error: unknown) =>
        report?.({ operation: 'schedule.engine_cancel', error }));
    };
    const { signal } = context;
    signal.addEventListener('abort', cancel, { once: true });
    let finish!: (reply: Reply) => void;
    const reply = new Promise<Reply>((resolve) => { finish = resolve; });
    try {
      context.check();
      await streamChatRun({ lifecycle: host.lifecycle, runId, agentId: engine, finish,
        observe: monitorUsage({ context, cancel, report }) });
      await host.lifecycle.waitForTerminal({ runId }, { signal });
      const result = await reply;
      context.check();
      if (result.status !== 'succeeded' || result.cutOff) {
        const detail = result.events.find((event) => event.kind === 'status');
        throw new Error(detail?.kind === 'status' ? detail.label : 'The engine could not finish the prompt.');
      }
      return result.content;
    } catch (error) { cancel(); throw error; }
    finally { signal.removeEventListener('abort', cancel); }
  };
}
