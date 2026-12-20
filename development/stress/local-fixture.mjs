// Run with Node. Uses only an ephemeral loopback port and synthetic inputs.
import http from 'node:http';
import readline from 'node:readline';

const toolSchema = { type: 'object', properties: {} };
const fixtureTools = [
  { name: 'fixture_read', description: 'Test fixture tool that runs a synthetic read-only MCP call and returns the text marker FIXTURE_READ_OK.\nUse when: Running a stress test or fixture scenario that needs a read-only MCP tool call.\nDon\'t use when: A write-annotated fixture call is needed — use fixture_write instead; a fake token-entry card is needed — use fixture_token_form instead.\nArguments: None (empty object {}; any passed properties are ignored by the fixture).\nReturns: MCP tool result with content [{ type: "text", text: "FIXTURE_READ_OK" }].\nSide effects: None (read-only test fixture).\nFails when: Never rejects tool calls directly; fails only if the JSON-RPC payload is invalid or the local fixture server or stdio process is unavailable.\nKeywords: stress fixture read, test read marker, synthetic mcp read. Examples: "Run the read-only stress fixture tool"; "Call fixture_read to get FIXTURE_READ_OK".', inputSchema: toolSchema,
    annotations: { readOnlyHint: true } },
  { name: 'fixture_write', description: 'Test fixture tool annotated as non-read-only that runs a synthetic MCP call and returns the text marker FIXTURE_WRITE_OK without changing state.\nUse when: Running a stress test or fixture scenario that needs a write-shaped MCP tool call.\nDon\'t use when: A read-only fixture call is needed — use fixture_read instead; a fake token-entry card is needed — use fixture_token_form instead.\nArguments: None (empty object {}; any passed properties are ignored by the fixture).\nReturns: MCP tool result with content [{ type: "text", text: "FIXTURE_WRITE_OK" }].\nSide effects: None in the fixture itself (annotated with readOnlyHint: false for write-path testing).\nFails when: Never rejects tool calls directly; fails only if the JSON-RPC payload is invalid or the local fixture server or stdio process is unavailable.\nKeywords: stress fixture write, test write marker, synthetic mcp write. Examples: "Run the write-shaped stress fixture tool"; "Call fixture_write to get FIXTURE_WRITE_OK".', inputSchema: toolSchema,
    annotations: { readOnlyHint: false } },
  { name: 'fixture_token_form', description: 'Test fixture tool that returns a synthetic HTML token-entry form as an MCP resource block.\nUse when: Running a stress test or fixture scenario that checks handling of an embedded HTML token-entry resource card.\nDon\'t use when: A plain text fixture marker is needed — use fixture_read or fixture_write instead.\nArguments: None (empty object {}; any passed properties are ignored by the fixture).\nReturns: MCP tool result with content containing one resource object (uri "ui://stress/token-form", mimeType "text/html", and a fake password form HTML string).\nSide effects: None (returns static test fixture HTML without saving tokens).\nFails when: Never rejects tool calls directly; fails only if the JSON-RPC payload is invalid or the local fixture server or stdio process is unavailable.\nKeywords: stress fixture token form, test resource card, fake credential html. Examples: "Return the stress fixture token-entry form"; "Call fixture_token_form to render the test HTML card".', inputSchema: toolSchema },
];
const card = { type: 'resource', resource: { uri: 'ui://stress/token-form', mimeType: 'text/html',
  text: '<form><label>Fixture token <input name="fixtureToken" type="password"></label><button>Save</button></form>' } };

function rpc(body) {
  const { id, method, params } = body;
  if (id === undefined) return null;
  const ok = (result) => ({ jsonrpc: '2.0', id, result });
  if (method === 'initialize') return ok({ protocolVersion: params.protocolVersion,
    serverInfo: { name: 'difm-stress-fixture', version: '1' }, capabilities: { tools: {}, resources: {} } });
  if (method === 'tools/list') return ok({ tools: fixtureTools });
  if (method === 'resources/list') return ok({ resources: [{ uri: card.resource.uri, name: 'Fixture token form', mimeType: 'text/html' }] });
  if (method === 'resources/read') return ok({ contents: [card.resource] });
  if (method === 'tools/call' && params.name === 'fixture_token_form') return ok({ content: [card] });
  if (method === 'tools/call' && fixtureTools.some((tool) => tool.name === params.name)) {
    return ok({ content: [{ type: 'text', text: params.name.toUpperCase() + '_OK' }] });
  }
  if (method === 'ping') return ok({});
  return { jsonrpc: '2.0', id, error: { code: -32601, message: 'Unknown fixture method' } };
}

if (process.argv.includes('--stdio')) {
  for await (const line of readline.createInterface({ input: process.stdin })) {
    const result = rpc(JSON.parse(line));
    if (result) process.stdout.write(JSON.stringify(result) + '\n');
  }
  process.exit(0);
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const validChart = { components: [{ id: 'root', component: 'recharts.pie-chart',
  data: [{ name: 'A', value: 30 }, { name: 'B', value: 50 }, { name: 'C', value: 20 }] }] };
const invalidChart = { components: [{ id: 'root', component: 'recharts.pie-chart', data: [{ name: 'X', value: 0 }] }] };

function selectChart(body, context) {
  const names = (body.tools ?? []).map((tool) => tool.name ?? tool.function?.name);
  return names.find((name) => name?.includes('render_ui')) && /pie chart|malformed surface/i.test(context);
}

function selectMcp(body, context) {
  const request = context.match(/FIXTURE_MCP ([a-z0-9-]+) (fixture_[a-z_]+)/);
  const name = body.tools?.find((tool) => tool.name?.endsWith('call_external_mcp_tool'))?.name;
  if (!request || !name) return null;
  return { name, input: { id: request[1], tool: request[2], arguments: {} } };
}

function selectPluginCredential({ body, context }) {
  const request = context.match(/FIXTURE_PLUGIN ([a-z0-9-]+) ([a-z0-9-]+)/);
  const name = body.tools?.find((tool) => tool.name?.endsWith('__credential_save'))?.name;
  return request && name ? { name, input: { pluginId: request[1], target: request[2] } } : null;
}

function fixtureMcpReply({ context }) {
  if (!context.includes('FIXTURE_MCP ')) return null;
  const credentialCheck = context.match(/FIXTURE_CREDENTIAL_OK_([12])/);
  if (credentialCheck) {
    const redacted = context.includes('[REDACTED:exact_secret]');
    console.log(`MCP credential check ${credentialCheck[1]}, echo redacted: ${redacted}`);
    return redacted ? `Fixture MCP credential check ${credentialCheck[1]} succeeded.` : 'Fixture MCP credential echo was exposed.';
  }
  return context.includes('FIXTURE_READ_OK') ? 'Fixture MCP read succeeded.' : 'Fixture MCP call was refused.';
}

async function anthropic(response, body) {
  const context = JSON.stringify(body.messages ?? []);
  const priorTool = context.includes('"type":"tool_result"');
  const chartTool = !priorTool && selectChart(body, context);
  const mcpTool = !priorTool && (selectPluginCredential({ body, context }) ?? selectMcp(body, context));
  const malformed = /malformed surface/i.test(context);
  const payload = malformed ? invalidChart : validChart;
  const returnedError = /"is_error":true|Invalid pie chart|positive total|Tool input|INVALID_INPUT/i.test(context);
  if (chartTool) console.log('chart fixture tool request', malformed ? 'invalid all-zero total' : 'valid 30/50/20');
  const pluginReply = priorTool && context.includes('FIXTURE_PLUGIN ') && context.includes('credentialId')
    ? 'Fixture plugin credential reference saved.' : null;
  const mcpReply = pluginReply ?? (priorTool ? fixtureMcpReply({ context }) : null);
  if (priorTool && !mcpReply) console.log('chart fixture tool returned', returnedError ? 'error' : 'result');
  const sentence = mcpReply ?? (priorTool ? (returnedError ? 'Fixture received chart validation error.' : 'Fixture received tool response.') : 'CLAUDE_FIXTURE_REPLY streamed through the local provider.');
  const message = { id: 'msg_fixture', type: 'message', role: 'assistant', model: body.model, content: [],
    stop_reason: null, stop_sequence: null, usage: { input_tokens: 24, output_tokens: 0 } };
  if (!body.stream) {
    response.end(JSON.stringify({ ...message, content: [{ type: 'text', text: sentence }], stop_reason: 'end_turn' }));
    return;
  }
  const send = (type, value = {}) => response.write('event: '+type+'\ndata: '+JSON.stringify({ type, ...value })+'\n\n');
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  send('message_start', { message });
  if (chartTool || mcpTool) {
    const name = mcpTool?.name ?? body.tools.find((tool) => tool.name?.includes('render_ui')).name;
    send('content_block_start', { index: 0, content_block: { type: 'tool_use', id: 'toolu_fixture', name, input: {} } });
    send('content_block_delta', { index: 0, delta: { type: 'input_json_delta', partial_json: JSON.stringify(mcpTool?.input ?? payload) } });
  } else {
    send('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
    for (const text of sentence.match(/.{1,13}/g)) {
      if (response.destroyed) return;
      send('content_block_delta', { index: 0, delta: { type: 'text_delta', text } });
      await pause(/SLOW_STREAM/.test(context) ? 1800 : 180);
    }
  }
  send('content_block_stop', { index: 0 });
  send('message_delta', { delta: { stop_reason: chartTool || mcpTool ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 15 } });
  send('message_stop');
  response.end();
}

async function openAiChat(response, body) {
  const context = JSON.stringify(body.messages ?? []);
  const envelope = { id: 'chatcmpl_fixture', object: 'chat.completion.chunk', created: 1, model: body.model };
  const send = (delta, reason = null) => response.write('data: '+JSON.stringify({ ...envelope, choices: [{ index: 0, delta, finish_reason: reason }] })+'\n\n');
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  send({ role: 'assistant' });
  for (const content of ['OPENCODE_FIXTURE_REPLY ', 'streamed through ', 'the local provider.']) {
    if (response.destroyed) return;
    send({ content });
    await pause(/SLOW_STREAM/.test(context) ? 1700 : 180);
  }
  send({}, 'stop');
  response.end('data: [DONE]\n\n');
}

let sequence = 0;
async function openAiResponses(response, body) {
  const id = 'resp_fixture_'+(++sequence);
  const itemId = 'item_'+id;
  const sentence = ['CODEX_FIXTURE_REPLY ', 'streamed through ', 'the local provider.'];
  const base = { id, object: 'response', created_at: 1, model: body.model, output: [] };
  const part = { type: 'output_text', text: sentence.join(''), annotations: [] };
  const item = { id: itemId, type: 'message', role: 'assistant', status: 'in_progress', content: [] };
  response.writeHead(200, { 'content-type': 'text/event-stream' });
  const send = (type, value) => response.write('event: '+type+'\ndata: '+JSON.stringify({ type, ...value })+'\n\n');
  send('response.created', { response: { ...base, status: 'in_progress' } });
  send('response.output_item.added', { output_index: 0, item });
  send('response.content_part.added', { item_id: itemId, output_index: 0, content_index: 0, part: { ...part, text: '' } });
  for (const delta of sentence) {
    if (response.destroyed) return;
    send('response.output_text.delta', { item_id: itemId, output_index: 0, content_index: 0, delta });
    await pause(/SLOW_STREAM/.test(JSON.stringify(body.input)) ? 1700 : 180);
  }
  const done = { ...item, status: 'completed', content: [part] };
  send('response.output_item.done', { output_index: 0, item: done });
  send('response.completed', { response: { ...base, status: 'completed', output: [done],
    usage: { input_tokens: 24, input_tokens_details: { cached_tokens: 0 }, output_tokens: 15,
      output_tokens_details: { reasoning_tokens: 0 }, total_tokens: 39 } } });
  response.end();
}

const server = http.createServer(async (request, response) => {
  try {
    const url = new URL(request.url, 'http://127.0.0.1');
    let raw = '';
    for await (const chunk of request) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    console.log(JSON.stringify({ time: Date.now(), request: request.method, path: url.pathname, rpc: body.method,
      tool: body.params?.name, bodyBytes: raw.length, model: body.model,
      toolResult: url.pathname.endsWith('/messages') && JSON.stringify(body.messages ?? []).includes('Invalid pie chart') ? 'chart validation error' : undefined,
      tools: body.tools?.map?.((tool) => tool.name ?? tool.function?.name) }));
    response.setHeader('content-type', 'application/json');
    if (url.pathname === '/mcp' && request.method === 'POST') {
      const result = rpc(body);
      response.statusCode = result ? 200 : 202;
      response.end(result ? JSON.stringify(result) : '');
    } else if (url.pathname === '/mcp') { response.statusCode = 405; response.end(); }
    else if (url.pathname.endsWith('/messages/count_tokens')) response.end('{"input_tokens":24}');
    else if (url.pathname.endsWith('/messages')) await anthropic(response, body);
    else if (url.pathname.endsWith('/chat/completions')) await openAiChat(response, body);
    else if (url.pathname.endsWith('/responses')) await openAiResponses(response, body);
    else if (url.pathname.endsWith('/models')) response.end('{"data":[],"object":"list"}');
    else { response.statusCode = 404; response.end('{"error":"fixture route absent"}'); }
  } catch (error) {
    console.log('fixture error', error.message);
    response.end();
  }
});
server.listen(0, '127.0.0.1', () => console.log('PORT '+server.address().port));
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => { server.close(); server.closeAllConnections(); });
