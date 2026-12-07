import { DatabaseSync } from 'node:sqlite';
import type { PhoneRunDetail, PhoneRunPersistencePort, PhoneRunSummary } from '@difm/contracts';
import { createPhoneRunStore } from '../adapters/phone-run-store.js';

type Entry = { row: PhoneRunDetail; cursor: number; thread: string };
const summary = ({ id, channel, title, at, status, waiting }: PhoneRunDetail): PhoneRunSummary => ({ id, channel, title, at, status, waiting });

export function createMemoryPhoneRunStore(): PhoneRunPersistencePort {
  const rows = new Map<string, Entry>();
  let cursor = 0;
  function get(id: string) {
    const entry = rows.get(id);
    if (!entry) throw new Error('No phone run has that ID.');
    return entry.row;
  }
  return {
    create: ({ id, channel, title, at, prompt, thread }) => {
      if (rows.has(id)) throw new Error('The run already exists.');
      rows.set(id, { cursor: ++cursor, thread, row: {
        id, channel, title, at, prompt, status: 'running', waiting: 0, result: '', reviews: [], files: [], activity: [],
      } });
    },
    detail: (id) => structuredClone(get(id)),
    list: (before = Number.MAX_SAFE_INTEGER) => {
      const selected = [...rows.values()].reverse().filter((entry) => entry.cursor < before).slice(0, 26);
      return { runs: selected.slice(0, 25).map(({ row }) => summary(row)), ...(selected.length === 26 ? { next: selected[24]?.cursor } : {}) };
    },
    finish: (id, status, result) => { Object.assign(get(id), { status, result }); },
    activity: (id, label, detail) => { get(id).activity.push({ label, detail }); },
    file: (runId, id, name) => {
      const { files } = get(runId);
      if (files.some((entry) => entry.id === id)) throw new Error('The file already exists in this run.');
      files.push({ id, name });
    },
    previous: (thread) => [...rows.values()]
      .filter(({ thread: key, row }) => key === thread && row.status === 'completed').slice(-8)
      .map(({ row: { prompt, result } }) => ({ prompt, result })),
  };
}

export function createSqlitePhoneRunFixture() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  return { store: createPhoneRunStore({ db, changed: () => {} }), close: () => db.close() };
}
