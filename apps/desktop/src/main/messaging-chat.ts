import { randomUUID } from 'node:crypto';
import { MAX_CONVERSATION_TITLE_LENGTH } from '@jini-ai/chat';
import type { ChatDatabasePorts } from './chat-database.ts';
import { desktopToolProfile } from './desktop-agent-turn-policy.ts';
import { streamChatRun } from './chat-run-stream.ts';
import type { Reply } from './chat-run-projection.ts';
import type { DesktopChat } from './desktop-chat-main.ts';
import { usesScopedChatMcp } from './desktop-agent-turn-policy.ts';
import type { createAgentSelectionStore } from './desktop-agent-selection.ts';

type Ports = {
  conversations: ChatDatabasePorts['conversations'];
  selection: ReturnType<typeof createAgentSelectionStore>;
  chat: () => Promise<DesktopChat>;
};

function bindAnswer({ conversations, selection, chat }: Ports) {
  return async ({ conversationId, text, signal }: { conversationId: string; text: string; signal: AbortSignal }) => {
    const selected = selection.read();
    if (!selected || !usesScopedChatMcp({ id: selected.agentId })) return;
    const { agentId, model, reasoning } = selected;
    const { host, isAgentInstalled } = await chat();
    if (!isAgentInstalled({ id: agentId }) || signal.aborted) return;
    const { runId } = await host.startTurn({ prompt: text, agentId }, {
      conversationId, model, reasoning, scope: { externalWritesAllowed: false, channelMessage: true, libraryChatId: conversationId, toolProfile: desktopToolProfile({ id: agentId }) },
    });
    const cancel = () => { void host.lifecycle.cancel({ runId, reason: 'The messaging turn stopped.' }).catch(() => {}); };
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(desktopToolProfile({ id: agentId }) === 'full' ? 10 * 60_000 : 90_000)]);
    deadline.addEventListener('abort', cancel, { once: true });
    try {
      deadline.throwIfAborted();
      let finish!: (reply: Reply) => void;
      const result = new Promise<Reply>((resolve) => { finish = resolve; });
      await streamChatRun({ lifecycle: host.lifecycle, runId, agentId, stopSignal: deadline, finish });
      await host.lifecycle.waitForTerminal({ runId }, { signal: deadline });
      deadline.throwIfAborted();
      const { content, status, events } = await result;
      await conversations.saveMessage({ conversationId, message: { id: runId, role: 'assistant', content, runStatus: status, agentId, events } });
    } catch (error) {
      cancel();
      throw error;
    } finally {
      deadline.removeEventListener('abort', cancel);
    }
  };
}

export function bindIncomingChat(ports: Ports) {
  const { conversations } = ports;
  const answer = bindAnswer(ports);
  const controller = new AbortController();
  let pending: Promise<void> | undefined;
  return {
    receive: async ({ channel, text, signal }: { channel: string; text: string; signal: AbortSignal }) => {
      signal.throwIfAborted();
      const { id: conversationId } = await conversations.create({});
      try {
        signal.throwIfAborted();
        await conversations.saveMessage({ conversationId, message: { id: randomUUID(), role: 'user', content: text } });
      } catch (error) {
        await Promise.resolve(conversations.remove({ id: conversationId })).catch(() => {});
        throw error;
      }
      const title = `${channel} · ${text.trim().split('\n', 1)[0]}`.slice(0, MAX_CONVERSATION_TITLE_LENGTH);
      await Promise.resolve(conversations.rename({ id: conversationId, title })).catch(() => {});
      if (!pending && !controller.signal.aborted) {
        // The webhook request can close as soon as the message is stored.
        pending = answer({ conversationId, text, signal: controller.signal }).catch(() => {
          console.warn('[difm] Could not finish an incoming messaging turn.');
        }).finally(() => { pending = undefined; });
      }
    },
    drain: () => pending ?? Promise.resolve(),
    stop: () => controller.abort(),
  };
}
