import { createMailboxTools } from '@jini-ai/agent-plugins/gmail/tools.mjs';

const accessToken = process.env.DIFM_MCP_ACCESS_TOKEN;
delete process.env.DIFM_MCP_ACCESS_TOKEN;

class CallError extends Error {}

// Only Do It For Me fills this request metadata, with the Library files the person approved for this call, in the
// order the arguments name them. Arguments carry IDs and names alone, so the plugin can never open a file by itself.
const libraryFiles = (args, meta) => ({ read: async (fileId) => {
  const ids = args.files?.map((file) => file.fileId) ?? [args.fileId];
  const approved = meta?.['difm/libraryFiles'] ?? [];
  const file = approved.length === ids.length ? approved[ids.indexOf(fileId)] : undefined;
  return file ? { name: file.name, mimeType: file.mime, bytes: Buffer.from(file.base64, 'base64') } : null;
} });

// The host starts this process with a token only for a call its grant and approval checks already passed.
const mailboxTools = (args, meta) => new Map(createMailboxTools({ accessToken, maxDraftFiles: 3, authorizeWrite: () => true, files: libraryFiles(args, meta) })
  .filter((tool) => tool.name !== 'mail.delete_draft')
  .map((tool) => [tool.name, tool]));

// Jini ends patterns with `$(?![\\s\\S])`, which means the same as `$` here. Publishing the plain form keeps the
// schema of a tool that did not otherwise change, so the permission the person gave it still applies.
function published(schema) {
  return JSON.parse(JSON.stringify(schema), (key, value) => key === 'pattern' ? value.replace('(?![\\s\\S])', '') : value);
}

const descriptors = [...mailboxTools({}).values()].map(({ name, description, inputSchema, annotations }) =>
  ({ name, description, inputSchema: published(inputSchema), annotations }));

function valid(value, schema) {
  if (schema.type === 'string') return typeof value === 'string' && value.length >= schema.minLength &&
    value.length <= schema.maxLength && (!schema.pattern || new RegExp(schema.pattern).exec(value)?.[0] === value);
  if (schema.type === 'object') return Boolean(value) && typeof value === 'object' && !Array.isArray(value) &&
    schema.required.every((key) => Object.hasOwn(value, key)) &&
    Object.entries(value).every(([key, item]) => Object.hasOwn(schema.properties, key) && valid(item, schema.properties[key]));
  if (schema.type === 'integer') return Number.isInteger(value) && value >= schema.minimum && value <= schema.maximum;
  return Array.isArray(value) && value.length >= (schema.minItems ?? 0) && value.length <= schema.maxItems &&
    value.every((item) => valid(item, schema.items));
}

async function call({ name, arguments: input = {}, _meta: meta } = {}) {
  const tool = mailboxTools(input ?? {}, meta).get(name);
  if (!tool) throw new CallError('Unknown Gmail tool.');
  const { properties, required } = tool.inputSchema;
  if (!input || typeof input !== 'object' || Array.isArray(input) || required.some((key) => !Object.hasOwn(input, key))) {
    throw new CallError('Provide the required Gmail tool arguments.');
  }
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(properties, key) || !valid(value, properties[key])) throw new CallError('An argument does not match the Gmail tool schema.');
  }
  // OWNER-DECIDE: Jini can send a formatted draft once its note is approved. The app has never sent one from chat.
  if (name === 'mail.send_draft' && input.htmlVersion) throw new CallError(htmlDraft);
  return withoutHtmlSend(await tool.handler({ args: input, ctx: { fetchImpl: globalThis.fetch } }));
}

const htmlDraft = 'This draft has an HTML version. Review and send it in Gmail.';

// A send review for a formatted draft would raise a card for a send that is always refused.
// The reviewed fields stay readable: read and attach results carry the text nowhere else.
function withoutHtmlSend(result) {
  const data = result.structuredContent;
  if (!data?.sendReview?.htmlVersion) return result;
  const { htmlVersion, ...shown } = data.sendReview;
  return { ...result, structuredContent: { ...shown, ...data, sendReview: null, sendReviewUnavailable: htmlDraft } };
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
        capabilities: { tools: {} }, serverInfo: { name: 'gmail', version: '1.1.0' } } });
      break;
    }
    case 'ping': respond({ id, result: {} }); break;
    case 'tools/list': respond({ id, result: { tools: descriptors } }); break;
    case 'tools/call': {
      try { respond({ id, result: await call(params) }); }
      catch (error) {
        const text = error instanceof CallError ? error.message : 'The Gmail request could not be completed. Check Gmail before retrying a write.';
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
