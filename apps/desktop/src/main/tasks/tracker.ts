import { randomUUID } from 'node:crypto';
import { jobApplicationTypeId, maxTrackerBytes, type TrackerPreview, type TrackerTask } from '../../contracts/tracker.ts';
import type { Task } from '../../contracts/tasks.ts';
import { parseTracker } from './tracker-parser.ts';

type Identity = { title: string; fields?: Task['fields'] };
type ImportPorts = {
  tasks: () => Task[];
  assertEnabled: () => void;
  importRows: (input: { rows: readonly TrackerTask[] }) => number;
};

function identity({ title, fields = {} }: Identity) {
  const normalized = (value: string | undefined) => (value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');
  const company = normalized(fields['company']);
  const role = normalized(fields['role']);
  const req = normalized(fields['req-id']);
  return { key: company && role ? JSON.stringify([company, role]) : normalized(title), company, req };
}

export function classifyTrackerRows({ rows, existing }: { rows: readonly TrackerTask[]; existing: readonly Task[] }) {
  const known = existing.map((task) => identity(task));
  return rows.map((row) => {
    const next = identity(row.input);
    const duplicate = known.some(({ key, company, req }) => {
      if (next.req && req && next.company === company) return req === next.req;
      return key === next.key;
    });
    if (!duplicate) known.push(next);
    return { ...row, duplicate };
  });
}

export function bindTrackerImport({ tasks, assertEnabled, importRows }: ImportPorts, { newId = randomUUID } = {}) {
  let pending: { token: string; rows: TrackerTask[] } | undefined;
  return {
    preview: ({ markdown }: { markdown: string }): TrackerPreview => {
      pending = undefined;
      assertEnabled();
      if (Buffer.byteLength(markdown, 'utf8') > maxTrackerBytes) throw new Error('Choose a markdown tracker up to 1 MiB.');
      const { rows, ignored } = parseTracker({ markdown });
      const token = newId();
      const classified = classifyTrackerRows({ rows, existing: tasks() });
      pending = { token, rows: classified.filter(({ duplicate }) => !duplicate) };
      return { token, ignored, rows: classified.map(({ input, trackerStatus, line, duplicate }) => ({
        line, trackerStatus, duplicate, company: input.fields?.['company'] ?? '', role: input.fields?.['role'] ?? '',
        status: input.status ?? 'new',
      })) };
    },
    confirm: ({ token }: { token: string }) => {
      if (pending?.token !== token) throw new Error('Preview your tracker before importing.');
      assertEnabled();
      const imported = importRows({ rows: pending.rows });
      const duplicates = pending.rows.length - imported;
      pending = undefined;
      return { imported, duplicates };
    },
  };
}

export const trackerFilter = { typeId: jobApplicationTypeId };
