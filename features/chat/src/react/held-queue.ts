import { useMemo, useState } from 'react';
import type { ChatAttachment } from '@jini-ai/chat';
import type { UseChatPaneOptions, UseChatPaneResult } from '@jini-ai/chat/react/chat-pane';
import { reportRendererFailure } from './failures.js';

type QueuedInput = UseChatPaneResult['queuedMessages'][number];
/** The whole queued input, so attachments, folders and redaction data go with it. A goal follow-up is text only. */
export type HeldMessage = Pick<QueuedInput, 'id' | 'text' | 'origin'> & Partial<QueuedInput>
  & { uploading?: number; uploadLost?: boolean; release?: () => void; conversationId?: string };
/** The id storage knows a message by. Jini renames a restored row whose id the transcript already uses. */
export const savedId = (input: { id: string }) => (input as { storedId?: string }).storedId ?? input.id;
type Update = (change: (messages: readonly HeldMessage[]) => readonly HeldMessage[]) => void;
type Upload = NonNullable<UseChatPaneOptions['uploadAttachments']>;
type Running = { keep: boolean; owner?: string; own: AbortController; result: Promise<ChatAttachment[]> };

/** What a held message is sent with: itself, under the same id. A goal follow-up has no queued input behind it. */
export function heldTurn({ uploading: _, uploadLost: __, release, conversationId: ___, ...input }: HeldMessage) {
  const { attachments, folders, secretRedaction } = input;
  return attachments ? { acceptedInputs: [input as QueuedInput], attachments, folders, secretRedaction } : {};
}

/** Changes one held message; a discarded one is gone and stays gone. */
const change = (update: Update, id: string, next: (message: HeldMessage) => HeldMessage) =>
  update((messages) => messages.map((message) => (message.id === id ? next(message) : message)));

function follow(upload: Running, update: Update, id: string) {
  void upload.result.then((files) => change(update, id, (message) => ({ ...message,
    uploading: (message.uploading ?? 1) - 1, attachments: [...message.attachments ?? [], ...files] })),
  (error: unknown) => {
    reportRendererFailure(error, 'chat.queue.upload');
    change(update, id, (message) => ({ ...message, uploading: (message.uploading ?? 1) - 1, uploadLost: true }));
  });
}

/**
 * Jini keeps the queue through Stop and a failed reply, but a pane that is replaced (another conversation is shown)
 * loses it and aborts its uploads. Uploads run through this ledger so the carried message can take them over.
 */
export function createUploadLedger() {
  const running = new Set<Running>();
  const seen = new Set<string>();
  const wrap = (upload: Upload): Upload => (files, options) => {
    if (!options?.signal) return upload(files, options);
    const own = new AbortController();
    const entry = { keep: false, own } as Running;
    options.signal.addEventListener('abort', () => { if (!entry.keep) own.abort(); }, { once: true });
    entry.result = upload(files, { ...options, signal: own.signal });
    running.add(entry);
    const done = () => { running.delete(entry); };
    void entry.result.then(done, (error: unknown) => { reportRendererFailure(error, 'chat.upload'); done(); });
    return entry.result;
  };
  /** Jini gives uploads still running when a message is queued to that message. */
  const noteQueued = (inputs: readonly QueuedInput[]) => {
    const added = inputs.filter(({ id }) => !seen.has(id));
    for (const { id } of added) seen.add(id);
    for (const upload of running) upload.owner ??= added.at(-1)?.id;
  };
  /** Moves the waiting messages out of a pane that is going away. The composer's own uploads stay with it. */
  const carry = (queued: readonly QueuedInput[], update: Update, conversationId?: string) => {
    // A restored message stays in storage, where the next pane finds it again.
    const waiting = queued.filter(({ restored }) => !restored);
    if (!waiting.length) return;
    // Each message takes only its own uploads, so one carried earlier stays with that message.
    const held = waiting.map((input) => {
      const uploads = [...running].filter((upload) => upload.owner === input.id);
      for (const upload of uploads) upload.keep = true;
      return { ...input, conversationId, uploading: uploads.length, release: () => uploads.forEach((upload) => upload.own.abort()) };
    });
    update((current) => [...current, ...held]);
    for (const upload of running) if (upload.keep && upload.owner) follow(upload, update, upload.owner);
  };
  return { wrap, noteQueued, carry };
}

export function useHeldUploads(upload: Upload | undefined) {
  const ledger = useState(createUploadLedger)[0];
  const uploadAttachments = useMemo(() => upload && ledger.wrap(upload), [ledger, upload]);
  return { ledger, uploadAttachments };
}
