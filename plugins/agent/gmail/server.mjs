import { createDraft, sendDraft, updateDraft } from './drafts.mjs';
import { MailError } from './gmail.mjs';
import { libraryFiles } from './mime.mjs';
import { listMessages, readThread } from './mailbox.mjs';

const id = { type: 'string', minLength: 1, maxLength: 256, pattern: '^[A-Za-z0-9_-]+$' };
const text = (maxLength, minLength = 0) => ({ type: 'string', minLength, maxLength });
const range = (maximum, defaultValue) => ({ type: 'integer', minimum: 1, maximum, default: defaultValue });
const address = { ...text(254, 3), pattern: "^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$" };
const recipients = { type: 'array', items: address, maxItems: 10 };
const draftFields = { to: { ...recipients, minItems: 1 }, cc: recipients, bcc: recipients,
  subject: { ...text(350), pattern: '^[^\\x00-\\x1f\\x7f]*$' }, body: { ...text(48_000), pattern: '^[^\\x00]*$' } };
const page = { limit: range(10, 8), pageToken: text(2048, 1) };
const version = { draftId: id, messageId: id };
const reviewed = { from: text(480, 1), to: text(480, 1), cc: text(480), bcc: text(480), subject: text(480) };
const attachments = { type: 'array', items: text(480, 1), minItems: 1, maxItems: 40 };
const files = { type: 'array', items: text(128, 1), minItems: 1, maxItems: 3 };

function tool(name, description, properties, required, run, { write = false, external = false } = {}) {
  return { run, descriptor: { name, description, inputSchema: { type: 'object', properties, required, additionalProperties: false },
    annotations: { readOnlyHint: !write, destructiveHint: external, openWorldHint: true } } };
}

const tools = new Map([
  tool('mail.search', 'Search Gmail messages using Gmail query syntax and return metadata summaries with pagination.\nUse when: finding emails by sender, subject, label, date, attachment, or keywords using Gmail search operators.\nDon\'t use when: listing only unread inbox emails without a query (use mail.list_unread) or reading full message bodies in a thread (use mail.read_thread).\nArguments: required `query` (1–1024 chars, Gmail query syntax); optional `limit` (1–10, default 8) and `pageToken` (from a prior `nextPageToken`).\nReturns: `{ messages: [{ messageId, threadId, subject, from, date, unread, snippet }], nextPageToken }` — pass `threadId` to mail.read_thread or `messageId` as `replyToMessageId` in mail.create_draft.\nSide effects: none (read-only Gmail API query).\nFails when: returns `isError: true` with MailError if Gmail is not connected, arguments violate schema, or Gmail returns HTTP 401/403/404 or another non-OK status (8s timeout).\nKeywords: search gmail, find emails, lookup messages. Example requests: "search my Gmail for receipts from Acme"; "find emails from Alex about the Q2 budget".',
    { query: text(1024, 1), ...page }, ['query'], listMessages),
  tool('mail.list_unread', 'List unread messages in the Gmail Inbox with metadata summaries and pagination.\nUse when: checking the user\'s unread inbox emails to see what needs attention.\nDon\'t use when: searching by sender, keyword, or non-inbox labels (use mail.search) or reading full message bodies in a thread (use mail.read_thread).\nArguments: optional `limit` (1–10, default 8) and optional `pageToken` (from a prior `nextPageToken`).\nReturns: `{ messages: [{ messageId, threadId, subject, from, date, unread, snippet }], nextPageToken }` — pass `threadId` to mail.read_thread.\nSide effects: none (read-only; does not mark messages as read).\nFails when: returns `isError: true` with MailError if Gmail is not connected, arguments violate schema, or Gmail returns HTTP 401/403/404 or another non-OK status.\nKeywords: unread emails, check inbox, new gmail messages. Example requests: "what unread emails do I have?"; "check my inbox for new messages".',
    page, [], (input) => listMessages({ ...input, unread: true })),
  tool('mail.read_thread', 'Read a page of messages in a Gmail thread in chronological order, including plain-text bodies.\nUse when: reading the contents and headers of a conversation after getting a `threadId` from mail.search or mail.list_unread.\nDon\'t use when: searching across multiple threads (use mail.search or mail.list_unread) or composing a reply draft (use mail.create_draft).\nArguments: required `threadId`; optional `limit` (1–4, default 4) and `beforeMessageId` (cursor from `nextBeforeMessageId` to page backward to older messages).\nReturns: `{ threadId, totalMessages, messages: [{ messageId, threadId, subject, from, date, unread, to, cc, replyTo, body, bodySource, bodyTruncated }], nextBeforeMessageId }` (bodies clipped to 1800 bytes from text/plain or snippet).\nSide effects: none (read-only; does not change read status or labels).\nFails when: returns `isError: true` with MailError if `beforeMessageId` is no longer in the thread, `threadId` is not found (HTTP 404), Gmail is disconnected/expired (HTTP 401/403), or arguments fail schema validation.\nKeywords: read email thread, open email conversation, view message body. Example requests: "read the latest emails in that thread"; "show me earlier messages in this conversation".',
    { threadId: id, beforeMessageId: id, limit: range(4, 4) }, ['threadId'], readThread),
  tool('mail.create_draft', 'Create and save a new plain-text Gmail draft or threaded reply draft, optionally with Library files attached.\nUse when: composing a new email draft or drafting a reply to an existing message (`replyToMessageId`) for user review before sending.\nDon\'t use when: editing an existing draft (use mail.update_draft) or sending a reviewed draft (use mail.send_draft).\nArguments: required `to` (1–10 valid email addresses) and `body` (plain text, up to 48,000 chars); optional `cc`, `bcc` (up to 10 each), `subject` (required for new messages, max 350 chars; must be omitted or match the parent\'s subject when `replyToMessageId` is set), `replyToMessageId` (parent `messageId` from mail.search/mail.read_thread), and `files` (1–3 Library item IDs, PDF, CSV or PNG up to 256 KB each, shared with the assistant or attached to this chat).\nReturns: `{ draftId, messageId, threadId, body, bodyTruncated, sendReview }` where `sendReview` (`{ from, to, cc, bcc, subject, attachments }`, or `null` when it is too large to show for approval) and `draftId`/`messageId` are passed to mail.update_draft or mail.send_draft.\nSide effects: creates a new draft in Gmail Drafts, uploading any chosen files after approval; does not send the email.\nFails when: nothing is saved if a file is private, unavailable, the wrong type, too big or changed after approval; returns `isError: true` with MailError if a new message omits `subject`, a reply changes the parent\'s subject, the parent message lacks reply headers, sender address is unavailable, or Gmail returns HTTP 401/403/404.\nKeywords: create email draft, compose gmail, draft reply. Example requests: "draft a reply to Sarah\'s email"; "write a Gmail draft to billing@example.com about the invoice".',
    { ...draftFields, files, replyToMessageId: id }, ['to', 'body'], createDraft, { write: true }),
  tool('mail.update_draft', 'Replace an existing plain-text Gmail draft using its `draftId` and current `messageId`.\nUse when: revising recipients, subject (for non-threaded drafts), or body text of a plain-text draft created or fetched earlier.\nDon\'t use when: creating a brand-new draft (use mail.create_draft) or sending the draft (use mail.send_draft).\nArguments: required `draftId`, current `messageId` (optimistic concurrency check), full `to` array (1–10 addresses), and full `body` (up to 48,000 chars); optional `cc`, `bcc`, `subject` (omit `subject` to keep the current one; threaded drafts cannot change subject), and `files` (1–3 Library item IDs, as in mail.create_draft; a draft that has attachments needs every one of them listed again).\nReturns: `{ draftId, messageId, threadId, body, bodyTruncated, sendReview }` with the new `messageId` and updated `sendReview` for subsequent edits or mail.send_draft.\nSide effects: overwrites the plain-text Gmail draft in place (updating its `messageId`); does not send the email.\nFails when: returns `isError: true` with MailError if `messageId` no longer matches (draft changed), the draft has attachments that `files` does not cover or has rich formatting, a threaded draft\'s subject is changed, or Gmail returns HTTP 401/403/404.\nKeywords: edit email draft, update gmail draft, revise draft message. Example requests: "update my draft email to add Sam on CC"; "rewrite the body of that Gmail draft".',
    { ...version, ...draftFields, files }, ['draftId', 'messageId', 'to', 'body'], updateDraft, { write: true }),
  tool('mail.send_draft', 'Send a reviewed Gmail draft after Do It For Me approval, verifying exact version, headers, body text and attachments.\nUse when: sending an exact Gmail draft whose `draftId`, `messageId`, and `sendReview` values (`from`, `to`, `cc`, `bcc`, `subject`, `attachments`) and `body` (the full text of that draft version) came from the latest mail.create_draft or mail.update_draft result.\nDon\'t use when: creating or revising a draft without sending it (use mail.create_draft or mail.update_draft).\nArguments: required `draftId`, `messageId`, `from`, `to`, `cc`, `bcc`, `subject`, and `attachments` (required when the draft has any) — copy every value verbatim from the latest draft result\'s `sendReview`.\nReturns: `{ sent: true, messageId, threadId }` for the sent message.\nSide effects: transmits the email externally via Gmail and removes the draft (external/destructive); cannot be unsent.\nFails when: returns `isError: true` with MailError if `messageId` changed since review, `from`/`to`/`cc`/`bcc`/`subject`/`attachments` differ from the live draft, the draft has attachments and `attachments` is omitted, the review is too large for approval (send from Gmail), Gmail returns empty raw MIME, or Gmail returns HTTP 401/403/404 or send failure (check Sent and Drafts before retrying).\nKeywords: send gmail draft, send email, deliver reviewed draft. Example requests: "go ahead and send that draft email"; "send the reply draft I just reviewed".',
    { ...version, ...reviewed, body: draftFields.body, attachments },
    ['draftId', 'messageId', 'from', 'to', 'cc', 'bcc', 'subject', 'body'], sendDraft, { write: true, external: true }),
].map((entry) => [entry.descriptor.name, entry]));

function valid(value, schema) {
  if (schema.type === 'string') return typeof value === 'string' && value.length >= schema.minLength &&
    value.length <= schema.maxLength && (!schema.pattern || new RegExp(schema.pattern).exec(value)?.[0] === value);
  if (schema.type === 'integer') return Number.isInteger(value) && value >= schema.minimum && value <= schema.maximum;
  return Array.isArray(value) && value.length >= (schema.minItems ?? 0) && value.length <= schema.maxItems &&
    value.every((item) => valid(item, schema.items));
}

async function call({ name, arguments: input = {}, _meta: meta } = {}) {
  const entry = tools.get(name);
  if (!entry) throw new MailError('Unknown Gmail tool.');
  const { properties, required } = entry.descriptor.inputSchema;
  if (!input || typeof input !== 'object' || Array.isArray(input) || required.some((key) => !Object.hasOwn(input, key))) {
    throw new MailError('Provide the required Gmail tool arguments.');
  }
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(properties, key) || !valid(value, properties[key])) throw new MailError('An argument does not match the Gmail tool schema.');
  }
  return { content: [], structuredContent: await entry.run(input, libraryFiles({ ids: input.files, meta })) };
}

const protocols = new Set(['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25']);
const respond = (value) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...value })}\n`);

async function handle(request) {
  const { id, method, params } = request ?? {};
  if (!request || request.jsonrpc !== '2.0' || !Object.hasOwn(request, 'id')) return;
  switch (method) {
    case 'initialize': {
      const requested = params?.protocolVersion;
      respond({ id, result: { protocolVersion: protocols.has(requested) ? requested : '2025-11-25',
        capabilities: { tools: {} }, serverInfo: { name: 'gmail', version: '1.0.0' } } });
      break;
    }
    case 'ping': respond({ id, result: {} }); break;
    case 'tools/list': respond({ id, result: { tools: [...tools.values()].map(({ descriptor }) => descriptor) } }); break;
    case 'tools/call': {
      try { respond({ id, result: await call(params) }); }
      catch (error) {
        const text = error instanceof MailError ? error.message : 'The Gmail request could not be completed. Check Gmail before retrying a write.';
        respond({ id, result: { isError: true, content: [{ type: 'text', text }] } });
      }
      break;
    }
    default: respond({ id, error: { code: -32601, message: 'Method not found' } });
  }
}

// Split at line feeds alone. `readline` also splits at U+2028 and U+2029, which JSON leaves unescaped inside strings.
async function* requestLines(input) {
  let buffer = '';
  for await (const chunk of input.setEncoding('utf8')) {
    const lines = (buffer + chunk).split('\n');
    buffer = lines.pop();
    yield* lines;
  }
  if (buffer) yield buffer;
}

for await (const line of requestLines(process.stdin)) {
  let request;
  try { request = JSON.parse(line); }
  catch { respond({ id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
  await handle(request);
}
