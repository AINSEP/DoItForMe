import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { incidentRecord, type IncidentRecord } from '../../../contracts/diagnostics.ts';

const capacity = 200;
const catalogLogReadNotice = '[difm] The diagnostic history was not loaded.';

export function openErrorLog(userData: string) {
  const file = path.join(userData, 'diagnostics-errors.json');
  let rows: IncidentRecord[] = [];
  try {
    const existing = z.array(incidentRecord).max(capacity).safeParse(JSON.parse(readFileSync(file, 'utf8')));
    if (existing.success) rows = existing.data;
  } catch (error) {
    // A missing or unreadable log must not keep the workspace from opening.
    if ((error as NodeJS.ErrnoException | null)?.code !== 'ENOENT') console.warn(catalogLogReadNotice);
  }
  return {
    list: (limit: number) => rows.slice(0, limit),
    get: (id: string) => rows.find((row) => row.id === id),
    add: (row: IncidentRecord) => {
      rows = [row, ...rows.filter(({ id }) => id !== row.id)].slice(0, capacity);
      // Keep a complete, owner-only snapshot even when the process exits immediately after a fatal incident.
      const temporary = file + '.next';
      writeFileSync(temporary, JSON.stringify(rows), { mode: 0o600 });
      renameSync(temporary, file);
    },
  };
}
