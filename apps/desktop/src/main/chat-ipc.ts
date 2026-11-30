import { randomUUID } from 'node:crypto';
import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron';
import { CHAT_CHANNELS, CODEX_AGENT_ID, type ChatEvent, type ChatStart } from '../contracts/bridge.ts';
import type { DesktopChat } from './desktop-chat-main.ts';
import { streamChatRun } from './chat-run-stream.ts';

interface ChatIpcPorts {
  ipcMain: Pick<IpcMain, 'handle'>;
  ready: Promise<DesktopChat>;
  ownContents: () => WebContents | undefined;
  isTrustedFrame: (input: { frameUrl: string }) => boolean;
}

interface ActiveTurn {
  sender: WebContents;
  runId?: string;
}

function assertChatSender({ event, ports }: { event: IpcMainInvokeEvent; ports: ChatIpcPorts }): void {
  const frame = event.senderFrame;
  if (event.sender !== ports.ownContents() || !frame || frame.parent !== null || !ports.isTrustedFrame({ frameUrl: frame.url })) {
    throw new Error('Rejected chat request from an untrusted frame.');
  }
}

function readStart({ input }: { input: Partial<ChatStart> | null }): ChatStart {
  const requestId = input?.requestId;
  const prompt = typeof input?.prompt === 'string' ? input.prompt.trim() : '';
  if (typeof requestId !== 'string' || requestId.length === 0 || requestId.length > 80 || !prompt || prompt.length > 32_000) {
    throw new Error('A chat message must contain 1 to 32,000 characters.');
  }
  return { requestId, prompt };
}

async function startChat({ chat, event, input, turn, clear, push }: {
  chat: DesktopChat; event: IpcMainInvokeEvent; input: ChatStart; turn: ActiveTurn;
  clear: () => void; push: (message: ChatEvent) => void;
}): Promise<{ runId: string }> {
  const { host, conversations } = chat;
  const { sender } = event;
  if (sender.isDestroyed()) throw new Error('The assistant window closed.');
  const { id: conversationId } = await conversations.create({});
  await conversations.saveMessage({ conversationId, message: { id: randomUUID(), role: 'user', content: input.prompt } });
  const { runId } = await host.startTurn({ prompt: input.prompt, agentId: CODEX_AGENT_ID }, { conversationId });
  turn.runId = runId;
  const cancel = () => host.lifecycle.cancel({ runId, reason: 'The assistant window closed.' });
  const destroyed = () => { void cancel().catch((error: unknown) => console.error('[difm] Could not stop Codex', error)); };
  if (sender.isDestroyed()) destroyed();
  else sender.once('destroyed', destroyed);
  const release = () => { sender.removeListener('destroyed', destroyed); clear(); };
  try {
    await streamChatRun({
      lifecycle: host.lifecycle, runId, requestId: input.requestId, push,
      finish: ({ content, status }) => {
        release();
        const message = { id: runId, role: 'assistant', content, runStatus: status, agentId: CODEX_AGENT_ID } as const;
        void Promise.resolve().then(() => conversations.saveMessage({ conversationId, message })).catch((error: unknown) => {
          console.error('[difm] Could not save the Codex reply', error);
        });
      },
    });
  } catch (error) {
    release();
    await cancel();
    throw error;
  }
  return { runId };
}

function pushToFrame({ event, ports, message }: { event: IpcMainInvokeEvent; ports: ChatIpcPorts; message: ChatEvent }): void {
  const { sender, senderFrame } = event;
  if (sender.isDestroyed() || !senderFrame || senderFrame.detached || senderFrame !== sender.mainFrame) return;
  if (ports.isTrustedFrame({ frameUrl: senderFrame.url })) sender.send(CHAT_CHANNELS.event, message);
}

export function registerChatIpc(ports: ChatIpcPorts): void {
  let active: ActiveTurn | undefined;
  ports.ipcMain.handle(CHAT_CHANNELS.start, async (event, raw: Partial<ChatStart> | null) => {
    assertChatSender({ event, ports });
    const input = readStart({ input: raw });
    if (active) throw new Error('Codex is still finishing the previous reply.');
    const turn = { sender: event.sender };
    active = turn;
    const clear = () => { if (active === turn) active = undefined; };
    try {
      const chat = await ports.ready;
      return await startChat({ chat, event, input, turn, clear, push: (message) => pushToFrame({ event, ports, message }) });
    } catch (error) {
      clear();
      throw error;
    }
  });
  ports.ipcMain.handle(CHAT_CHANNELS.stop, async (event, input: { runId?: unknown } | null) => {
    assertChatSender({ event, ports });
    const turn = active;
    if (!turn?.runId || turn.sender !== event.sender || turn.runId !== input?.runId) return;
    await (await ports.ready).host.lifecycle.cancel({ runId: turn.runId, reason: 'Stopped by the user.' });
  });
  ports.ipcMain.handle(CHAT_CHANNELS.inventory, async (event, input: { rescan?: unknown } | null) => {
    assertChatSender({ event, ports });
    return (await ports.ready).listAgents({ rescan: input?.rescan === true });
  });
}
