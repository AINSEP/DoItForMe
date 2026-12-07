// Eval-only transport guard. The real upstream MCP server, native host and extension
// execute every forwarded call. Never make this available to a normal app profile.
import { randomUUID } from 'node:crypto';
import { appendFileSync } from 'node:fs';
import { PassThrough } from 'node:stream';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const tools = new Set(`list_connected_browsers select_browser switch_browser
  browser_open browser_request_tab browser_list_tabs browser_release_tab browser_snapshot
  browser_extract browser_find browser_element browser_page_text browser_history browser_navigate
  browser_click browser_type browser_select browser_check browser_press browser_scroll browser_wait
  browser_fill_form browser_form_fill browser_verify browser_tab browser_handoff browser_batch
  browser_upload browser_list_attachments browser_download browser_screenshot`.split(/\s+/u));

export function fixtureURL(value, origin) {
  if (typeof value !== 'string' || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === 'http:' && url.origin === origin && !url.username && !url.password;
}

function accepts(name, args, { origin, browser, upload }, nested = false) {
  if (!tools.has(name) || !args || typeof args !== 'object' || Array.isArray(args)) return false;
  if (args.url !== undefined && !fixtureURL(args.url, origin)) return false;
  if (name === 'select_browser' || name === 'switch_browser') return args.browser === browser && (!args.profile || args.profile === '');
  if (name === 'browser_batch') return !nested && Array.isArray(args.steps)
    && args.steps.every((step) => accepts(step?.name, step?.arguments ?? {}, { origin, browser, upload }, true));
  if (name === 'browser_upload') {
    // Only this file, created in the runner's private root, can ever reach the extension.
    return !args.fileIds && !args.screenshot && Array.isArray(args.paths) && args.paths.length === 1 && args.paths[0] === upload;
  }
  return true;
}

function metadata(name, args, value, origin) {
  const out = {};
  if (Number.isInteger(value.tabId ?? args.tabId)) out.tabId = value.tabId ?? args.tabId;
  if (args.action) out.action = args.action;
  if (args.direction) out.direction = args.direction;
  if (args.reason || name === 'browser_handoff' && args.action === 'request') out.reason = args.reason ?? 'manual';
  if (typeof value.status === 'string') out.status = value.status;
  if (typeof value.shared === 'boolean') out.shared = value.shared;
  if (name === 'browser_list_tabs' && Array.isArray(value.tabs)) {
    out.tabs = value.tabs.map(({ tabId, url }) => ({ tabId, route: fixtureURL(url, origin) ? new URL(url).pathname : null }));
  }
  const url = [value.url, value.frames?.[0]?.url, args.url].find((entry) => fixtureURL(entry, origin));
  if (url) out.route = new URL(url).pathname;
  return out;
}

export async function serveFixtureMcp({ upstream, origin, browser, sockets, upload, audit }) {
  const dir = (file) => pathToFileURL(path.join(upstream, 'src', 'companion', file)).href;
  const [{ serveMcp }, { encodeMessage, readMessages }] = await Promise.all([import(dir('mcp.mjs')), import(dir('wire.mjs'))]);
  const input = new PassThrough();
  const output = new PassThrough();
  const upstreamMcp = serveMcp({ input, output, socketDirectory: sockets, browser });
  const session = randomUUID();
  const calls = new Map();
  const write = (message) => process.stdout.write(encodeMessage(message));
  const record = (operation, outcome, extra) =>
    appendFileSync(audit, JSON.stringify({ at: Date.now(), session, operation, outcome, ...extra }) + '\n', { mode: 0o600 });
  const close = () => { upstreamMcp.close(); input.destroy(); output.destroy(); process.stdin.pause(); };
  const deny = (id, text) => write({ jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text }] } });
  process.stdin.once('end', close);
  process.stdout.once('error', close);
  readMessages(process.stdin, { onError: close, onMessage: (request) => {
    if (request?.method === 'tools/call') {
      const { name, arguments: args = {} } = request.params ?? {};
      if (request.id === undefined) return;
      if (!accepts(name, args, { origin, browser, upload })) {
        record('fixture.policy', 'blocked');
        return deny(request.id, 'Only the disposable AINSEP browser, local fixture origin, and supplied synthetic attachment are allowed.');
      }
      if (calls.has(request.id) || calls.size >= 32) return deny(request.id, 'Too many pending requests or duplicate request ID.');
      calls.set(request.id, { name, args });
      record(name, 'started', metadata(name, args, {}, origin));
    } else if (request?.method === 'notifications/cancelled') {
      calls.delete(request.params?.requestId);
    }
    input.write(encodeMessage(request));
  } });
  readMessages(output, { onError: close, onMessage: (response) => {
    if (Array.isArray(response.result?.tools)) response.result.tools = response.result.tools.filter(({ name }) => tools.has(name));
    const call = calls.get(response.id);
    if (call) {
      calls.delete(response.id);
      const value = response.result?.structuredContent ?? {};
      const urls = [value.url, ...(Array.isArray(value.tabs) ? value.tabs.map(({ url }) => url) : [])];
      if (urls.some((url) => url && !fixtureURL(url, origin))) {
        record('fixture.policy', 'blocked');
        return deny(response.id, 'The tab is not on the disposable fixture origin.');
      }
      const failed = response.error || response.result?.isError || value.complete === false || value.conditionMet === false;
      record(call.name, failed ? 'failed' : 'completed', metadata(call.name, call.args, value, origin));
      // Batch steps get their own evidence, including partial failures.
      if (call.name === 'browser_batch') {
        for (const [index, entry] of (value.entries ?? []).entries()) {
          const step = call.args.steps[index];
          if (step) record(step.name, entry.error ? 'failed' : 'completed',
            metadata(step.name, step.arguments ?? {}, entry.result ?? {}, origin));
        }
      }
    }
    write(response);
  } });
}
