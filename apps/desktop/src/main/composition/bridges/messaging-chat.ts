import type { ChatFailureReporter } from '@difm/contracts';
import { redactSecrets } from '../../../contracts/redaction.ts';
import { fastApiId } from '../../../contracts/fast-api.ts';
import { randomUUID } from 'node:crypto';
import { MAX_CONVERSATION_TITLE_LENGTH } from '@jini-ai/chat';
import { appToolEngineNotice, missingEngineNotice } from '@difm/chat';
import type { ChatDatabasePorts } from '../../chat-database.ts';
import { streamChatRun, type Reply } from './chat-adapters.ts';
import type { DesktopChat } from '../../desktop-chat-main.ts';
import type { IncomingText } from '@difm/messaging-notify';
import { backgroundToolProfile, usesScopedChatMcp } from '../../desktop-agent-turn-policy.ts';
import type { createAgentSelectionStore } from '../../desktop-agent-selection.ts';

type Ports = {
  conversations: ChatDatabasePorts['conversations'];
  selection: Pick<ReturnType<typeof createAgentSelectionStore>, 'read'>;
  chat: () => Promise<DesktopChat>;
  report?: ChatFailureReporter;
};

function bindAnswer({ conversations, selection, chat, report }: Ports) {
  return async ({ conversationId, text, signal }: { conversationId: string; text: string; signal: AbortSignal }) => {
    const selected = selection.read() ?? { agentId: 'codex' };
    const { agentId, model, reasoning } = selected;
    const { host, isAgentInstalled } = await chat();
    if (signal.aborted) return;
    if (!isAgentInstalled({ id: agentId })) return missingEngineNotice(agentId);
    if (agentId !== fastApiId && !usesScopedChatMcp({ id: agentId, model })) return appToolEngineNotice;
    const { runId } = await host.startTurn({ prompt: text, agentId }, {
      conversationId, model, reasoning, scope: { externalWritesAllowed: false, channelMessage: true, libraryChatId: conversationId, toolProfile: backgroundToolProfile({ id: agentId, model }) },
    });
    const cancel = () => { void host.lifecycle.cancel({ runId, reason: 'The messaging turn stopped.' }).catch((error: unknown) => report?.({ operation: 'messaging.chat.cancel', error })); };
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(backgroundToolProfile({ id: agentId, model }) === 'full' ? 10 * 60_000 : 90_000)]);
    deadline.addEventListener('abort', cancel, { once: true });
    try {
      deadline.throwIfAborted();
      let finish!: (reply: Reply) => void;
      const result = new Promise<Reply>((resolve) => { finish = resolve; });
      await streamChatRun({ lifecycle: host.lifecycle, runId, agentId, stopSignal: deadline, finish });
      await host.lifecycle.waitForTerminal({ runId }, { signal: deadline });
      deadline.throwIfAborted();
      const { content, status, events, cutOff } = await result;
      await conversations.saveMessage({ conversationId, message: { id: runId, runId, role: 'assistant', content, runStatus: status, agentId, events } });
      if (status !== 'succeeded') return undefined;
      // Channel replies are shortened from the end, so the cut-off notice has to lead.
      return cutOff ? `${cutOff}\n\n${content.trim()}` : content.trim();
    } catch (error) {
      cancel();
      throw error;
    } finally {
      deadline.removeEventListener('abort', cancel);
    }
  };
}

function channelText(content: string) {
  if (content.length <= 1800) return content;
  return content.slice(0, 1799).replace(/[\uD800-\uDBFF]$/u, '') + '…';
}

export function bindIncomingChat(ports: Ports) {
  const { conversations } = ports;
  const answer = bindAnswer(ports);
  const controller = new AbortController();
  let pending: Promise<void> | undefined;
  let queued = 0;
  const queue = (work: () => Promise<void>) => {
    queued++;
    const next = (pending ?? Promise.resolve()).then(work).catch((error: unknown) => {
      if (!controller.signal.aborted) ports.report?.({ operation: 'messaging.chat', error });
    }).finally(() => {
      queued--;
      if (pending === next) pending = undefined;
    });
    pending = next;
    return next;
  };
  return {
    receive: async ({ channel, text: rawText, signal, reply, voice }: IncomingText) => {
      const text = redactSecrets({ input: rawText });
      signal.throwIfAborted();
      const { id: conversationId } = await conversations.create({});
      try {
        signal.throwIfAborted();
        await conversations.saveMessage({ conversationId, message: { id: randomUUID(), role: 'user', content: text } });
      } catch (error) {
        await Promise.resolve(conversations.remove({ id: conversationId })).catch((error: unknown) => ports.report?.({ operation: 'messaging.chat.cleanup', error }));
        throw error;
      }
      const title = `${channel} · ${text.trim().split('\n', 1)[0]}`.slice(0, MAX_CONVERSATION_TITLE_LENGTH);
      await Promise.resolve(conversations.rename({ id: conversationId, title })).catch((error: unknown) => ports.report?.({ operation: 'messaging.chat.rename', error }));
      if (controller.signal.aborted || queued >= 24) return;
      // Voice notes and replying channels stop with their channel session as well as on shutdown.
      const active = reply || voice ? AbortSignal.any([signal, controller.signal]) : controller.signal;
      const job = queue(async () => {
        if (active.aborted) return;
        const response = await answer({ conversationId, text, signal: active });
        if (reply && response && !active.aborted) {
          const delivery = await reply(channelText(response));
          if (delivery.kind !== 'delivered') console.warn('[difm] Channel reply outcome:', delivery.kind);
        }
      });
      if (voice) await job;
    },
    drain: () => pending ?? Promise.resolve(),
    stop: () => controller.abort(),
  };
}
