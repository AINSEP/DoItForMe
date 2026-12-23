import { transaction } from '@difm/storage/transaction';
import { errorMessage } from '../lib/redact.mjs';
// Private commands on the runner's child-process channel. The browser and the agent have no access.
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const databases = ['app', 'chats'];
const fileRoots = ['library'];
const caseFiles = [
  'eval-events.jsonl', 'eval-desktop-receiver.jsonl', 'cloud-script.jsonl', 'eval-case.json',
  'fake-feed.json', 'fake-computer.json',
];
const quote = (value) => '"' + value.replaceAll('"', '""') + '"';
const rowsOf = (table) => `SELECT * FROM ${table}`;

function groupedRows(columns, table) {
  return `SELECT ${columns}, count(*) FROM ${table} GROUP BY ${columns}`;
}

function tables(db, schema) {
  // FTS indexes and their shadow tables are maintained by the application's triggers.
  const names = db.prepare(`PRAGMA ${schema}.table_list`).all()
    .filter(({ type }) => type === 'table').map(({ name }) => name);
  const ordinary = names.filter((name) => !name.startsWith('sqlite_')).sort();
  // Restore counters after inserting the saved rows of AUTOINCREMENT tables.
  return names.includes('sqlite_sequence') ? [...ordinary, 'sqlite_sequence'] : ordinary;
}

function snapshot(db, schema, names) {
  return names.map((name, index) => {
    const live = schema + '.' + quote(name);
    const saved = 'temp.' + quote(schema + index);
    // Generated columns are derived again on restore.
    const columns = db.prepare(`PRAGMA ${schema}.table_xinfo(${quote(name)})`).all()
      .filter(({ hidden }) => hidden === 0).map(({ name: column }) => quote(column)).join(', ');
    db.exec(`CREATE TABLE ${saved} AS SELECT ${columns} FROM ${live}`);
    const liveRows = groupedRows(columns, live);
    const savedRows = groupedRows(columns, saved);
    const differs = db.prepare(`SELECT EXISTS(${liveRows} EXCEPT ${savedRows})
      OR EXISTS(${savedRows} EXCEPT ${liveRows}) AS different`);
    return { name, differs: () => differs.get().different === 1, restore: () => {
      db.exec(`DELETE FROM ${live}; INSERT INTO ${live} (${columns}) ${rowsOf(saved)}`);
    } };
  });
}

function openBaseline(dataDir) {
  const db = new DatabaseSync(':memory:', { enableForeignKeyConstraints: false });
  db.exec('PRAGMA busy_timeout=5000');
  const groups = databases.map((schema) => {
    db.prepare(`ATTACH DATABASE ? AS ${schema}`).run(path.join(dataDir, schema + '.db'));
    const names = tables(db, schema);
    return { schema, names, saved: snapshot(db, schema, names) };
  });
  const additions = ({ schema, names }) => tables(db, schema).filter((name) => !names.includes(name));
  const differences = () => groups.flatMap((group) => [
    ...additions(group).map((name) => `${group.schema}.${name} (new table)`),
    ...group.saved.filter((table) => table.differs()).map(({ name }) => `${group.schema}.${name}`),
  ]);
  return { differences, restore() {
    transaction(db, () => {
      for (const { saved } of groups) for (const table of saved) if (table.differs()) table.restore();
    });
  } };
}

function fileEntries(root, name) {
  const directory = path.join(root, name);
  if (!existsSync(directory)) return [];
  if (!lstatSync(directory).isDirectory()) throw new Error('Unexpected profile directory during reset: ' + name);
  const entries = readdirSync(directory, { withFileTypes: true });
  return entries.flatMap((entry) => {
    const relative = path.join(name, entry.name);
    if (entry.isDirectory()) return fileEntries(root, relative);
    if (!entry.isFile()) throw new Error('Unexpected profile file during reset: ' + relative);
    return [[relative, readFileSync(path.join(root, relative))]];
  });
}

function restoreFiles(dataDir, saved, current) {
  for (const name of current.keys()) {
    if (!saved.has(name)) rmSync(path.join(dataDir, name), { force: true });
  }
  for (const [name, bytes] of saved) {
    if (current.get(name)?.equals(bytes)) continue;
    const file = path.join(dataDir, name);
    rmSync(file, { force: true });
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, bytes, { mode: 0o600 });
  }
}

function fileBaseline(dataDir) {
  const read = () => new Map(fileRoots.flatMap((name) => fileEntries(dataDir, name)));
  const saved = read();
  return {
    restore() {
      restoreFiles(dataDir, saved, read());
      for (const name of caseFiles) rmSync(path.join(dataDir, name), { force: true });
    },
    differences() {
      const current = read();
      const changed = [...new Set([...saved.keys(), ...current.keys()])]
        .filter((name) => {
          const prior = saved.get(name);
          return !prior || !current.get(name)?.equals(prior);
        });
      return [...changed, ...caseFiles.filter((name) => existsSync(path.join(dataDir, name)))];
    },
  };
}

export function bindBatchReset({ dataDir, live }) {
  const profile = path.relative(path.dirname(path.dirname(path.dirname(dataDir))), dataDir);
  if (!process.send || !/^cases[\/]batch-\d+-session-\d+(?:-calendar-disabled)?[\/]data$/u.test(profile)) {
    throw new Error('Batch reset requires a runner-created profile and a private child-process channel.');
  }
  let db, files;
  const commands = {
    baseline() { db = openBaseline(dataDir); files = fileBaseline(dataDir); },
    async quiesce() { await live().quiesce(); },
    async restore() {
      await live().quiesce();
      db.restore();
      files.restore();
    },
    resume() { live().resume(); },
    check() { return [...db.differences(), ...files.differences(), ...live().leftovers()]; },
  };
  process.on('message', async (command) => {
    if (!Object.hasOwn(commands, command)) return;
    try {
      process.send({ command, result: await commands[command]() });
    } catch (error) {
      process.send({ command, error: errorMessage(error) });
    }
  });
}
