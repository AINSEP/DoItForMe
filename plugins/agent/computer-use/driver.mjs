import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

export function openDriver({ env }) {
  const command = process.platform === 'win32' ? 'cua-driver.exe' : 'cua-driver';
  const child = spawn(command, ['mcp'], { env, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  const lines = createInterface({ input: child.stdout });
  const pending = new Map();
  let serial = 0;
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    lines.close();
    child.stdin.destroy();
    child.kill();
    for (const { reject } of pending.values()) reject(new Error('Cua Driver disconnected. Check its installation and desktop permissions.'));
    pending.clear();
  }
  child.on('error', close);
  child.on('exit', close);
  child.stdin.on('error', close);
  lines.on('close', close);
  lines.on('line', (line) => {
    if (line.length > 8_000_000) return close();
    let response;
    try { response = JSON.parse(line); } catch { return close(); }
    if (!response || typeof response !== 'object') return close();
    const request = pending.get(response.id);
    if (!request) return;
    pending.delete(response.id);
    if (response.error) request.reject(new Error('Cua Driver rejected the request.'));
    else request.resolve(response.result);
  });

  function request(method, params, signal) {
    signal.throwIfAborted();
    if (closed) throw new Error('Cua Driver is unavailable. Install it and add it to the app’s PATH.');
    const id = ++serial;
    const abort = () => {
      if (!closed) child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled',
        params: { requestId: id, reason: 'Control stopped' } }) + '\n');
      close();
    };
    const deadline = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      deadline.addEventListener('abort', abort, { once: true });
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    }).finally(() => deadline.removeEventListener('abort', abort));
  }

  let ready;
  const initialize = async (signal) => {
    const result = await request('initialize', { protocolVersion: '2025-06-18', capabilities: {},
      clientInfo: { name: 'Do It For Me Computer Use', version: '1.0.0' } }, signal);
    if (result?.serverInfo?.name !== 'cua-driver' || !result.capabilities?.tools) {
      close();
      throw new Error('The installed Cua Driver has an unsupported MCP interface.');
    }
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n');
    const inventory = await request('tools/list', {}, signal);
    return new Set(inventory?.tools?.map(({ name }) => name));
  };

  return {
    close,
    async call(name, args, signal) {
      const tools = await (ready ??= initialize(signal));
      if (!tools.has(name)) throw new Error('This Cua Driver version is missing a required tool. Update the driver.');
      const response = await request('tools/call', { name, arguments: args }, signal);
      if (!response || response.isError || ['refused', 'unknown'].includes(response.structuredContent?.execution_state) ||
          ['refused', 'partial', 'unverifiable', 'no_effect'].includes(response.structuredContent?.effect)) {
        throw new Error('Cua Driver could not verify this request.');
      }
      return { data: response.structuredContent ?? {}, content: response.content ?? [] };
    },
  };
}
