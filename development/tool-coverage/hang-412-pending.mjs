// Temporary #412 diagnostics, loaded only with DIFM_HANG_PENDING=1. They record and change no result:
// which promises are unsettled when the fixture host stops, and why a live CLI session was or was not reused.
import { createHook } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { appendFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join } from 'node:path';

const root = process.env.TOOL_COVERAGE_FIXTURE;
globalThis.__hangReuse = (value) => appendFileSync(join(root, 'hang-reuse.jsonl'), JSON.stringify({ at: new Date().toISOString(), ...value }) + '\n');
const anchor = 'compatible({ launch, input }) {';
const names = ['cliIsolation', 'command', 'argv', 'childEnv', 'cwd', 'nativeCapabilities', 'model', 'reasoning', 'extraAllowedDirs',
  'readOnlyExtraDirs', 'permissionMode', 'filesystemAccess', 'subagentStartContext', 'systemPromptOverlay', 'bridge', 'personal'];
const short = (value) => createHash('sha256').update(JSON.stringify(value) ?? 'undefined').digest('hex').slice(0, 10);
globalThis.__hangConfig = (config, paths) => {
  let text = config;
  for (const path of paths) if (path) text = text.replaceAll(path, '<private>');
  globalThis.__hangReuse({ digestInputs: Object.fromEntries(JSON.parse(text).map((value, i) => [names[i],
    i === 2 ? value.map((arg) => (arg.length > 60 || arg.startsWith('{') ? '#' + short(arg) : arg))
      : i === 3 ? Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, short(entry)])) : short(value)])) });
};
registerHooks({ load(url, context, nextLoad) {
  const loaded = nextLoad(url, context);
  if (url.endsWith('/agent-executor/live-chat/adapters/stream-session.js')) {
    const line = 'const paths = [input.filesystemTempDir, input.filesystemRuntimeTempBase, path];';
    return { ...loaded, source: String(loaded.source).replace(line, line + ' globalThis.__hangConfig(config, paths);') };
  }
  if (!url.endsWith('/agent-runtime/dist/defs/claude/live-chat-session.js')) return loaded;
  const source = String(loaded.source).replace(anchor, anchor + `
        globalThis.__hangReuse({ closing: this.closing, sameConfig: launch.config === this.ports.config, newSessionId: !!input.newSessionId,
          resumeSessionId: input.resumeSessionId ?? null, liveSessionId: this.sessionId ?? null, childExitCode: this.child?.exitCode ?? null });`);
  return { ...loaded, source };
} });

const pending = new Map();
const hook = createHook({
  init(id, type, trigger) {
    if (type !== 'PROMISE') return;
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 30;
    const holder = {};
    Error.captureStackTrace(holder);
    pending.set(id, { id, trigger, at: Date.now(), holder });
    Error.stackTraceLimit = limit;
  },
  promiseResolve(id) { pending.delete(id); },
  destroy(id) { pending.delete(id); },
});
hook.enable();

process.prependListener('SIGTERM', () => {
  hook.disable();
  const rows = [...pending.values()].map(({ id, trigger, at, holder }) => ({ id, trigger, at: new Date(at).toISOString(),
    frames: holder.stack.split('\n').slice(1).map((line) => line.trim().replace(/file:\/\/\S*?\/node_modules\/(?!\.pnpm)/u, '').replace(/\/home\/\S*?\/DoItForMe\//gu, ''))
      .filter((line) => !/node:internal|hang-412-pending/u.test(line)) })).filter(({ frames }) => frames.length);
  writeFileSync(join(root, 'hang-pending.json'), JSON.stringify(rows));
});
