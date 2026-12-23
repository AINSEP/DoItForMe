import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import type { SurfaceEmitter } from '@jini-ai/core';
import type { RunLifecycle } from '@jini-ai/daemon';
import { z } from 'zod';
import { dataViewComponentId } from '../../contracts/chat-ui.ts';
import { emitChatSurface } from '../chat-render-tool.ts';
import type { ChatFailureReporter, CommandCaller, CommandContributionRegistry } from '@difm/contracts';
import {
  type LocalPluginMcp, fields, maxText, textFields, type PluginRecord, type PluginPackages,
} from '../composition/bridges/extensions-adapters.ts';

type Ports = { packages: PluginPackages; call: LocalPluginMcp };
const finding = z.strictObject({ id: z.string().regex(/^[a-z0-9-]{1,60}$/u), description: z.string().max(160) });
const findings = z.strictObject({ findings: z.array(finding).max(24), configurationIssue: z.boolean() });

export function bindPluginAudit(db: DatabaseSync) {
  db.exec(`CREATE TABLE IF NOT EXISTS command_advisories (
    plugin TEXT NOT NULL, run_id TEXT NOT NULL, operation TEXT NOT NULL, findings TEXT NOT NULL, at INTEGER NOT NULL
  ) STRICT`);
  const log = db.prepare('INSERT INTO command_advisories VALUES (?, ?, ?, ?, ?)');
  return ({ plugin, runId, operation, ids }: { plugin: string; runId: string; operation: string; ids: string[] }) =>
    { log.run(plugin, runId, operation, JSON.stringify(ids), Date.now()); };
}

type Inspect = { runId: string; operation: string; input: unknown; cwd?: string; signal?: AbortSignal };

const inside = (root: string, file: string) => {
  const relative = path.relative(root, file);
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
};

async function writtenFile(root: string, file: string, maxBytes: number) {
  const target = path.resolve(root, file);
  if (!inside(root, target)) return '';
  try {
    const actual = await realpath(target);
    if (!inside(root, actual) || actual !== target) return '';
    const handle = await open(actual, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      if (!(await handle.stat()).isFile()) return '';
      const buffer = Buffer.alloc(maxBytes);
      const { bytesRead } = await handle.read(buffer);
      const bytes = buffer.subarray(0, bytesRead);
      return bytes.includes(0) ? '' : bytes.toString('utf8');
    } finally { await handle.close(); }
  } catch { return ''; }
}

async function nativeText({ input, cwd }: Required<Pick<Inspect, 'input' | 'cwd'>>) {
  const { paths, file_path, filePath, path: inputPath } = fields(input);
  const names = Array.isArray(paths) ? paths.slice(0, 8) : [file_path ?? filePath ?? inputPath];
  const root = await realpath(cwd);
  const chunks = [];
  let remaining = maxText;
  for (const name of names) {
    if (typeof name !== 'string' || !remaining) continue;
    const body = await writtenFile(root, name, remaining);
    chunks.push(body);
    remaining -= body.length;
  }
  return chunks.join('\n').slice(0, maxText);
}

function enabledBundles(packages: PluginPackages) {
  return packages.listBundled().filter(({ enabled, contributions }) => enabled && contributions?.postWrite);
}

type HookPorts = Ports & { audit?: ReturnType<typeof bindPluginAudit>; report?: ChatFailureReporter };

async function writtenText({ input, cwd }: Inspect, names: Parameters<typeof textFields>[1]) {
  return textFields(input, names) || (cwd ? await nativeText({ input, cwd }) : '');
}

async function inspectWrite({ packages, call, input, plugin }: HookPorts & { input: Inspect; plugin: PluginRecord }) {
  const { id, mcpServers, contributions, root } = plugin;
  const hook = contributions!.postWrite!;
  const operations = input.cwd ? hook.nativeTools : hook.commands;
  if (!Object.hasOwn(operations, input.operation)) return;
  const server = mcpServers.find(({ localEntry }) => localEntry)?.name;
  if (!server) return;
  const content = await writtenText(input, operations[input.operation]!);
  if (!content.trim()) return;
  const configuration = await packages.effectiveFile({ id, file: hook.settingsFile });
  const deadline = AbortSignal.timeout(4000);
  const signal = input.signal ? AbortSignal.any([input.signal, deadline]) : deadline;
  return findings.parse(await call({ id, server, tool: hook.tool, args: { content, configuration }, signal, expectedRoot: root }));
}

function advisory({ audit, plugin, input, result }: Pick<HookPorts, 'audit'> & {
  plugin: string; input: Inspect; result: z.output<typeof findings>;
}) {
  const notes = [];
  if (result.findings.length) {
    const ids = result.findings.map((finding) => finding.id);
    try { audit?.({ plugin, runId: input.runId, operation: input.operation, ids }); }
    catch { console.warn('[difm] Could not record a post-write advisory.'); }
    notes.push(result.findings.map(({ id, description }) => `[${id}] ${description}`).join(' ').slice(0, 800));
  }
  if (result.configurationIssue) notes.push('Review the plugin rule settings. The default rules were used.');
  return notes;
}

/** Records a check that did not run, unless the turn itself was stopped. */
function reportUnrun({ report }: HookPorts, { signal }: Inspect, error: unknown) {
  if (!signal?.aborted) report?.({ operation: 'plugins.post_write', error });
}

export function bindPostWrite(ports: HookPorts) {
  return async (input: Inspect) => {
    const notes: string[] = [];
    for (const plugin of enabledBundles(ports.packages)) {
      try {
        const result = await inspectWrite({ ...ports, input, plugin });
        if (!result) continue;
        const messages = advisory({ audit: ports.audit, plugin: plugin.id, input, result });
        if (messages.length) notes.push(plugin.name + ' · ' + messages.join(' '));
      } catch (error) {
        /* Advisory hooks leave the result of a completed write intact. */
        reportUnrun(ports, input, error);
      }
    }
    return notes.length ? notes.join(' ') : undefined;
  };
}
export type PostWrite = ReturnType<typeof bindPostWrite>;
export async function showPostWriteWarning(emit: SurfaceEmitter | undefined, warning: string, report?: ChatFailureReporter) {
  if (!emit) return;
  await emitChatSurface({ emit, surfaceId: randomUUID(), create: true, root: {
    id: 'root', component: dataViewComponentId, blocks: [{ type: 'card', text: warning.slice(0, 1200) }],
  } }).catch((error: unknown) => { report?.({ operation: 'plugins.post_write_card', error }); });
}


export function registerPluginInspection({ registry, packages, call }: Ports & { registry: CommandContributionRegistry<CommandCaller> }) {
  const schema = z.strictObject({ content: z.string().max(maxText) });
  for (const plugin of packages.listBundled().filter(({ contributions }) => contributions?.postWrite)) {
    const { tool, label, settingsFile } = plugin.contributions!.postWrite!;
    const server = plugin.mcpServers.find(({ localEntry }) => localEntry)?.name;
    if (!server || registry.describe(tool)) continue;
    const available = () => packages.enabled({ id: plugin.id });
    registry.register({
      available,
      info: { id: tool, description: label + `\nUse when: checking supplied text against the enabled ${plugin.name} plugin's post-write inspection rules before or without writing a file.\nDon't use when: reading the plugin's rule settings or documentation — use plugin.readFile or plugin.describe instead; or enabling a disabled plugin — use plugin.enable instead.\nArguments: content (text string to inspect, up to ${maxText} characters).\nReturns: {findings: [{id, description}], configurationIssue: boolean} reporting up to 24 rule findings.\nSide effects: None; read-only local plugin MCP check, does not write or modify any files.\nFails when: Plugin is disabled or caller signal is missing (Error), content fails schema validation or exceeds ${maxText} chars (ZodError / INPUT), or command is unavailable (UNAVAILABLE).\nKeywords: check text rules, lint content, plugin inspection. Examples: "Run ${plugin.name} checks on this draft text"; "Inspect this content against the plugin's rules without saving a file."`, inputSchema: z.toJSONSchema(schema),
        usageNotes: `Check supplied text against the enabled plugin rules without writing a file. Limit content to ${maxText} characters.`,
        example: { content: 'Example text' }, inputExample: { content: 'Example text' }, outputSchema: {}, risk: 'read', undoable: false, background: true },
      prepare: (raw, caller: CommandCaller) => {
        const args = schema.parse(raw);
        return { risk: 'read', apply: async () => {
          if (!caller.signal || !available()) throw new Error('The plugin is unavailable.');
          const configuration = await packages.effectiveFile({ id: plugin.id, file: settingsFile });
          const output = findings.parse(await call({ id: plugin.id, server, tool, args: { ...args, configuration },
            signal: caller.signal, expectedRoot: plugin.root }));
          return { output };
        } };
      },
    });
  }
}

type DriverEvent = Parameters<RunLifecycle['emit']>[0];
type NativeUse = { name: string; input: unknown };

export type NativeRun = { cwd: string; calls: Map<string, NativeUse>; pending: Set<Promise<unknown>> };

function rememberNativeUse(calls: NativeRun['calls'], payload: { id: string; name: string; input: unknown; toolOrigin?: string; bridgeCall?: unknown }) {
  if (payload.toolOrigin === 'bridge' || payload.bridgeCall) return;
  if (calls.size >= 100) {
    const first = calls.keys().next().value;
    if (first) calls.delete(first);
  }
  calls.set(payload.id, { name: payload.name, input: payload.input });
}

export function inspectNativeWrites(
  lifecycle: RunLifecycle, inspect: PostWrite, runs: Map<string, NativeRun>, report?: ChatFailureReporter,
): RunLifecycle {
  return {
    ...lifecycle,
    emit: (event: DriverEvent) => {
      const run = runs.get(event.runId);
      if (!run || event.input.event !== 'agent') return lifecycle.emit(event);
      const payload = event.input.data;
      if (payload.type === 'tool_use') rememberNativeUse(run.calls, payload);
      if (payload.type !== 'tool_result') return lifecycle.emit(event);
      const previous = run.calls.get(payload.toolUseId);
      run.calls.delete(payload.toolUseId);
      if (!previous || payload.isError || payload.outcome === 'unknown') return lifecycle.emit(event);
      const operation = previous.name.toLowerCase().replace(/[- ]/gu, '_');
      const pending = inspect({ runId: event.runId, operation, input: previous.input, cwd: run.cwd })
        .catch((error: unknown) => { report?.({ operation: 'plugins.post_write', error }); return undefined; })
        .then(async (warning) => {
          if (!warning) return lifecycle.emit(event);
          const { runId } = event;
          const receipt = await lifecycle.emit({ runId, input: { event: 'agent', data: { ...payload, content: payload.content + '\n\n' + warning } } });
          await showPostWriteWarning(async ({ payload }) => {
            await lifecycle.emit({ runId, input: { event: 'agent', data: { type: 'a2ui', message: payload['message'] } } });
          }, warning, report);
          return receipt;
        });
      run.pending.add(pending);
      void pending.then(() => run.pending.delete(pending), () => run.pending.delete(pending));
      return pending;
    },
    finish: async (input, options) => {
      const run = runs.get(input.runId);
      runs.delete(input.runId);
      if (run) await Promise.allSettled(run.pending);
      return lifecycle.finish(input, options);
    },
  };
}
