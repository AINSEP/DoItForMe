import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runChecks } from '../lib/checks.mjs';
import { checkMemoryRecallScope } from '../lib/demo/memory-scope.mjs';

export const since = Date.parse('2026-12-08T18:00:00Z');
export const at = (step = 0) => since + 1000 * step;
export const iso = (step = 0) => new Date(at(step)).toISOString();
export const key = (family, index) => `${family}000000-0000-4000-8000-${String(index).padStart(12, '0')}`;

export async function demoScenarios() {
  const dir = path.resolve(import.meta.dirname, '../scenarios');
  const files = (await readdir(dir)).filter((name) => name.startsWith('demo-script-') && name.endsWith('.json'));
  return (await Promise.all(files.map(async (name) => JSON.parse(await readFile(path.join(dir, name), 'utf8')).cases))).flat();
}

// The persisted projections used by these checks, from the app storage/feature migrations.
// Unrelated tables, triggers and indexes are omitted. No database is copied from a profile.
const common = `
 CREATE TABLE command_operations (id TEXT PRIMARY KEY, command TEXT NOT NULL, actor TEXT NOT NULL, scope TEXT NOT NULL,
   turn TEXT NOT NULL, risk TEXT NOT NULL, at INTEGER NOT NULL, state TEXT NOT NULL) STRICT;
 CREATE TABLE trash_items (id TEXT PRIMARY KEY, collection TEXT NOT NULL, record_id TEXT NOT NULL, kind TEXT NOT NULL,
   title TEXT NOT NULL, slug TEXT, deleted_at INTEGER NOT NULL, purge_at INTEGER, snapshot TEXT) STRICT;
 CREATE TABLE route_record_slugs (family TEXT NOT NULL, id TEXT NOT NULL, slug TEXT NOT NULL, base TEXT NOT NULL,
   PRIMARY KEY (family, id)) STRICT;
 CREATE UNIQUE INDEX route_record_slug ON route_record_slugs(family, slug);
 CREATE TABLE tool_attempts (seq INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, at TEXT NOT NULL,
   run_id TEXT NOT NULL, principal TEXT NOT NULL, agent TEXT NOT NULL, tool TEXT NOT NULL, source TEXT NOT NULL,
   risk TEXT NOT NULL, approval TEXT NOT NULL, outcome TEXT NOT NULL, digest TEXT NOT NULL, duration_ms INTEGER) STRICT;`;
const office = `
 CREATE TABLE office_items (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, resource TEXT NOT NULL UNIQUE,
   reference TEXT, quick_note INTEGER NOT NULL, revision INTEGER NOT NULL DEFAULT 1, trashed INTEGER NOT NULL DEFAULT 0,
   updated INTEGER NOT NULL, opened INTEGER NOT NULL DEFAULT 0) STRICT;
 CREATE TABLE embedded_editors (key TEXT PRIMARY KEY, content TEXT NOT NULL, revision INTEGER NOT NULL,
   pending INTEGER NOT NULL, source_revision INTEGER) STRICT;`;
const library = `
 CREATE TABLE library_items (id TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK (kind IN ('image','video','document','other')),
   mime TEXT NOT NULL, size INTEGER NOT NULL CHECK(size>=0), sha256 TEXT NOT NULL CHECK(length(sha256)=64),
   name TEXT NOT NULL, name_key TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(tags)),
   source TEXT NOT NULL, created TEXT NOT NULL, shared INTEGER NOT NULL DEFAULT 0 CHECK (shared IN (0,1))) STRICT;`;
const tasks = `
 CREATE TABLE task_types (id TEXT PRIMARY KEY, plugin_id TEXT NOT NULL, definition TEXT NOT NULL CHECK(json_valid(definition))) STRICT;
 INSERT INTO task_types VALUES ('to-do','fixture','{}');
 CREATE TABLE tasks (id TEXT PRIMARY KEY, type_id TEXT NOT NULL REFERENCES task_types(id), title TEXT NOT NULL,
   status TEXT NOT NULL, fields TEXT NOT NULL CHECK(json_valid(fields)), source_url TEXT, reason TEXT, evidence TEXT,
   created_at TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;`;
const schemas = {
  calendar: `CREATE TABLE agent_plugin_calendar_events (workspace_id TEXT NOT NULL, id TEXT NOT NULL, title TEXT NOT NULL,
    start TEXT NOT NULL, end TEXT NOT NULL, all_day INTEGER NOT NULL, time_zone TEXT, location TEXT, notes TEXT, recurrence TEXT,
    exceptions TEXT, etag INTEGER NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
    PRIMARY KEY (workspace_id, id)) STRICT;`,
  docs: office + library,
  sheet: office,
  slides: library + `CREATE TABLE office_slide_decks (id TEXT PRIMARY KEY, revision INTEGER NOT NULL,
     draft TEXT NOT NULL, history TEXT NOT NULL, slug TEXT) STRICT;`,
  todo: tasks,
  files: library + `
    CREATE TABLE file_folders (id TEXT PRIMARY KEY, name TEXT NOT NULL, parent_id TEXT, color TEXT, created INTEGER NOT NULL, updated INTEGER NOT NULL) STRICT;
    CREATE TABLE file_folder_labels (folder_id TEXT NOT NULL, label TEXT NOT NULL, PRIMARY KEY(folder_id, label)) STRICT;
    CREATE TABLE file_placements (item_key TEXT NOT NULL, folder_id TEXT NOT NULL, placed INTEGER NOT NULL, PRIMARY KEY (item_key, folder_id)) STRICT;`,
  stickies: tasks + `
    CREATE TABLE notes (id TEXT PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, tags TEXT NOT NULL CHECK(json_valid(tags)),
      revision INTEGER NOT NULL, updated_at INTEGER NOT NULL, sticky TEXT CHECK(sticky IS NULL OR json_valid(sticky))) STRICT;
    CREATE TABLE notes_links (note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE, kind TEXT NOT NULL CHECK(kind IN ('note','task','pdf','document')),
      target_id TEXT NOT NULL, PRIMARY KEY (note_id,kind,target_id)) STRICT;`,
  memory: office + `
    CREATE TABLE memory_entries (entry_rowid INTEGER PRIMARY KEY, id TEXT NOT NULL UNIQUE, text TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('fact','preference','instruction')), state TEXT NOT NULL CHECK (state IN ('accepted','candidate')),
      pinned INTEGER NOT NULL CHECK (pinned IN (0,1) AND (state='accepted' OR pinned=0)), source TEXT NOT NULL CHECK (source IN ('user','assistant')),
      source_run_id TEXT, created_at INTEGER NOT NULL, used_at INTEGER, conversation_id TEXT NOT NULL DEFAULT '',
      CHECK ((source='assistant')=(source_run_id IS NOT NULL)), CHECK (state='accepted' OR source='assistant'), UNIQUE(kind,text,conversation_id)) STRICT;`,
};

const chatsDdl = `
 CREATE TABLE ai_chats (id TEXT PRIMARY KEY);
 CREATE TABLE ai_chat_messages (id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL REFERENCES ai_chats(id) ON DELETE CASCADE,
   role TEXT NOT NULL CHECK (role IN ('user','assistant')), content TEXT NOT NULL, agent_id TEXT, agent_name TEXT,
   events_json TEXT, attachments_json TEXT, run_id TEXT, run_status TEXT, position INTEGER NOT NULL,
   created_at INTEGER NOT NULL, started_at INTEGER, ended_at INTEGER, UNIQUE (conversation_id,position));
 CREATE TABLE jini_event_log_entries (run_id TEXT NOT NULL, cursor INTEGER NOT NULL, event TEXT NOT NULL,
   data TEXT NOT NULL, recorded_at INTEGER NOT NULL, dedupe_key TEXT, PRIMARY KEY (run_id,cursor));`;

const caseUrl = (hash) => 'http://localhost:14292/' + hash;
export async function fixture(t, scenario, schema, substitutions = {}) {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'difm-outcome-check-'));
  const db = new DatabaseSync(path.join(dataDir, 'app.db'));
  const chats = new DatabaseSync(path.join(dataDir, 'chats.db'));
  t.after(async () => { db.close(); chats.close(); await rm(dataDir, { recursive: true, force: true }); });
  db.exec(common + (schemas[schema] ?? ''));
  chats.exec(chatsDdl);
  await mkdir(path.join(dataDir, 'library'));
  const snapshots = new Map();
  const write = (sql, ...args) => db.prepare(sql).run(...args);
  const op = (command, step, { actor = 'agent', scope = key(91, 1), run = key(92, step + 1), risk = 'local-reversible', state = 'applied', offset = 1 } = {}) =>
    write('INSERT INTO command_operations VALUES (?,?,?,?,?,?,?,?)', randomUUID(), command, actor, scope, run, risk, at(step) + offset, state);
  const artifact = async (id, name, mime, bytes) => {
    const hash = createHash('sha256').update(bytes).digest('hex');
    write("INSERT INTO library_items (id,kind,mime,size,sha256,name,name_key,source,created) VALUES (?,'document',?,?,?,?,?,'fixture',?)",
      id, mime, Buffer.byteLength(bytes), hash, name, name.toLowerCase(), iso());
    await writeFile(path.join(dataDir, 'library', hash), bytes);
  };
  const editor = (id, title, content, pending = 0) => {
    write('INSERT INTO office_items (id,kind,title,resource,quick_note,updated) VALUES (?,?,?,?,0,?)', id, content.kind, title, id, since);
    write('INSERT INTO embedded_editors VALUES (?,?,1,?,NULL)', id, JSON.stringify(content), pending);
  };
  const slug = (kind, id, name) => write('INSERT INTO route_record_slugs VALUES (?,?,?,?)', kind, id, name, name);
  const ready = (checks) => checks.map((check) => {
    if (check.type !== 'sql') return check;
    return { ...check, query: check.query.replace(/\{\{fixture\.([^}]+)\}\}/gu, (_, name) => {
      assert.ok(substitutions[name], 'Missing test fixture variable ' + name);
      return substitutions[name];
    }) };
  });
  const run = async (checks, { step = 0, hash = '#/chat', routes = [], replies = [], approvals = [], display = [], stepOptions = {}, choiceShown = false } = {}) => {
    const { fixtureStep } = stepOptions;
    const page = {
      url: () => caseUrl(hash),
      locator: (selector) => ({
        filter: ({ hasText }) => ({
          count: async () => display.filter((entry) => entry.selector === selector && entry.text.includes(hasText)).length,
          first: () => ({ waitFor: async () => assert.ok(display.some((entry) => entry.selector === selector && entry.text.includes(hasText)), 'Expected visible renderer text') }),
        }),
      }),
    };
    const result = await runChecks({ c: { checks: ready(checks) }, page, url: page.url(), dataDir, since, turnSince: at(step),
      replies, approvals, routes, snapshots, choiceShown, log: () => {} });
    if (fixtureStep?.verifyMemoryRecallScope) result.push(checkMemoryRecallScope({ dataDir, since, turnSince: at(step) }));
    return result;
  };
  const assertAll = (result) => assert.deepEqual(result.filter(({ pass }) => !pass), []);
  const baseline = async () => assertAll(await run(scenario.baseline));
  const runTurn = (step, opts) => run(scenario.turns[step].checks, { ...opts, step, stepOptions: { fixtureStep: scenario.turns[step] } });
  const reject = async (step, opts, name) => {
    const result = await runTurn(step, opts);
    assert.ok(result.some((check) => !check.pass && check.name === name), JSON.stringify(result, null, 2));
  };
  const agentRoute = (hash, step, offset = 1) => ({ hash, actor: 'assistant', at: at(step) + offset });
  const saveEvents = (events) => writeFile(path.join(dataDir, 'eval-events.jsonl'), events.map((entry) => JSON.stringify(entry)).join('\n'));
  return { db, chats, dataDir, write, op, artifact, editor, slug, baseline, run, runTurn, reject, assertAll, agentRoute, saveEvents };
}

export function receipt(at, command, value, runId = key(92, 1), { state = 'applied', id = randomUUID() } = {}) {
  const name = 'difm_command_dispatch';
  return [
    { at, runId, event: 'agent', data: { type: 'tool_use', name, toolOrigin: 'bridge', id, input: { toolId: command, input: {} } } },
    { at: at + 1, runId, event: 'agent', data: { type: 'tool_result', toolUseId: id, content: { ok: state === 'applied', output: value } } },
  ];
}
