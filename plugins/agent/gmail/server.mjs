import { createInterface } from 'node:readline';
import { createDraft, sendDraft, updateDraft } from './drafts.mjs';
import { configureStdioAccess, MailError } from './gmail.mjs';
import { listMessages, readThread } from './mailbox.mjs';

configureStdioAccess();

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

function tool(name, description, properties, required, run, { write = false, external = false } = {}) {
  return { run, descriptor: { name, description, inputSchema: { type: 'object', properties, required, additionalProperties: false },
    annotations: { readOnlyHint: !write, destructiveHint: external, openWorldHint: true } } };
}

const tools = new Map([
  tool('mail.search', 'Search Gmail messages using Gmail query syntax. Returns message and thread IDs and a next-page token.',
    { query: text(1024, 1), ...page }, ['query'], listMessages),
  tool('mail.list_unread', 'List unread messages in the inbox. Returns message and thread IDs and a next-page token.',
    page, [], (input) => listMessages({ ...input, unread: true })),
  tool('mail.read_thread', 'Read the newest page of a Gmail thread in chronological order, or page back with beforeMessageId.',
    { threadId: id, beforeMessageId: id, limit: range(4, 4) }, ['threadId'], readThread),
  tool('mail.create_draft', 'Save a plain-text Gmail draft. Provide mailbox addresses and a body. For a reply, provide the parent message ID to reuse its thread and subject.',
    { ...draftFields, replyToMessageId: id }, ['to', 'body'], createDraft, { write: true }),
  tool('mail.update_draft', 'Replace a plain-text draft by draft ID and current message ID. Supply the full recipient lists and body. Omit subject to keep it.',
    { ...version, ...draftFields }, ['draftId', 'messageId', 'to', 'body'], updateDraft, { write: true }),
  tool('mail.send_draft', 'Send a reviewed draft after Do It For Me approval. Copy the exact draft ID, message ID, and the sendReview fields from its latest result.',
    { ...version, ...reviewed }, ['draftId', 'messageId', 'from', 'to', 'cc', 'bcc', 'subject'], sendDraft, { write: true, external: true }),
].map((entry) => [entry.descriptor.name, entry]));

function valid(value, schema) {
  if (schema.type === 'string') return typeof value === 'string' && value.length >= schema.minLength &&
    value.length <= schema.maxLength && (!schema.pattern || new RegExp(schema.pattern).exec(value)?.[0] === value);
  if (schema.type === 'integer') return Number.isInteger(value) && value >= schema.minimum && value <= schema.maximum;
  return Array.isArray(value) && value.length >= (schema.minItems ?? 0) && value.length <= schema.maxItems &&
    value.every((item) => valid(item, schema.items));
}

async function call({ name, arguments: input = {} } = {}) {
  const entry = tools.get(name);
  if (!entry) throw new MailError('Unknown Gmail tool.');
  const { properties, required } = entry.descriptor.inputSchema;
  if (!input || typeof input !== 'object' || Array.isArray(input) || required.some((key) => !Object.hasOwn(input, key))) {
    throw new MailError('Provide the required Gmail tool arguments.');
  }
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(properties, key) || !valid(value, properties[key])) throw new MailError('An argument does not match the Gmail tool schema.');
  }
  return { content: [], structuredContent: await entry.run(input) };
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

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
for await (const line of lines) {
  let request;
  try { request = JSON.parse(line); }
  catch { respond({ id: null, error: { code: -32700, message: 'Parse error' } }); continue; }
  await handle(request);
}
