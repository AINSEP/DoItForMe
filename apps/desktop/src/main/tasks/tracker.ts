import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { parse } from 'csv-parse/sync';
import { maxTrackerBytes, maxTrackerRows, trackerSource, trackerTask, type TrackerPreview, type TrackerSource, type TrackerTask } from '../../contracts/tracker.ts';
import type { PluginContributions } from '../../contracts/plugin-contributions.ts';
import type { Task } from '../../contracts/tasks.ts';
import type { CommandCaller } from '../commands/service.ts';
import type { DesktopLibrary } from '../composition/bridges/library-resources.ts';
import { visibleItem } from '@difm/library-media/tools';
import type { LocalPluginMcp } from '../plugins/local-mcp.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import { workspaceFileGrants } from '../workspace-files.ts';
import type { TaskService } from './service.ts';

type Tracker = NonNullable<PluginContributions['tracker']>;
type Identity = { title: string; fields?: Task['fields'] };
const parsed = z.object({ rows: z.array(z.unknown()).max(maxTrackerRows), ignored: z.number().int().nonnegative() });

export async function readTrackerFile({ library, files }: Pick<DesktopLibrary, 'library' | 'files'>, reference: string, caller: CommandCaller) {
  const chatId = caller.chatScope?.libraryChatId;
  if (!chatId) throw new Error('Supply Markdown, CSV, or an authorized Library reference from desktop chat.');
  const item = visibleItem({ library, reference, chatId, approved: workspaceFileGrants(caller.chatScope) });
  if (!item.size || item.size > maxTrackerBytes || !/^text\/(?:markdown|plain|csv)$/u.test(item.mime)) {
    throw new Error('Choose a Markdown or CSV tracker up to 1 MiB.');
  }
  const bytes = await files.read({ ...item, limit: item.size });
  return trackerSource(item.name, item.mime, new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

function identity({ item, config }: { item: Identity; config: Tracker }) {
  const normalized = (value: string | undefined) => (value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  const field = (key?: string) => key ? normalized(item.fields?.[key]) : '';
  const parts = config.identityFields.map(field);
  return { key: parts.every(Boolean) ? JSON.stringify(parts) : normalized(item.title),
    scope: field(config.scopeField), reference: field(config.referenceField) };
}

function classifyTrackerRows({ rows, existing, config }: { rows: readonly TrackerTask[]; existing: readonly Task[]; config: Tracker }) {
  const known = existing.map((item) => identity({ item, config }));
  return rows.map((row) => {
    const next = identity({ item: row.input, config });
    const duplicate = known.some(({ key, scope, reference }) => {
      if (next.reference && reference && next.scope === scope) return reference === next.reference;
      return key === next.key;
    });
    if (!duplicate) known.push(next);
    return { ...row, duplicate };
  });
}

function readTrackerRows(value: unknown, typeId: string) {
  const { rows, ignored } = parsed.parse(value);
  const validated = rows.flatMap((item) => {
    const result = trackerTask.safeParse(item);
    return result.success && result.data.input.typeId === typeId ? [result.data] : [];
  });
  if (!validated.length) throw new Error('The tracker did not contain any importable rows.');
  return { rows: validated, ignored: ignored + rows.length - validated.length };
}

export function bindTrackerImport({ tasks, packages, call }: { tasks: TaskService; packages: PluginPackages; call: LocalPluginMcp }) {
  const controller = new AbortController();
  const available = ({ typeId, pluginId }: { typeId: string; pluginId: string }) => {
    try {
      const plugin = packages.get({ id: pluginId });
      const config = plugin.contributions?.tracker;
      if (plugin.bundled && plugin.enabled && config?.typeId === typeId) return config;
    } catch { /* Built-in task types can have no installed plugin. */ }
  };
  const requireTracker = (typeId: string) => {
    const { pluginId } = tasks.types.requireEnabled({ id: typeId });
    const config = available({ typeId, pluginId });
    if (!config) throw new Error('Enable the tracker import plugin.');
    return { pluginId, config };
  };
  const stage = bindTrackerStage({ tasks, requireTracker });
  return { available, stop: () => { controller.abort(); stage.clear(); },
    preview: bindPreview({ tasks, call, controller, requireTracker, stage }), review: stage.review, confirm: stage.confirm };
}

type RequireTracker = (typeId: string) => { pluginId: string; config: Tracker };
function bindTrackerStage({ tasks, requireTracker }: { tasks: TaskService; requireTracker: RequireTracker }) {
  const pending = new Map<string, { token: string; typeId: string; config: Tracker; expiresAt: number; rows: TrackerTask[]; ignored: number }>();
  const current = ({ token, scope }: { token: string; scope: string }) => {
    const staged = pending.get(scope);
    if (!staged || staged.token !== token || staged.expiresAt <= Date.now()) throw new Error('Preview your tracker before importing.');
    const { config } = requireTracker(staged.typeId);
    if (JSON.stringify(config) !== JSON.stringify(staged.config)) throw new Error('The tracker configuration changed. Preview it again.');
    const rows = classifyTrackerRows({ rows: staged.rows, existing: tasks.list({ typeId: staged.typeId }), config });
    return { staged, rows };
  };
  return {
    clear: () => pending.clear(),
    replace: (scope: string) => pending.delete(scope),
    save: (scope: string, staged: Omit<NonNullable<ReturnType<typeof pending.get>>, 'expiresAt'>) => {
      for (const [key, entry] of pending) if (entry.expiresAt <= Date.now()) pending.delete(key);
      pending.set(scope, { ...staged, expiresAt: Date.now() + 10 * 60_000 });
    },
    review: (input: Parameters<typeof current>[0]) => {
      const { staged, rows } = current(input);
      return {
        revision: createHash('sha256').update(JSON.stringify(rows)).digest('hex'),
        rows: rows.filter(({ duplicate }) => !duplicate).map(({ input, line, trackerStatus }) => ({ line, ...input, trackerStatus })),
        ignored: staged.ignored,
      };
    },
    confirm: (input: Parameters<typeof current>[0]) => {
      const { rows } = current(input);
      const upcoming = rows.filter(({ duplicate }) => !duplicate);
      const imported = tasks.importTrackerRows({ rows: upcoming });
      pending.delete(input.scope);
      return { imported, duplicates: rows.length - imported };
    },
  };
}
function trackerArgs(source: TrackerSource) {
  const content = 'csv' in source ? source.csv : source.markdown;
  if (!content.trim() || Buffer.byteLength(content, 'utf8') > maxTrackerBytes) {
    throw new Error('Choose a Markdown or CSV tracker up to 1 MiB.');
  }
  if (!('csv' in source)) return { markdown: source.markdown };
  let csvRows: string[][];
  try {
    csvRows = parse(source.csv, { bom: true, skip_empty_lines: true, relax_column_count: true }) as string[][];
  } catch {
    throw new Error('Choose a valid CSV tracker.');
  }
  if (csvRows.length > maxTrackerRows + 1) throw new Error('Choose a CSV tracker with up to 500 rows.');
  return { csvRows };
}

function bindPreview({ tasks, call, controller, requireTracker, stage }: {
  tasks: TaskService; call: LocalPluginMcp; controller: AbortController; requireTracker: RequireTracker; stage: ReturnType<typeof bindTrackerStage>;
}) {
  const requests = new Map<string, string>();
  return async ({ typeId, source, scope, signal }: { typeId: string; source: TrackerSource; scope: string; signal?: AbortSignal }): Promise<TrackerPreview> => {
    stage.replace(scope);
    const request = randomUUID();
    requests.set(scope, request);
    const active = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
    try {
      const args = trackerArgs(source);
      const { pluginId: id, config } = requireTracker(typeId);
      const value = await call({ id, server: config.server, tool: config.tool, args, signal: active, maxResultChars: 3_000_000 });
      active.throwIfAborted();
      if (requests.get(scope) !== request) throw new Error('The tracker preview was replaced.');
      if (JSON.stringify(requireTracker(typeId).config) !== JSON.stringify(config)) throw new Error('The tracker configuration changed. Preview it again.');
      const { rows, ignored } = readTrackerRows(value, typeId);
      const token = randomUUID();
      const classified = classifyTrackerRows({ rows, existing: tasks.list({ typeId }), config });
      const preview = { token, ignored, rows: classified.map(({ input, trackerStatus, line, duplicate }) => ({
        line, trackerStatus, duplicate, title: input.title, status: input.status ?? 'new' as const,
      })) };
      stage.save(scope, { token, typeId, config, rows: classified.filter(({ duplicate }) => !duplicate), ignored });
      return preview;
    } finally {
      if (requests.get(scope) === request) requests.delete(scope);
    }
  };
}
