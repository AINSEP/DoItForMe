// Restrict the upstream MCP surface to fixture work. This is not a browser driver;
// accepted calls go unchanged to the real companion and extension.
import { appendFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline';
import { fixtureUrl, requireLoopbackOrigin } from '../fixtures/ainsep-sites/index.mjs';

const tools = new Set([
  'list_connected_browsers', 'select_browser', 'switch_browser', 'browser_request_tab', 'browser_open',
  'browser_list_tabs', 'browser_release_tab', 'browser_snapshot', 'browser_element', 'browser_extract', 'browser_find',
  'browser_wait', 'browser_verify', 'browser_click', 'browser_type', 'browser_press', 'browser_scroll',
  'browser_select', 'browser_check', 'browser_fill_form', 'browser_form_fill', 'browser_history', 'browser_navigate',
  'browser_tab', 'browser_handoff', 'browser_upload', 'browser_download',
]);
const navigation = new Set(['browser_open', 'browser_navigate', 'browser_tab', 'browser_wait', 'browser_download']);
export const target = 'chrome-for-testing';
export const clientLabel = 'DIFM AINSEP eval';

function validate(name, args, { origin, upload }) {
  if (!tools.has(name)) throw new Error('Tool unavailable in the fixture suite.');
  if (['select_browser', 'switch_browser'].includes(name) && (args.browser !== target || args.profile)) {
    throw new Error('Only the throwaway Chrome for Testing connection is available.');
  }
  if (navigation.has(name) && args.url !== undefined) fixtureUrl(args.url, origin);
  if (name === 'browser_upload' && (args.paths?.length !== 1 || args.paths[0] !== upload || args.screenshot !== undefined || args.fileIds !== undefined)) {
    throw new Error('Only the declared synthetic upload file is available.');
  }
  if (name === 'browser_handoff' && !['request', 'status', 'wait'].includes(args.action)) {
    throw new Error('Use a handoff scoped to a fixture tab.');
  }
}

export function startRestrictedMcp(config) {
  requireLoopbackOrigin(config.origin);
  const session = randomUUID();
  const child = spawn(process.execPath, [config.companion, 'mcp', '--browser', target], {
    env: { PATH: '/usr/bin:/bin', HOME: config.home, AINSEP_SOCKET_DIR: config.socketDir },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const pending = new Map();
  const write = (stream, message) => stream.write(JSON.stringify(message) + '\n');
  const audit = (entry) => appendFileSync(config.log, JSON.stringify({ at: Date.now(), session, ...entry }) + '\n', { mode: 0o600 });
  const stop = () => { child.stdin.end(); child.kill(); };
  child.stdin.on('error', stop);
  child.on('error', stop);
  process.stdout.on('error', stop);
  process.on('SIGTERM', stop);
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  input.on('close', stop);
  child.on('close', () => { input.close(); process.stdin.pause(); });
  input.on('line', (line) => {
    let request;
    try { request = JSON.parse(line); } catch { stop(); return; }
    const { id, method, params } = request;
    if (method === 'initialize') request.params = { ...params, clientInfo: { ...params?.clientInfo, name: clientLabel } };
    if (method === 'tools/list') pending.set(id, { method });
    if (method === 'tools/call') {
      const { name, arguments: args = {} } = params ?? {};
      // Record selectors and operation facts, not arbitrary typed text or uploaded bytes.
      const selected = Object.fromEntries(['tabId', 'url', 'action', 'direction', 'reason', 'frameId', 'ref'].filter((key) => args?.[key] !== undefined).map((key) => [key, args[key]]));
      try { validate(name, args, config); } catch (error) {
        audit({ phase: 'blocked', name, reason: error.message });
        write(process.stdout, { jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text: error.message }] } });
        return;
      }
      pending.set(id, { method, name, args: selected });
      audit({ phase: 'call', name, args: selected });
    }
    write(child.stdin, request);
  });
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (line) => {
    let response;
    try { response = JSON.parse(line); } catch { stop(); return; }
    const call = pending.get(response.id);
    pending.delete(response.id);
    if (call?.method === 'tools/list' && response.result?.tools) {
      response.result.tools = response.result.tools.filter(({ name }) => tools.has(name));
    }
    if (call?.method === 'tools/call') {
      const result = response.result?.structuredContent;
      const error = Boolean(response.error || response.result?.isError);
      // Preserve browser-owned tab IDs, URLs, and handoff/share statuses for grading.
      const summarize = (item) => Object.fromEntries(['tabId', 'url', 'shared', 'status', 'reason', 'released', 'dispatched'].filter((key) => item?.[key] !== undefined).map((key) => [key, item[key]]));
      const receipt = { ...summarize(result), ...(Array.isArray(result?.tabs) && { tabs: result.tabs.map(summarize) }),
        ...(Array.isArray(result?.frames) && { frames: result.frames.map(({ frameId, url }) => ({ frameId, url })) }) };
      const hint = error ? String(response.result?.content?.[0]?.text ?? '').slice(0, 240) : undefined;
      audit({ phase: 'result', name: call.name, args: call.args, ok: !error, receipt, ...(hint && { hint }) });
    }
    write(process.stdout, response);
  });
}
