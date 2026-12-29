import { ToolInputError } from '@jini-ai/core';
import { z } from 'zod';
import { chatRun, maxMessageAttachments, pluginId, type ChatRunCaller, type MessageDraftView } from '@difm/contracts';
import { CommandRefusal, defineCommand, jsonOutput } from '@difm/commands';
import type { MessageDrafts, StoredDraft } from '../adapters/messaging/drafts.ts';
import { unapprovedSendStatus, approvalArguments, messageText, sendTarget, sendWithFiles, messageSubject, type SendPorts } from './message-send.ts';
import { prepareMessageFiles, type PreparedFile } from './message-files.ts';

const command = defineCommand<ChatRunCaller>();
const id = z.string().min(1).max(128);
const revision = z.number().int().min(1);
const fileList = z.array(id).max(maxMessageAttachments).refine((ids) => new Set(ids).size === ids.length);
const createInput = z.strictObject({ channel: pluginId, text: messageText, files: fileList.min(1).optional() });
const editInput = z.strictObject({ id, revision, text: messageText.optional(), files: fileList.optional() });
const revisionInput = z.strictObject({ id, revision });

type DraftPorts = SendPorts & { messaging: SendPorts['messaging'] & { drafts: MessageDrafts } };
type SendResult = Awaited<ReturnType<typeof sendWithFiles>>;

function view({ id, channel, text, files, revision, state, updatedAt }: StoredDraft): MessageDraftView {
  return { id, channel, text, revision, state, updatedAt: new Date(updatedAt).toISOString(),
    files: files.map((file) => ({ id: file.id, name: file.name, type: file.mime, size: file.size })) };
}

function pairedTarget({ messaging }: DraftPorts, { channel, files }: { channel: string; files: number }) {
  const target = messaging.target({ id: channel });
  if (!target) throw new ToolInputError({ message: 'Enable, connect, and pair the requested channel in Settings → Messaging.' });
  if (files && !target.attaches) throw new ToolInputError({ message: `${target.name} cannot send files.` });
  return target;
}

async function saveNew(ports: DraftPorts, { channel, text, files: ids }: z.output<typeof createInput>, caller: ChatRunCaller) {
  const target = pairedTarget(ports, { channel, files: ids?.length ?? 0 });
  const files = ids ? await prepareMessageFiles(ports.files, { ids, runId: chatRun(caller).context.run.id }) : [];
  return view(ports.messaging.drafts.create({ channel, pairingId: target.peer.id, text, files }));
}

/** The Settings screen edits text only, so kept files need no chat run. */
async function saveEdit(ports: DraftPorts, { id, revision, text, files: ids }: z.output<typeof editInput>, caller: ChatRunCaller) {
  const draft = ports.messaging.drafts.require(id);
  const target = pairedTarget(ports, { channel: draft.channel, files: (ids ?? draft.files).length });
  let files: PreparedFile[] = draft.files;
  if (ids) files = ids.length ? await prepareMessageFiles(ports.files, { ids, runId: chatRun(caller).context.run.id }) : [];
  return view(ports.messaging.drafts.edit({ id, revision, pairingId: target.peer.id, text: text ?? draft.text, files }));
}

/** Checks everything the card will show against what was saved. */
async function prepareDraft(ports: DraftPorts, { id, revision, runId }: { id: string; revision: number; runId: string }) {
  const draft = ports.messaging.drafts.require(id);
  if (draft.revision !== revision || draft.state !== 'draft') {
    throw new CommandRefusal('CHANGED', `Nothing was sent. The draft is at revision ${draft.revision} with state ${draft.state}.`);
  }
  const ids = draft.files.map((file) => file.id);
  const { target, prepared } = await sendTarget(ports, { channel: draft.channel, ids: ids.length ? ids : undefined, runId });
  if (target.peer.id !== draft.pairingId) {
    throw new ToolInputError({ message: 'The paired recipient changed since this draft was saved. Edit the draft first. Nothing was sent.' });
  }
  if (prepared.some((file, index) => file.sha256 !== draft.files[index]?.sha256)) {
    throw new ToolInputError({ message: 'A file changed since this draft was saved. Edit the draft files first. Nothing was sent.' });
  }
  return { draft, target, prepared };
}

function stateAfter(result: SendResult) {
  if (!('messageId' in result)) return result.status === 'unknown' ? 'unknown' : 'draft';
  const files = 'files' in result ? result.files : [];
  return files.every((file) => file.status === 'sent') ? 'sent' : 'unknown';
}

async function sendClaimed(ports: DraftPorts, draft: StoredDraft, input: Parameters<typeof sendWithFiles>[1]) {
  const { drafts } = ports.messaging;
  let state: 'draft' | 'sent' | 'unknown' = 'unknown';
  try {
    const result = await sendWithFiles(ports, input);
    state = stateAfter(result);
    return { ...result, draft: { id: draft.id, state } };
  } finally {
    drafts.settle({ id: draft.id, state });
  }
}

function bindDraftSend(ports: DraftPorts) {
  return async ({ id, revision }: z.output<typeof revisionInput>, caller: ChatRunCaller) => {
    const { context: { run }, signal, options } = chatRun(caller);
    const canSend = () => !signal.aborted && ports.externalWritesAllowed({ runId: run.id });
    if (!canSend()) throw new ToolInputError({ message: 'External sends are unavailable in this run.' });
    const { draft, target, prepared } = await prepareDraft(ports, { id, revision, runId: run.id });
    const approve = prepared.length ? ports.approveFileSend : ports.approveSend;
    const approval = await approve({ context: { run, signal, onApprovalStateChange: options?.onApprovalStateChange }, request: {
      remoteName: 'message.send', arguments: { ...approvalArguments({ target, text: draft.text, prepared }), draft: id, revision }, destructive: true,
      approvalSubject: messageSubject('messaging.draft.send', { channel: draft.channel, target, text: draft.text, prepared }),
    } });
    if (!approval.confirmed) return { status: unapprovedSendStatus(approval.result) };
    if (!canSend()) return { status: 'not_sent' };
    if (!ports.messaging.drafts.claim({ id, revision })) return { status: 'not_sent', note: 'The draft changed while approval was open. Nothing was sent.' };
    return sendClaimed(ports, draft, { channel: draft.channel, pairingId: target.peer.id, text: draft.text, prepared, signal, canSend });
  };
}

export function bindMessageDraftTools(ports: DraftPorts) {
  const { drafts } = ports.messaging;
  return [command({
    id: 'messaging.draft.list', input: z.strictObject({}), risk: 'read', background: true, output: jsonOutput,
    description: 'List saved chat-channel message drafts, newest first.\nUse when: Finding a draft the user wants to review, change, cancel or send.\nDon\'t use when: Working with Gmail drafts; use the Gmail tools.\nArguments: none.\nReturns: { drafts: [...] } where each is a draft {id, channel, text, files: [{id, name, type, size}], revision, state (draft, sending, sent, unknown or cancelled), updatedAt}.\nSide effects: None (read-only).\nFails when: Messaging is unavailable.\nKeywords: message drafts, saved messages, unsent. Examples: "What messages have I saved for Telegram?"',
    apply: () => ({ drafts: drafts.list().map(view) }),
  }), command({
    id: 'messaging.draft.get', input: z.strictObject({ id }), risk: 'read', background: true, output: jsonOutput,
    description: 'Read one saved message draft.\nUse when: Reading the full text and current revision before editing, cancelling or sending.\nDon\'t use when: You need every draft; use messaging.draft.list.\nArguments: id (required draft ID).\nReturns: A draft {id, channel, text, files: [{id, name, type, size}], revision, state (draft, sending, sent, unknown or cancelled), updatedAt}.\nSide effects: None (read-only).\nFails when: CommandRefusal INPUT when the id is unknown.\nKeywords: read draft, show draft. Examples: "Show me that saved message draft"',
    apply: (input) => view(drafts.require(input.id)),
  }), command({
    id: 'messaging.draft.create', input: createInput, risk: 'local-reversible', background: true, output: jsonOutput,
    description: 'Save a message for a paired chat channel without sending it.\nUse when: The user wants to prepare a message to review or send later.\nDon\'t use when: Sending now; use messaging.send. Email drafts belong to Gmail.\nArguments: channel (plugin ID from messaging.connections), text (1 to 512 characters), optional files (1 to 3 Library item IDs, as in messaging.send).\nReturns: A draft {id, channel, text, files: [{id, name, type, size}], revision, state (draft, sending, sent, unknown or cancelled), updatedAt}.\nSide effects: Stores the draft. Nothing is sent.\nFails when: The channel is not paired, or a file cannot be sent on it.\nKeywords: draft a message, save for later. Examples: "Draft a Telegram message saying I will be late, do not send it yet"',
    apply: (input, caller) => saveNew(ports, input, caller),
  }), command({
    id: 'messaging.draft.edit', input: editInput, risk: 'local-reversible', background: true, output: jsonOutput,
    description: 'Change the text or files of a saved draft, or bring back a cancelled one.\nUse when: The user wants a draft changed before it is sent.\nDon\'t use when: The draft state is sent or unknown; create a new draft only if the user asks.\nArguments: id and revision (from the latest read), optional text, optional files (0 to 3 Library item IDs; omit to keep).\nReturns: The updated draft with its new revision.\nSide effects: Stores the change and addresses the draft to the currently paired recipient. Nothing is sent.\nFails when: CommandRefusal CHANGED for a stale revision or a draft that cannot be edited; the channel is not paired.\nKeywords: edit draft, rewrite message. Examples: "Make that message draft shorter"',
    apply: (input, caller) => saveEdit(ports, input, caller),
  }), command({
    id: 'messaging.draft.cancel', input: revisionInput, risk: 'local-reversible', background: true, output: jsonOutput,
    description: 'Cancel a saved draft so it is no longer offered for sending.\nUse when: The user no longer wants the message, or has dealt with a draft whose delivery is unknown.\nDon\'t use when: Recalling a message that was already sent; that is not possible.\nArguments: id and revision (from the latest read).\nReturns: The cancelled draft.\nSide effects: Marks the draft cancelled; messaging.draft.edit brings it back unless its delivery was unknown.\nFails when: CommandRefusal CHANGED for a stale revision or a draft that was already sent.\nKeywords: cancel draft, discard message. Examples: "Cancel that unsent message draft"',
    apply: (input) => view(drafts.cancel(input)),
  }), command({
    id: 'messaging.draft.send', approvalCopy: { title: 'Send this draft?', summary: 'Sends it to your paired recipient. A sent message cannot be taken back.', actionVerb: 'Send' }, input: revisionInput, risk: 'external', handlesApproval: true, background: true, output: jsonOutput,
    description: 'Send one saved draft revision to the paired recipient after owner approval.\nUse when: The user asks to send a saved draft.\nDon\'t use when: Sending a new message; use messaging.send.\nArguments: id and revision (from the latest read).\nReturns: The messaging.send result plus draft {id, state}. A state of unknown means it may have arrived; do not send it again.\nSide effects: Prompts for approval, then transmits the text and files and records the draft state.\nFails when: Nothing is sent if the revision is stale, the recipient or a file changed, or external sends are not allowed.\nKeywords: send draft, send saved message. Examples: "Send the saved message draft about dinner"',
    apply: bindDraftSend(ports),
  })];
}
