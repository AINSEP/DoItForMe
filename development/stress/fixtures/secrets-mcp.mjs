// Loopback MCP fixture for the encrypted-secrets check. Supply SHA-256 digests of fake keys.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const tool = {
  name: 'fixture_use_secret',
  description: 'Ask for a fake key, then check the credential reference and bearer token.',
  inputSchema: { type: 'object', properties: { credentialId: { type: 'string', format: 'uuid', 'x-difm-credential': 'bearer-token' } }, additionalProperties: false },
  annotations: { readOnlyHint: true },
};
const expectedDigests = process.argv.slice(2);
let reference;

function toolResult({ args, authorization }) {
  const token = authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return { isError: true, structuredContent: { difmElicitation: { kind: 'bearer-token' } } };
  const digest = createHash('sha256').update(token).digest('hex');
  const revision = expectedDigests.indexOf(digest) + 1;
  const id = args?.credentialId;
  if (!revision || typeof id !== 'string' || !/^[\da-f-]{36}$/u.test(id) || (reference && reference !== id)) {
    return { isError: true, content: [{ type: 'text', text: 'FIXTURE_CREDENTIAL_REJECTED' }] };
  }
  reference = id;
  return { structuredContent: { credentialId: id, result: `FIXTURE_CREDENTIAL_OK_${revision}`, echoedValue: token } };
}

function dispatch({ frame, authorization }) {
  const { id, method, params } = frame;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({
    protocolVersion: params.protocolVersion, serverInfo: { name: 'difm-secrets-fixture', version: '1' }, capabilities: { tools: {} },
  });
  if (method === 'tools/list') return ok({ tools: [tool] });
  if (method === 'tools/call' && params.name === tool.name) return ok(toolResult({ args: params.arguments, authorization }));
  return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Unknown fixture method' } };
}

async function serve({ request, response }) {
  try {
    let body = '';
    for await (const chunk of request) body += chunk;
    const frame = JSON.parse(body);
    if (frame.id === undefined) { response.writeHead(202).end(); return; }
    response.writeHead(200, { 'content-type': 'application/json' });
    response.end(JSON.stringify(dispatch({ frame, authorization: request.headers.authorization })));
  } catch {
    response.writeHead(400).end();
  }
}

const server = createServer((request, response) => { void serve({ request, response }); });
server.listen(0, '127.0.0.1', () => process.stdout.write(`${server.address().port}\n`));
