import { useMemo, useState } from 'react';
import type { ChatAttachment } from '@jini-ai/chat';
import type { UseChatPaneOptions, UseChatPaneResult } from '@jini-ai/chat/react/chat-pane';
import { reportRendererFailure } from './failures.js';

type QueuedInput = UseChatPaneResult['queuedMessages'][number];
/** The whole queued input, so attachments, folders and redaction data go with it. A goal follow-up is text only. */
export type HeldMessage = Pick<QueuedInput, 'id' | 'text' | 'origin'> & Partial<QueuedInput>
  & { uploading?: number; uploadLost?: boolean; release?: () => void };
type Update = (change: (messages: readonly HeldMessage[]) => readonly HeldMessage[]) => void;
type Upload = NonNullable<UseChatPaneOptions['uploadAttachments']>;
type Running = { keep: boolean; owner?: string; queue: AbortSignal; own: AbortController; result: Promise<ChatAttachment[]> };

/** What a held message is sent with: itself, under the same id. A goal follow-up has no queued input behind it. */
export function heldTurn({ uploading: _, uploadLost: __, release, ...input }: HeldMessage) {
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
 * Cancelling Jini's queue aborts the unfinished uploads its messages own. Uploads run through this
 * ledger so the held message can take them over instead.
 */
export function createUploadLedger() {
  const running = new Set<Running>();
  const seen = new Set<string>();
  const wrap = (upload: Upload): Upload => (files, options) => {
    if (!options?.signal) return upload(files, options);
    const own = new AbortController();
    const entry = { keep: false, queue: options.signal, own } as Running;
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
  const hold = (pane: Pick<UseChatPaneResult, 'queuedMessages' | 'cancelQueued'>, update: Update) => {
    // An upload an earlier Stop already moved to its own held message stays with that message.
    const kept = [...running].filter((upload) => !upload.keep);
    for (const upload of kept) upload.keep = true;
    pane.cancelQueued();
    // Only uploads the queue owned were aborted; the composer's own stay with the composer.
    const owned = kept.filter((upload) => upload.queue.aborted);
    for (const upload of kept) upload.keep = upload.queue.aborted;
    const last = pane.queuedMessages.at(-1)!.id;
    const held = pane.queuedMessages.map((input) => {
      const uploads = owned.filter((upload) => (upload.owner ?? last) === input.id);
      return { ...input, uploading: uploads.length, release: () => uploads.forEach((upload) => upload.own.abort()) };
    });
    update((current) => [...current, ...held]);
    for (const upload of owned) follow(upload, update, upload.owner ?? last);
  };
  return { wrap, noteQueued, hold };
}

export function useHeldUploads(upload: Upload | undefined) {
  const ledger = useState(createUploadLedger)[0];
  const uploadAttachments = useMemo(() => upload && ledger.wrap(upload), [ledger, upload]);
  return { ledger, uploadAttachments };
}
