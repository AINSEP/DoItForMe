import { type ExtensionReporter } from '../../core/tool-failure.ts';
import type { McpSessionPort } from '@jini-ai/mcp/federation';

export const pluginIdleMs = 5 * 60_000;

export function idleSession(open: Promise<McpSessionPort>, expired: () => void, report?: ExtensionReporter) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let count = 0;
  let closed = false;
  async function close() {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    expired();
    await open.then((session) => session.close({})).catch((error: unknown) => { report?.({ operation: 'extensions.session.close', error }); });
  }
  const reset = () => {
    clearTimeout(timer);
    if (closed || count) return;
    timer = setTimeout(() => void close(), pluginIdleMs);
    timer.unref();
  };
  reset();
  return { close, touch: reset, idle: () => count === 0, async use<T>(call: (session: McpSessionPort) => Promise<T>) {
    if (closed) throw new Error('The plugin connection expired. Retry the request.');
    count++;
    clearTimeout(timer);
    try { return await call(await open); }
    finally { count--; reset(); }
  } };
}
