import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { readBoundedJson } from './http.ts';

const postings = z.object({ jobs: z.array(z.object({
  id: z.number().int().positive(),
  title: z.string().min(1).max(300),
  absolute_url: z.url({ protocol: /^https$/ }).max(600),
  updated_at: z.string().max(50),
  location: z.object({ name: z.string().max(180) }).optional(),
})) });

export function bindJobBoard({ db, fetch }: { db: DatabaseSync; fetch: typeof globalThis.fetch }) {
  db.exec(`CREATE TABLE IF NOT EXISTS scheduler_job_board_seen (
    schedule_id TEXT NOT NULL REFERENCES scheduler_schedules(id), board TEXT NOT NULL, posting_id INTEGER NOT NULL,
    PRIMARY KEY (schedule_id, board, posting_id)
  ) STRICT`);
  const seen = db.prepare('SELECT 1 FROM scheduler_job_board_seen WHERE schedule_id = ? AND board = ? AND posting_id = ?');
  const insert = db.prepare('INSERT OR IGNORE INTO scheduler_job_board_seen VALUES (?, ?, ?)');
  return async ({ scheduleId, board, signal }: { scheduleId: string; board: string; signal: AbortSignal }) => {
    const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(board)}/jobs`;
    const result = await readBoundedJson({ url, request: { signal }, fetch, maxBytes: 2_000_000 })
      .catch(() => { throw new Error('The public Greenhouse board could not be read. Check its board name.'); });
    signal.throwIfAborted();
    const parsed = postings.safeParse(result);
    if (!parsed.success) throw new Error('The public Greenhouse board returned an unexpected response.');
    const jobs = parsed.data.jobs.filter(({ id }) => !seen.get(scheduleId, board, id))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 10);
    return {
      jobs: jobs.map(({ title, absolute_url, location }) => `${title} (${location?.name ?? 'location unspecified'}) — ${absolute_url}`),
      remember: () => { for (const { id } of jobs) insert.run(scheduleId, board, id); },
    };
  };
}
