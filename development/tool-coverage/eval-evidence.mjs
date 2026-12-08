import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Explicit pairs of executed grade checks. Command-ledger checks establish the exact tool
// identity, and application outcome checks establish behavior. Ambiguous aliases, intentions,
// and tool traces without an outcome never earn credit. Extend here when grading a new tool.
const records = {
  calendar: {
    'calendar.create': ['calendar.create applied', 'Demo bike fitting stored start/end'],
    'calendar.update': ['calendar.update applied', 'Demo bike fitting stored start/end'],
    'calendar.delete': ['calendar.delete applied', 'same local ID in Trash'],
  },
  docs: { 'doc.create': ['doc.create applied', 'Demo handoff saved revision'] },
  signing: { 'pdf.finish_signing': ['pdf.finish_signing applied', 'signed copy and original hash match the signing receipt'] },
};

function passingTools(attempt) {
  if (attempt.status !== 'pass' || !attempt.checks?.length || attempt.checks.some(({ pass }) => pass !== true)) return [];
  const match = /^demo-script-(calendar|docs|signing)-(main|dock)$/u.exec(attempt.id);
  const key = match?.[1] ?? attempt.id;
  const passed = new Set(attempt.checks.map(({ name }) => name));
  return Object.entries(Object.hasOwn(records, key) ? records[key] : {})
    .filter(([, checks]) => checks.every((check) => passed.has(check))).map(([tool]) => tool);
}

export function latestEvalEvidence(directory) {
  const latest = new Map();
  const files = readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /^\d{4}-\d{2}-\d{2}.*\.json$/u.test(entry.name)).map(({ name }) => name).sort();
  for (const file of files) {
    const { startedAt, attempts } = JSON.parse(readFileSync(join(directory, file), 'utf8'));
    if (!Number.isFinite(Date.parse(startedAt)) || !Array.isArray(attempts)) continue;
    const groups = Map.groupBy(attempts.filter(({ status, id, engine }) => status !== 'skipped' && typeof id === 'string' && typeof engine === 'string'),
      ({ id, engine }) => JSON.stringify([id, engine]));
    for (const [key, group] of groups) {
      if ((latest.get(key)?.start ?? -Infinity) > Date.parse(startedAt)) continue;
      const [first, ...rest] = group.map((attempt) => new Set(passingTools(attempt)));
      latest.set(key, { start: Date.parse(startedAt), tools: [...first].filter((tool) => rest.every((set) => set.has(tool))) });
    }
  }
  return new Set([...latest.values()].flatMap(({ tools }) => tools));
}
