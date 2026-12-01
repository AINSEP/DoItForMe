import type { JobContext } from './types.js';

export const defaultChatThresholdBytes = 2_000_000_000;
export type RetainedChat = { id: string; title: string | null };
export type ChatRetentionPort = {
  occupiedBytes: () => number;
  removeOldest: (input: { beforeRemove: (input: RetainedChat) => void }) => RetainedChat | undefined;
};

function describeChat({ id, title }: RetainedChat) {
  return title ? `${title.slice(0, 220)} (${id})` : id;
}

export async function runChatRetention({ thresholdBytes = defaultChatThresholdBytes, chats, context, yieldControl }: {
  thresholdBytes?: number; chats: ChatRetentionPort; context: JobContext; yieldControl: () => Promise<void>;
}) {
  if (!Number.isSafeInteger(thresholdBytes) || thresholdBytes < 1) throw new Error('Enter a positive chat retention threshold.');
  let removed = 0;
  let bytes = chats.occupiedBytes();
  while (bytes > thresholdBytes && removed < 25) {
    context.check();
    const chat = chats.removeOldest({ beforeRemove: (candidate) => context.record({ text: `Removing ${describeChat(candidate)}` }) });
    if (!chat) break;
    context.record({ text: `Removed ${describeChat(chat)}` });
    removed += 1;
    bytes = chats.occupiedBytes();
    await yieldControl();
  }
  const size = `${Math.ceil(bytes / 1_000_000).toLocaleString()} MB occupied`;
  const remainder = bytes > thresholdBytes ? ' The database is still above the threshold.' : '';
  return { summary: `Removed ${removed} chat${removed === 1 ? '' : 's'}. ${size}.${remainder}` };
}
