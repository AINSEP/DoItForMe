import { appendFileSync, existsSync, readFileSync, unlinkSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { setTimeout as delay } from 'node:timers/promises';
import { randomUUID } from 'node:crypto';

const [profile, engine, ...args] = process.argv.slice(2);
const marker = (name) => profile + '/' + name;
const log = (type, data) => appendFileSync(marker('engine.jsonl'), JSON.stringify({ type, engine, at: Date.now(), ...data }) + '\n');
const send = (value) => console.log(JSON.stringify(value));

if (args.includes('--version')) {
  if (engine === 'codex') await delay(1100);
  console.log(engine === 'codex' ? 'codex-cli 0.150.0' : '2.1.200 (Claude Code)');
} else if (args[0] === 'auth' || args[0] === 'login') {
  console.log(engine === 'codex' ? 'Logged in using ChatGPT' : '{"loggedIn":true}');
} else if (engine === 'claude' && args.includes('--no-session-persistence')) {
  process.stdin.resume();
  await delay(1300);
  if (existsSync(marker('interrupt-list'))) {
    unlinkSync(marker('interrupt-list'));
    log('interrupted');
    process.exitCode = 2;
  } else {
    const model = 'claude-om-fixture-' + (existsSync(marker('rescan-model')) ? readFileSync(marker('rescan-model'), 'utf8') : 'first');
    log('models', { model });
    send({ type: 'control_response', response: { subtype: 'success', response: { models: [{ value: model }] } } });
  }
} else if (engine === 'claude' && args.includes('--output-format')) {
  const session = args[args.indexOf('--resume') + 1];
  const sessionId = args.includes('--resume') ? session : randomUUID();
  const seeTools = async () => {
    const index = args.indexOf('--mcp-config');
    if (index < 0) return [];
    const raw = args[index + 1];
    const config = JSON.parse(raw.startsWith('{') ? raw : readFileSync(raw, 'utf8'));
    const source = Object.values(config.mcpServers ?? {}).find((row) => row.type === 'http');
    if (!source) return [];
    const url = new URL(source.url);
    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') throw new Error('Non-loopback fixture MCP URL');
    const headers = { ...source.headers, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
    const rpc = async (method, params, id) => {
      const response = await fetch(url, { method: 'POST', headers, signal: AbortSignal.timeout(5000),
        body: JSON.stringify({ jsonrpc: '2.0', method, params, ...(id === undefined ? {} : { id }) }) });
      const session = response.headers.get('mcp-session-id');
      if (session) headers['Mcp-Session-Id'] = session;
      const raw = await response.text();
      if (!response.ok) throw new Error('MCP ' + method + ' ' + response.status);
      if (!raw) return;
      return JSON.parse(raw.split('\n').find((line) => line.startsWith('data: '))?.slice(6) ?? raw);
    };
    await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'om-fixture', version: '1' } }, 1);
    await rpc('notifications/initialized', {});
    const native = (await rpc('tools/list', {}, 2))?.result?.tools?.map(({ name }) => name) ?? [];
    if (existsSync(marker('show-chart'))) {
      const name = native.find((candidate) => candidate.endsWith('assistant_render_ui'));
      if (!name) throw new Error('Chart tool missing from the actual roster');
      const result = await rpc('tools/call', { name, arguments: { components: [{ id: 'root', component: 'difm.data-view', blocks: [
        { type: 'card', text: 'Before the chart' },
        { type: 'chart', style: 'bar', title: 'Measured values', rows: [{ name: 'Monday', value: 4 }, { name: 'Tuesday', value: 7 }] },
        { type: 'card', text: 'After the chart' },
      ] }] } }, 4);
      log('chart', { accepted: !result?.error && !result?.result?.isError });
    }
    const found = await rpc('tools/call', { name: 'search_tools',
      arguments: { query: 'OM timing fixture metadata only browser_list_tabs', limit: 10 } }, 3);
    const ids = [];
    const visit = (value) => {
      if (Array.isArray(value)) for (const item of value) visit(item);
      else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) {
        if ((key === 'id' || key === 'toolId') && typeof item === 'string') ids.push(item);
        if (key === 'text' && typeof item === 'string') {
          try { visit(JSON.parse(item)); } catch { /* non-JSON help text */ }
        } else visit(item);
      }
    };
    visit(found?.result);
    return [...new Set([...native, ...ids])];
  };
  for await (const line of createInterface({ input: process.stdin })) {
    const frame = JSON.parse(line);
    if (frame.type !== 'user') continue;
    log('prompt');
    send({ type: 'system', subtype: 'init', session_id: sessionId });
    try { log('tools', { names: await seeTools() }); } catch (error) { log('tool-error', { message: error.message }); }
    await delay(existsSync(marker('show-idle')) ? 32_000 : 1400);
    const text = '#### Timing fixture heading\n\nOrdinary text. <script>globalThis.omUnexpectedScript = true</script>';
    send({ type: 'assistant', session_id: sessionId, message: { id: randomUUID(), role: 'assistant', content: [{ type: 'text', text }], model: 'claude-om-fixture-first' } });
    send({ type: 'result', subtype: 'success', is_error: false, session_id: sessionId, result: text,
      usage: { input_tokens: 1, output_tokens: 1 }, stop_reason: 'end_turn' });
    break;
  }
}
