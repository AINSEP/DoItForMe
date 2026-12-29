import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import type { PhoneReview, PhoneRunDetail, PhoneRunStatus, PhoneRunSummary } from '@difm/contracts';

type Run = PhoneRunSummary & { pairingId: string; thread: string; prompt: string; result: string; hostRunId: string | null; agentId: string | null };
type Review = PhoneReview & { runId: string; pairingId: string };
const columns = `id, channel, title, at, status, pairingId, thread, prompt, result, hostRunId, agentId,
  (SELECT COUNT(*) FROM phone_reviews WHERE runId = phone_runs.id AND state = 'pending') AS waiting`;

const schema = `CREATE TABLE IF NOT EXISTS phone_runs (
    id TEXT PRIMARY KEY, channel TEXT NOT NULL, title TEXT NOT NULL, at INTEGER NOT NULL, status TEXT NOT NULL,
    pairingId TEXT NOT NULL, thread TEXT NOT NULL, prompt TEXT NOT NULL, result TEXT NOT NULL DEFAULT '', hostRunId TEXT, agentId TEXT
  ) STRICT;
  CREATE INDEX IF NOT EXISTS phone_runs_history ON phone_runs(thread);
  CREATE TABLE IF NOT EXISTS phone_reviews (
    id TEXT PRIMARY KEY, runId TEXT NOT NULL REFERENCES phone_runs(id), pairingId TEXT NOT NULL,
    server TEXT NOT NULL, tool TEXT NOT NULL, args TEXT NOT NULL, expiresAt INTEGER NOT NULL, state TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS phone_reviews_run ON phone_reviews(runId);
  CREATE TABLE IF NOT EXISTS phone_run_events (
    runId TEXT NOT NULL REFERENCES phone_runs(id), label TEXT NOT NULL, detail TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS phone_run_events_run ON phone_run_events(runId);
  CREATE TABLE IF NOT EXISTS phone_run_files (
    runId TEXT NOT NULL REFERENCES phone_runs(id), id TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(runId, id)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS phone_threads (pairingId TEXT PRIMARY KEY, id TEXT NOT NULL) STRICT;`;

function bindWrites({ db, changed }: { db: DatabaseSync; changed: () => void }) {
  return (sql: string) => {
    const stmt = db.prepare(sql);
    return (...values: SQLInputValue[]) => { stmt.run(...values); changed(); };
  };
}

function bindReviews({ db, write }: { db: DatabaseSync; write: ReturnType<typeof bindWrites> }) {
  const insert = write("INSERT INTO phone_reviews VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')");
  const list = db.prepare('SELECT id, server, tool, args, expiresAt, state FROM phone_reviews WHERE runId = ? ORDER BY rowid');
  return {
    listReviews: (id: string) => list.all(id) as PhoneReview[],
    addReview: (review: Omit<Review, 'state'>) => insert(review.id, review.runId, review.pairingId, review.server, review.tool, review.args, review.expiresAt),
    setReview: write("UPDATE phone_reviews SET state = ? WHERE id = ? AND state = 'pending'"),
    cancelReviews: write("UPDATE phone_reviews SET state = 'cancelled' WHERE state = 'pending'"),
  };
}

// node:sqlite rows have no prototype; the port returns plain records, as its memory double does.
function plain<Row>(rows: unknown[]) {
  return rows.map((row) => ({ ...(row as Row) }));
}

export function createPhoneRunStore({ db, changed }: { db: DatabaseSync; changed: () => void }) {
  db.exec(schema);
  const write = bindWrites({ db, changed });
  const reviews = bindReviews({ db, write });
  const get = db.prepare(`SELECT ${columns} FROM phone_runs WHERE id = ?`);
  const rows = db.prepare(`SELECT ${columns}, rowid AS cursor FROM phone_runs WHERE rowid < ? ORDER BY rowid DESC LIMIT 26`);
  const inserts = db.prepare(`INSERT INTO phone_runs (id, channel, title, at, status, pairingId, thread, prompt)
    VALUES (?, ?, ?, ?, 'running', ?, ?, ?)`);
  const writeThread = db.prepare('INSERT INTO phone_threads VALUES (?, ?) ON CONFLICT(pairingId) DO UPDATE SET id = excluded.id');
  const readThread = db.prepare('SELECT id FROM phone_threads WHERE pairingId = ?');
  const readFiles = db.prepare('SELECT id, name FROM phone_run_files WHERE runId = ? ORDER BY rowid');
  const events = db.prepare('SELECT label, detail FROM phone_run_events WHERE runId = ? ORDER BY rowid');
  const finish = write('UPDATE phone_runs SET status = ?, result = ? WHERE id = ?');
  const currentStatus = db.prepare(`SELECT ${columns} FROM phone_runs WHERE pairingId = ? ORDER BY rowid DESC LIMIT 1`);
  const history = db.prepare("SELECT prompt, result FROM phone_runs WHERE thread = ? AND status = 'completed' ORDER BY rowid DESC LIMIT 8");
  function summary({ id, channel, title, at, status, waiting }: Run): PhoneRunSummary {
    return { id, channel, title, at, status, waiting };
  }
  return {
    create: (run: Pick<Run, 'id' | 'channel' | 'title' | 'at' | 'pairingId' | 'thread' | 'prompt'>) => {
      inserts.run(run.id, run.channel, run.title, run.at, run.pairingId, run.thread, run.prompt);
      changed();
    },
    detail: (id: string): PhoneRunDetail => {
      const run = get.get(id) as Run | undefined;
      if (!run) throw new Error('No phone run has that ID. List recent runs with phone.list and pass a run ID.');
      return { ...summary(run), prompt: run.prompt, result: run.result,
        files: plain<PhoneRunDetail['files'][number]>(readFiles.all(id)), reviews: plain<PhoneReview>(reviews.listReviews(id)),
        activity: plain<PhoneRunDetail['activity'][number]>(events.all(id)) };
    },
    latest: (pairingId: string) => currentStatus.get(pairingId) as Run | undefined,
    list: (before = Number.MAX_SAFE_INTEGER) => {
      const page = rows.all(before) as (Run & { cursor: number })[];
      return { runs: page.slice(0, 25).map(summary), ...(page.length > 25 ? { next: page[24]?.cursor } : {}) };
    },
    thread: (pairingId: string) => (readThread.get(pairingId) as { id: string } | undefined)?.id,
    setThread: (pairingId: string, thread: string) => { writeThread.run(pairingId, thread); },
    previous: (thread: string) => plain<Pick<Run, 'prompt' | 'result'>>(history.all(thread)).reverse(),
    running: () => db.prepare(`SELECT ${columns} FROM phone_runs WHERE status = 'running'`).all() as Run[],
    link: write('UPDATE phone_runs SET hostRunId = ?, agentId = ? WHERE id = ?'),
    finish: (id: string, status: PhoneRunStatus, result: string) => finish(status, result, id),
    activity: write('INSERT INTO phone_run_events VALUES (?, ?, ?)'),
    file: write('INSERT INTO phone_run_files VALUES (?, ?, ?)'),
    files: (id: string) => plain<PhoneRunDetail['files'][number]>(readFiles.all(id)),
    ...reviews,
  };
}

export type PhoneRunStore = ReturnType<typeof createPhoneRunStore>;
