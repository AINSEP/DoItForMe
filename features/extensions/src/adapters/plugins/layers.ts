import type { TrashService } from '../ports.ts';
import type { TrashActor } from '../../core/ports.ts';
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { PluginLayers, PluginOverlay } from '@difm/contracts';
import type { PluginRecord } from './registry.ts';

type Id = { id: string };
type File = Id & { file: string };
type Overlay = { file: string; content: string; baseHash: string; base: string };
type FileReader = (input: { record: PluginRecord; file: string }) => Promise<string>;

function hash({ content }: { content: string }) {
  return createHash('sha256').update(content).digest('hex');
}

export function createPluginLayers({ db, trash, changed }: { db: DatabaseSync; trash: TrashService; changed: () => void }) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS plugin_overrides (
      plugin_id TEXT NOT NULL, file TEXT NOT NULL, content TEXT NOT NULL,
      base_hash TEXT NOT NULL, base TEXT NOT NULL, PRIMARY KEY (plugin_id, file)
    ) STRICT;
    CREATE TABLE IF NOT EXISTS plugin_notes (
      plugin_id TEXT PRIMARY KEY, content TEXT NOT NULL
    ) STRICT;
  `);
  const list = db.prepare('SELECT file, content, base_hash AS baseHash, base FROM plugin_overrides WHERE plugin_id = ? ORDER BY file');
  const read = db.prepare('SELECT content FROM plugin_overrides WHERE plugin_id = ? AND file = ?');
  const put = db.prepare(`INSERT INTO plugin_overrides (plugin_id, file, content, base_hash, base) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(plugin_id, file) DO UPDATE SET content = excluded.content, base_hash = excluded.base_hash, base = excluded.base`);
  trash.registerSnapshot('pluginOverride', db, 'plugin_overrides', {
    key: 'json_array(plugin_id, file)', columns: ['plugin_id', 'file', 'content', 'base_hash', 'base'],
    details: ({ plugin_id, file }) => ({ title: String(file), slug: String(plugin_id), kind: 'Plugin override' }),
    conflict: 'A local override already exists for this file. Move it to Trash before restoring this one.', changed,
  });
  trash.registerSnapshot('pluginNotes', db, 'plugin_notes', {
    key: 'plugin_id', columns: ['plugin_id', 'content'],
    details: ({ plugin_id }) => ({ title: String(plugin_id), kind: 'Plugin notes' }),
    conflict: 'This plugin already has notes. Move the current notes to Trash before restoring these.', changed,
  });
  const notes = db.prepare('SELECT content FROM plugin_notes WHERE plugin_id = ?');
  const putNotes = db.prepare(`INSERT INTO plugin_notes (plugin_id, content) VALUES (?, ?)
    ON CONFLICT(plugin_id) DO UPDATE SET content = excluded.content`);
  return {
    list: ({ id }: Id) => list.all(id) as Overlay[],
    read: ({ id, file }: File) => (read.get(id, file) as { content: string } | undefined)?.content,
    save: ({ id, file, content, base }: File & { content: string; base: string }) => {
      put.run(id, file, content, hash({ content: base }), base);
    },
    remove: ({ id, file }: File, actor: TrashActor) => trash.move('pluginOverride', [JSON.stringify([id, file])], actor),
    notes: ({ id }: Id) => (notes.get(id) as { content: string } | undefined)?.content ?? '',
    saveNotes: ({ id, content }: Id & { content: string }, actor: TrashActor) => {
      if (content.trim()) putNotes.run(id, content);
      else if (notes.get(id)) trash.move('pluginNotes', [id], actor);
    },
  };
}

async function inspectOverlay({ override, record, read }: { override: Overlay; record: PluginRecord; read: FileReader }): Promise<PluginOverlay> {
  const { file, baseHash, base, content } = override;
  if (!editablePluginFile({ record, file })) return { file, base, content, upstream: null, conflict: true };
  const upstream = await read({ record, file });
  return { file, base, content, upstream, conflict: upstream !== content && hash({ content: upstream }) !== baseHash };
}

export function editablePluginFile({ record, file }: { record: PluginRecord; file: string }) {
  if (record.skills.some((skill) => skill.file === file)) return true;
  return record.files.includes(file) && /^(?:prompts|skills)\/.+\.(?:md|txt)$/i.test(file);
}

export function bindPluginLayers({ layers, get, read, data }: {
  layers: ReturnType<typeof createPluginLayers>; get: (input: Id) => PluginRecord; read: FileReader;
  data: (input: Id) => PluginLayers['data'];
}) {
  return {
    layers: async ({ id }: Id): Promise<PluginLayers> => {
      const record = get({ id });
      const overrides = await Promise.all(layers.list({ id }).map((override) => inspectOverlay({ override, record, read })));
      return { overrides, notes: layers.notes({ id }), data: data({ id }) };
    },
    effectiveFile: async ({ id, file }: File) => {
      const record = get({ id });
      // User improvements are keyed by plugin ID and path across immutable package revisions.
      const override = layers.read({ id, file });
      if (override !== undefined) return override;
      const upstream = await read({ record, file });
      if (get({ id }).root !== record.root) throw new Error('The package changed. Read the file again.');
      return layers.read({ id, file }) ?? upstream;
    },
    saveImprovement: async ({ id, file, content, expectedUpstream, agent = false }: File & {
      content: string; expectedUpstream?: string; agent?: boolean;
    }) => {
      const record = get({ id });
      if (!editablePluginFile({ record, file })) throw new Error('Choose an installed skill or prompt.');
      const base = await read({ record, file });
      const current = get({ id });
      if (current.root !== record.root) throw new Error('The package changed. Refresh the file.');
      if (agent && !current.enabled) throw new Error('The plugin is disabled.');
      if (expectedUpstream !== undefined && expectedUpstream !== base) throw new Error('The upstream file changed. Refresh the file.');
      layers.save({ id, file, content, base });
    },
    removeImprovement: ({ id, file }: File, actor: TrashActor) => { get({ id }); layers.remove({ id, file }, actor); },
    improvementRevision: (input: File) => {
      const { digest, version } = get(input);
      const content = layers.read(input);
      if (content === undefined) throw new Error('This local improvement is unavailable.');
      return JSON.stringify([digest, version, hash({ content })]);
    },
    notes: (input: Id) => { get(input); return layers.notes(input); },
    saveNotes: (input: Id & { content: string }, actor: TrashActor) => { get(input); return layers.saveNotes(input, actor); },
  };
}
