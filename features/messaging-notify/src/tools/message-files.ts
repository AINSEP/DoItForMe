import { createHash } from 'node:crypto';
import { ToolInputError } from '@jini-ai/core';
import { channelAttachmentTypes, maxChannelAttachmentBytes, type ChatFailureReporter, type PhoneAttachment, type PhoneDelivery } from '@difm/contracts';

/** Library access for one outgoing message. `granted` lists the files attached to or approved in this chat. */
export type MessageFileSource = {
  item(id: string): { name: string; mime: string; size: number; shared?: boolean } | undefined;
  granted(runId: string): readonly string[];
  read(id: string): Promise<Uint8Array | undefined>;
};
export type PreparedFile = { id: string; name: string; mime: string; size: number; sha256: string };
export type FileStatus = 'sent' | 'unknown' | 'rate_limited' | 'not_sent';

const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
const fileName = /^[^/\\\x00-\x1f]{1,120}$/u;
const refuse = (message: string) => new ToolInputError({ message: message + ' Nothing was sent.' });

function sendableItem(source: MessageFileSource, { id, granted }: { id: string; granted: readonly string[] }) {
  const item = source.item(id);
  if (!item) throw refuse('A Library file is unavailable.');
  if (!item.shared && !granted.includes(id)) throw refuse('A file is private. Ask the user to share it with the assistant or attach it to this chat.');
  if (!fileName.test(item.name)) throw refuse('A file name cannot be sent. Rename it first.');
  const mime = item.name.toLowerCase().endsWith('.csv') ? 'text/csv' : item.mime;
  if (!(channelAttachmentTypes as readonly string[]).includes(mime)) throw refuse(`${item.name} is not a PDF, CSV or PNG file.`);
  if (!item.size || item.size > maxChannelAttachmentBytes) throw refuse(`${item.name} is empty or larger than 256 KB.`);
  return { name: item.name, mime };
}

/** Checks every file before the approval card and records the hash of what the card describes. */
export function prepareMessageFiles(source: MessageFileSource, { ids, runId }: { ids: readonly string[]; runId: string }): Promise<PreparedFile[]> {
  const granted = source.granted(runId);
  return Promise.all(ids.map(async (id) => {
    const item = sendableItem(source, { id, granted });
    const bytes = await source.read(id);
    if (!bytes?.length || bytes.length > maxChannelAttachmentBytes) throw refuse(`${item.name} could not be read within the size limit.`);
    return { id, ...item, size: bytes.length, sha256: sha256(bytes) };
  }));
}

/** One line per file: the card folds multi-line values, which would hide which files go out. */
export function listFiles(files: readonly PreparedFile[]) {
  return files.map(({ name, mime, size }) => `${name} (${mime.split('/')[1]!.toUpperCase()}, ${Math.max(1, Math.round(size / 1024))} KB)`);
}

/** The same checks and the same hash comparison for any other route a Library file leaves by. */
export function bindOutgoingFiles(source: MessageFileSource, report?: ChatFailureReporter) {
  return async (input: { ids: readonly string[]; runId: string }) => {
    const prepared = await prepareMessageFiles(source, input);
    return { listed: listFiles(prepared), read: () => readApprovedFiles(source, prepared, report) };
  };
}

/** Reads each approved file once. The returned bytes are the ones that were compared, so they are the ones to send. */
export async function readApprovedFiles(source: MessageFileSource, files: readonly PreparedFile[], report?: ChatFailureReporter): Promise<PhoneAttachment[] | undefined> {
  const approved = await Promise.all(files.map(async ({ id, name, mime, sha256: expected }) => {
    const bytes = await source.read(id).catch((error: unknown) => {
      report?.({ operation: 'messaging.files.readApproved', error });
      return undefined;
    });
    if (bytes && sha256(bytes) === expected) return { name, mime, base64: Buffer.from(bytes).toString('base64') };
  }));
  return approved.every((file) => file !== undefined) ? approved : undefined;
}

const statuses: Record<PhoneDelivery['kind'], FileStatus> = {
  delivered: 'sent', uncertain: 'unknown', 'confirmed-no-effect': 'rate_limited', 'permanent-failure': 'not_sent',
};

/** Sends in order and stops at the first file that is not confirmed. Nothing is retried. */
export async function sendMessageFiles({ files, attach, canSend, report }: {
  files: readonly PhoneAttachment[]; attach: (file: PhoneAttachment) => Promise<PhoneDelivery>; canSend: () => boolean; report?: ChatFailureReporter;
}) {
  const results: { name: string; status: FileStatus }[] = [];
  let stopped = false;
  for (const file of files) {
    const status: FileStatus = stopped || !canSend() ? 'not_sent' : statuses[(await attach(file).catch((error: unknown) => {
      report?.({ operation: 'messaging.files.attach', error });
      return { kind: 'uncertain' as const };
    })).kind];
    stopped ||= status !== 'sent';
    results.push({ name: file.name, status });
  }
  return results;
}

/** Says which parts arrived whenever not all of them did. */
export function partialDelivery(files: readonly { name: string; status: FileStatus }[]) {
  if (files.every(({ status }) => status === 'sent')) return {};
  const sent = files.filter(({ status }) => status === 'sent').map(({ name }) => name);
  const rest = files.filter(({ status }) => status !== 'sent').map(({ name, status }) => `${name} (${status})`);
  return { note: `Delivered: the text${sent.length ? `, ${sent.join(', ')}` : ''}. Not delivered: ${rest.join(', ')}. ` +
    'Tell the user exactly this and do not resend anything unless they ask. A part marked unknown may have arrived.' };
}
