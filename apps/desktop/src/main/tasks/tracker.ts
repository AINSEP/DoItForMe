import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { maxTrackerBytes, maxTrackerRows, trackerTask, type TrackerPreview, type TrackerTask } from '../../contracts/tracker.ts';
import type { PluginContributions } from '../../contracts/plugin-contributions.ts';
import type { Task } from '../../contracts/tasks.ts';
import type { LocalPluginMcp } from '../plugins/local-mcp.ts';
import type { PluginPackages } from '../plugins/packages.ts';
import type { TaskService } from './service.ts';

type Tracker = NonNullable<PluginContributions['tracker']>;
type Identity = { title: string; fields?: Task['fields'] };
const parsed = z.object({ rows: z.array(z.unknown()).max(maxTrackerRows), ignored: z.number().int().nonnegative() });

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
  let revision = 0;
  let pending: { token: string; typeId: string; rows: TrackerTask[] } | undefined;
  return {
    available,
    stop: () => controller.abort(),
    preview: async ({ typeId, markdown }: { typeId: string; markdown: string }): Promise<TrackerPreview> => {
      pending = undefined;
      const request = ++revision;
      if (Buffer.byteLength(markdown, 'utf8') > maxTrackerBytes) throw new Error('Choose a markdown tracker up to 1 MiB.');
      const { pluginId: id, config } = requireTracker(typeId);
      const value = await call({ id, server: config.server, tool: config.tool, args: { markdown }, signal: controller.signal, maxResultChars: 3_000_000 });
      if (revision !== request) throw new Error('The tracker preview was replaced.');
      requireTracker(typeId);
      const { rows, ignored } = readTrackerRows(value, typeId);
      const token = randomUUID();
      const classified = classifyTrackerRows({ rows, existing: tasks.list({ typeId }), config });
      pending = { token, typeId, rows: classified.filter(({ duplicate }) => !duplicate) };
      return { token, ignored, rows: classified.map(({ input, trackerStatus, line, duplicate }) => ({
        line, trackerStatus, duplicate, title: input.title, status: input.status ?? 'new',
      })) };
    },
    confirm: ({ token }: { token: string }) => {
      if (pending?.token !== token) throw new Error('Preview your tracker before importing.');
      const { typeId, rows } = pending;
      const { config } = requireTracker(typeId);
      const upcoming = classifyTrackerRows({ rows, existing: tasks.list({ typeId }), config }).filter(({ duplicate }) => !duplicate);
      const imported = tasks.importTrackerRows({ rows: upcoming });
      pending = undefined;
      return { imported, duplicates: rows.length - imported };
    },
  };
}
