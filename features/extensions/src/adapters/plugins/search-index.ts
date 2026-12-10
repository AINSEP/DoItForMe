import type { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pluginId, type CatalogPlugin } from '@difm/contracts';
import type { PluginRegistry } from './registry.ts';
import { readPluginCatalogs } from './catalog-i18n.ts';
import { catalogSkills, directories, exampleQuestions, manifest, searchMetadata } from './search-metadata.ts';
import { retiredAgentPluginId } from './retired.ts';

const validCatalogId = (id: string) => id !== retiredAgentPluginId && pluginId.safeParse(id).success;

export function catalogSources(bundledDir: string) {
  const publishedDir = path.resolve(path.dirname(fileURLToPath(import.meta.resolve('@jini-ai/agent-plugins/lifecycle'))), '../..');
  const sources = new Map<string, { root: string; namespace: 'jini' | 'difm' }>();
  for (const [directory, namespace] of [[publishedDir, 'jini'], [bundledDir, 'difm']] as const) {
    for (const id of directories(directory)) {
      if (!validCatalogId(id)) continue;
      const root = path.join(directory, id);
      if (manifest(root)['name'] === id) sources.set(id, { root, namespace });
    }
  }
  return sources;
}

function catalogRows({ registry, bundledDir }: { registry: PluginRegistry; bundledDir: string }) {
  const sources = catalogSources(bundledDir);
  const installed = new Map(registry.list().map((record) => [record.id, record]));
  const rows = [...new Set([...installed.keys(), ...sources.keys()])].sort()
    .map((id) => catalogRow(id, installed.get(id), sources.get(id)));
  return withoutDuplicateListings(rows);
}

const listingKey = (name: string) => name.normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/gu, ' ').trim();

/**
 * Jini's published catalog and DIFM's bundled plugins can ship the same product under two ids
 * (for example `ainsep-browser` and `ainsep`). List it once: an installed copy wins, otherwise the first id in sort order.
 */
export function withoutDuplicateListings<T extends Pick<CatalogPlugin, 'id' | 'name' | 'status'>>(rows: readonly T[]) {
  const keep = new Map<string, T>();
  for (const row of rows) {
    const key = listingKey(row.name);
    const current = keep.get(key);
    if (!current || (current.status === 'available' && row.status !== 'available')) keep.set(key, row);
  }
  return rows.filter((row) => row.status !== 'available' || keep.get(listingKey(row.name)) === row);
}

function packageStatus(record: ReturnType<PluginRegistry['get']>) {
  return record ? record.enabled ? 'enabled' : 'installed' : 'available';
}

/** The shipped copy's version when it differs from the installed one; nothing for plugins that are not installed. */
export function latestVersion({ record, source, version }: {
  record?: Pick<NonNullable<ReturnType<PluginRegistry['get']>>, 'root'>; source?: { root: string }; version: string;
}) {
  if (!record || !source || source.root === record.root) return {};
  const shipped = searchMetadata(manifest(source.root)).version;
  return shipped && shipped !== version ? { latestVersion: shipped } : {};
}

function catalogRow(id: string, record: ReturnType<PluginRegistry['get']>, source: ReturnType<ReturnType<typeof catalogSources>['get']>): CatalogPlugin {
  const installed = { root: source?.root ?? '', name: '', version: '', description: '', family: 'agent' as const, skills: undefined, ...record };
  const raw = manifest(installed.root);
  const metadata = searchMetadata(raw);
  const name = installed.name || metadata.name || id;
  const description = metadata.description || installed.description;
  const skills = catalogSkills(installed.root, installed.skills);
  const version = installed.version || metadata.version;
  return {
    id, name, description, skills, version, ...latestVersion({ record, source, version }), i18n: record?.i18n ?? readPluginCatalogs(raw),
    status: packageStatus(record), family: installed.family, available: Boolean(source), toolKeywords: metadata.tools,
    keywords: metadata.keywords, questions: exampleQuestions({ ...metadata, name, description, skills }),
  };
}

function bindFts(db: DatabaseSync) {
  db.exec(`CREATE VIRTUAL TABLE IF NOT EXISTS temp.plugin_catalog_search USING fts5(
    id, name, description, skills, keywords, questions, tokenize = 'unicode61 remove_diacritics 2'
  )`);
  return {
    clear: db.prepare('DELETE FROM temp.plugin_catalog_search'),
    insert: db.prepare('INSERT INTO temp.plugin_catalog_search VALUES (?, ?, ?, ?, ?, ?)'),
    match: db.prepare(`SELECT id, bm25(plugin_catalog_search, 8, 10, 4, 5, 5, 2) AS score
      FROM temp.plugin_catalog_search WHERE plugin_catalog_search MATCH ? ORDER BY score, id LIMIT ?`),
  };
}

const queryFiller = new Set(['a', 'an', 'the', 'with', 'can', 'could', 'i', 'my', 'me', 'do', 'does', 'how', 'what', 'which', 'plugin', 'plugins', 'is', 'there', 'for', 'to', 'help']);
function searchTerms(query: string) {
  const words = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? [])].slice(0, 24);
  const meaningful = words.filter((word) => !queryFiller.has(word));
  return meaningful.length ? meaningful : words;
}

export function bindPluginSearch(ports: { db: DatabaseSync; registry: PluginRegistry; bundledDir: string }) {
  const fts = bindFts(ports.db);
  let fingerprint: string | undefined;
  let current = new Map<string, ReturnType<typeof catalogRows>[number]>();
  const rows = () => {
    const next = catalogRows(ports);
    const revision = JSON.stringify(next);
    if (revision === fingerprint) return current;
    fts.clear.run();
    for (const row of next) {
      fts.insert.run(row.id, row.name, row.description, row.skills.map(({ name, description }) => name + ' ' + description).join(' '),
        [...row.keywords, ...Object.entries(row.toolKeywords).flat()].join(' '), row.questions.join(' '));
    }
    fingerprint = revision;
    current = new Map(next.map((row) => [row.id, row]));
    return current;
  };
  return {
    search: ({ query, limit = 15 }: { query: string; limit?: number }) => {
      const current = rows();
      const words = searchTerms(query);
      // An empty query lists what can still be added first (the Downloaded tab), then installed plugins.
      if (!words.length) return query.trim() ? [] : [...current.values()]
        .sort((a, b) => Number(a.status !== 'available') - Number(b.status !== 'available')).slice(0, limit);
      const matches = fts.match.all(words.map((word) => `"${word}"*`).join(' OR '), limit) as { id: string; score: number }[];
      return matches.flatMap(({ id, score }) => {
        const row = current.get(id);
        return row ? [{ ...row, score }] : [];
      });
    },
    describe: ({ id }: { id: string }) => rows().get(id) ?? null,
    installedKeywords: () => [...rows().values()].filter(({ status }) => status !== 'available').map(({ toolKeywords }) => toolKeywords),
  };
}
