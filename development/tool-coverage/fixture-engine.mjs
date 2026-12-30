// A synthetic Claude CLI. It only uses the loopback MCP server provided to this turn.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { publish, waitForJson } from './artifacts.mjs';
import { append } from './hang-412-capture.mjs';

const [root, ...args] = process.argv.slice(2);
const log = (value) => append(join(root, 'hang-engine.jsonl'), { pid: process.pid, ...value });
const send = (frame) => { log({ out: frame }); console.log(JSON.stringify(frame)); };
const model = 'claude-tool-coverage-fixture';

async function launchServers() {
  const offset = args.indexOf('--mcp-config');
  assert.notEqual(offset, -1);
  const raw = args[offset + 1];
  return JSON.parse(raw.startsWith('{') ? raw : await readFile(raw, 'utf8')).mcpServers;
}

/** `set` holds the servers of a `mcp_set_servers` request; a one-shot run names them at launch instead. */
async function connect(set) {
  const server = Object.values(set ?? await launchServers()).find(({ type }) => type === 'http');
  const url = new URL(server.url);
  assert.equal(url.hostname, '127.0.0.1');
  const headers = { ...server.headers, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  let id = 0;
  async function rpc(method, params, request = true) {
    const response = await fetch(url, { method: 'POST', headers, signal: AbortSignal.timeout(20_000),
      body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(request ? { id: ++id } : {}) }) });
    const session = response.headers.get('mcp-session-id');
    if (session) headers['Mcp-Session-Id'] = session;
    const body = await response.text();
    assert(response.ok, 'Fixture MCP HTTP ' + response.status);
    if (!body) return;
    const decoded = JSON.parse(body.split('\n').find((line) => line.startsWith('data: '))?.slice(6) ?? body);
    if (decoded.error) throw new Error(JSON.stringify(decoded.error));
    return decoded.result;
  }
  await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'difm-coverage', version: '1' } });
  await rpc('notifications/initialized', {}, false);
  return rpc;
}

const textReply = (sessionId, text) => send({ type: 'assistant', session_id: sessionId,
  message: { id: randomUUID(), role: 'assistant', model, content: [{ type: 'text', text }] } });
const succeed = (sessionId, result) => send({ type: 'result', subtype: 'success', is_error: false, session_id: sessionId, result,
  usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });

/** A chat typed in the page: a long answer that never ends by itself, or an ordinary next one. */
async function chatTurn(sessionId, kind, prompt) {
  send({ type: 'system', subtype: 'init', session_id: sessionId });
  if (kind === 'long answer') {
    textReply(sessionId, 'Long answer, part one of many. ' + 'The harbour goes on and on. '.repeat(8));
    return new Promise((resolve) => setTimeout(resolve, 60_000));
  }
  await publish(join(root, 'next-prompt.json'), { prompt });
  textReply(sessionId, 'Only the new question is answered.');
  succeed(sessionId, 'Only the new question is answered.');
}

/** A turn that can show approval cards (Full CLI access) is a live session: the app first installs
 *  its permission hook and then its tool servers, and waits for the CLI to accept both. */
function answerControl({ request_id, request }) {
  send({ type: 'control_response', response: { subtype: 'success', request_id,
    response: request.subtype === 'mcp_set_servers' ? { added: Object.keys(request.servers), removed: [], errors: {} } : {} } });
  return request.servers;
}

async function run() {
  let servers;
  // Like the CLI, one process is one session and answers every turn until its input closes. A process that
  // stops answering but stays alive leaves the next turn waiting on it.
  const sessionId = randomUUID();
  log({ start: args.filter((arg) => arg.startsWith('--')) });
  process.on('exit', (code) => log({ exit: code }));
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.once(signal, () => { log({ signal }); process.kill(process.pid, signal); });
  process.stdin.on('end', () => log({ stdin: 'end' }));
  for await (const line of createInterface({ input: process.stdin })) {
    const frame = JSON.parse(line);
    log({ in: frame });
    if (frame.type === 'control_request') servers = answerControl(frame) ?? servers;
    if (frame.type !== 'user') continue;
    // The live session shows a reply only after the CLI echoes the owner's message back.
    if (args.includes('--replay-user-messages')) send({ ...frame, isReplay: true });
    const prompt = [frame.message.content].flat().map((part) => part.text ?? part).join('\n');
    // The newest request comes last; anything before it is quoted history.
    const typed = [...prompt.matchAll(/tool-coverage (fixture|long answer|next question)/gu)].at(-1)?.[1];
    if (typed && typed !== 'fixture') { await chatTurn(sessionId, typed, prompt); continue; }
    const request = /tool-coverage fixture ([a-f0-9-]{36})/u.exec(JSON.stringify(frame.message.content));
    assert(request, 'Expected a tool coverage fixture turn');
    const dir = join(root, request[1]);
    send({ type: 'system', subtype: 'init', session_id: sessionId });
    try {
      const rpc = await connect(servers);
      const names = [];
      let cursor;
      const seen = new Set();
      do {
        const result = await rpc('tools/list', cursor ? { cursor } : {});
        names.push(...result.tools.map(({ name }) => name));
        cursor = result.nextCursor;
        assert(!seen.has(cursor), 'MCP repeated a pagination cursor');
        seen.add(cursor);
      } while (cursor);
      await publish(join(dir, 'mcp.json'), { names });
      for (let n = 0; ; n++) {
        const call = await waitForJson(join(dir, n + '-call.json'), 50_000);
        if (call.end) break;
        try { await publish(join(dir, n + '-result.json'), { result: await rpc('tools/call', call) }); }
        catch (error) { await publish(join(dir, n + '-result.json'), { error: error.message }); }
      }
    } catch (error) {
      await publish(join(dir, 'mcp.json'), { error: error.message });
      throw error;
    }
    const text = 'Synthetic tool coverage fixture finished.';
    textReply(sessionId, text);
    succeed(sessionId, text);
  }
}

if (import.meta.main) {
  if (args.includes('--version')) console.log('2.1.200 (Claude Code)');
  else if (args[0] === 'auth') console.log('{"loggedIn":true}');
  // The flags a live session needs. Without them a typed turn cannot show approval cards and is refused.
  else if (args.includes('--help')) console.log('--name <name>\n--replay-user-messages');
  else if (args.includes('--no-session-persistence')) {
    send({ type: 'control_response', response: { subtype: 'success', response: { models: [{ value: model }] } } });
  } else await run();
}
