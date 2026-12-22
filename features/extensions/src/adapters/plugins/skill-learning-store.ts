import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { ManagedSkill, SkillLearningStatus, SkillProposalSummary, SkillReview, SkillUsage, SkillVersion } from '@difm/contracts';
import { sqliteTransaction } from '../sqlite.ts';
import { bindSkillFiles } from './learned-skill-files.ts';

type Proposal = SkillReview & { runId: string; baseVersionId: string | null; plugin: string };
type Head = { key: string; name: string; plugin: string; versionId: string; version: number; archived: number };
type StoredVersion = SkillVersion & { name: string };

const schema = `
  CREATE TABLE IF NOT EXISTS skill_learning_runs (run_id TEXT PRIMARY KEY, status TEXT NOT NULL) STRICT;
  CREATE TABLE IF NOT EXISTS skill_reviews (
    id TEXT PRIMARY KEY, run_id TEXT NOT NULL UNIQUE REFERENCES skill_learning_runs(run_id),
    skill_key TEXT NOT NULL, name TEXT NOT NULL, plugin TEXT NOT NULL, before_text TEXT, after_text TEXT NOT NULL,
    base_version_id TEXT, status TEXT NOT NULL DEFAULT 'pending'
  ) STRICT;
  CREATE TABLE IF NOT EXISTS skill_heads (
    skill_key TEXT PRIMARY KEY, name TEXT NOT NULL, plugin TEXT NOT NULL,
    version_id TEXT NOT NULL, version INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0
  ) STRICT;
  CREATE TABLE IF NOT EXISTS skill_versions (
    id TEXT PRIMARY KEY, skill_key TEXT NOT NULL, name TEXT NOT NULL, version INTEGER NOT NULL,
    created_at INTEGER NOT NULL, restored_from INTEGER, UNIQUE (skill_key, version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS skill_uses (
    skill_key TEXT NOT NULL, run_id TEXT NOT NULL, used_at INTEGER NOT NULL, PRIMARY KEY (skill_key, run_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS skill_uses_run ON skill_uses(run_id);
`;
const headColumns = 'skill_key AS key, name, plugin, version_id AS versionId, version, archived';
const versionColumns = 'id, name, version, created_at AS createdAt, restored_from AS restoredFrom';

function bindUsage({ db, changed }: { db: DatabaseSync; changed: () => void }) {
  const add = db.prepare('INSERT OR IGNORE INTO skill_uses (skill_key, run_id, used_at) VALUES (?, ?, ?)');
  const stats = db.prepare('SELECT COUNT(*) AS useCount, MAX(used_at) AS lastUsedAt FROM skill_uses WHERE skill_key = ?');
  const read = db.prepare('SELECT skill_key AS key FROM skill_uses WHERE run_id = ? ORDER BY used_at DESC LIMIT 12');
  return {
    used: ({ key, runId }: { key: string; runId: string }) => {
      if (add.run(key, runId, Date.now()).changes) changed();
    },
    stats: (key: string) => stats.get(key) as SkillUsage,
    usedIn: (runId: string) => (read.all(runId) as { key: string }[]).map(({ key }) => key),
  };
}

function bindReviews(db: DatabaseSync) {
  const status = db.prepare(`SELECT CASE WHEN review.status IN ('accepted', 'rejected') THEN review.status ELSE run.status END AS status
    FROM skill_learning_runs run LEFT JOIN skill_reviews review ON review.run_id = run.run_id WHERE run.run_id = ?`);
  const begin = db.prepare(`INSERT INTO skill_learning_runs (run_id, status) VALUES (?, 'reviewing')
    ON CONFLICT(run_id) DO UPDATE SET status = 'reviewing' WHERE status = 'failed'`);
  const finish = db.prepare(`UPDATE skill_learning_runs SET status = ? WHERE run_id = ? AND status = 'reviewing'`);
  const insert = db.prepare(`INSERT INTO skill_reviews
    (id, run_id, skill_key, name, plugin, before_text, after_text, base_version_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  const list = db.prepare(`SELECT id, skill_key AS key, name, (before_text IS NULL) AS isNew
    FROM skill_reviews WHERE status = 'pending' ORDER BY rowid DESC`);
  const read = db.prepare(`SELECT id, run_id AS runId, skill_key AS key, name, plugin, before_text AS before,
    after_text AS after, base_version_id AS baseVersionId FROM skill_reviews WHERE id = ? AND status = 'pending'`);
  const settle = db.prepare(`UPDATE skill_reviews SET status = ? WHERE id = ? AND status = 'pending'`);
  return {
    status: (runId: string) => (status.get(runId) as { status: SkillLearningStatus } | undefined)?.status ?? null,
    begin: (runId: string) => Number(begin.run(runId).changes) === 1,
    finish: (runId: string, state: 'failed' | 'no-proposal') => { finish.run(state, runId); },
    propose: ({ runId, key, name, plugin, before, after, baseVersionId }: Omit<Proposal, 'id'>) => sqliteTransaction({ db, work: () => {
      if (!finish.run('proposal', runId).changes) throw new Error('The skill review is no longer active.');
      const id = randomUUID();
      insert.run(id, runId, key, name, plugin, before, after, baseVersionId);
      return id;
    } }),
    list: () => (list.all() as (Omit<SkillProposalSummary, 'isNew'> & { isNew: number })[])
      .map((item) => ({ ...item, isNew: item.isNew === 1 })),
    read: (id: string) => {
      const row = read.get(id) as Proposal | undefined;
      if (!row) throw new Error('This proposal has already been reviewed.');
      return row;
    },
    settle: (id: string, decision: 'accepted' | 'rejected') => {
      if (!settle.run(decision, id).changes) throw new Error('This proposal has already been reviewed.');
    },
  };
}

function bindVersions({ db, files }: { db: DatabaseSync; files: ReturnType<typeof bindSkillFiles> }) {
  const heads = db.prepare(`SELECT ${headColumns} FROM skill_heads ORDER BY name, skill_key`);
  const get = db.prepare(`SELECT ${headColumns} FROM skill_heads WHERE skill_key = ?`);
  const set = db.prepare(`INSERT INTO skill_heads (skill_key, name, plugin, version_id, version) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(skill_key) DO UPDATE SET version_id = excluded.version_id, version = excluded.version`);
  const add = db.prepare(`INSERT INTO skill_versions (id, skill_key, name, version, created_at, restored_from) VALUES (?, ?, ?, ?, ?, ?)`);
  const list = db.prepare(`SELECT ${versionColumns} FROM skill_versions WHERE skill_key = ? ORDER BY version DESC`);
  const version = db.prepare(`SELECT ${versionColumns} FROM skill_versions WHERE skill_key = ? AND id = ?`);
  const archive = db.prepare('UPDATE skill_heads SET archived = ? WHERE skill_key = ? AND version_id = ? AND archived <> ?');
  return {
    heads: () => heads.all() as Head[],
    head: (key: string) => get.get(key) as Head | undefined,
    versions: (key: string) => (list.all(key) as StoredVersion[]).map(({ name: _name, ...item }) => item),
    version: (key: string, id: string) => version.get(key, id) as StoredVersion | undefined,
    archive: (key: string, expectedVersionId: string, value: boolean) => {
      if (!archive.run(Number(value), key, expectedVersionId, Number(value)).changes) throw new Error('The skill changed. Refresh its history.');
    },
    append: ({ key, name, plugin, content, number, restoredFrom = null }: {
      key: string; name: string; plugin: string; content: string; number: number; restoredFrom?: number | null;
    }) => {
      const id = randomUUID();
      // Publish a head only after its immutable Markdown file is durable.
      files.write({ id, name, content });
      add.run(id, key, name, number, Date.now(), restoredFrom);
      set.run(key, name, plugin, id, number);
    },
  };
}

function bindSkillHistory({ db, versions, files, usage, reviews }: {
  db: DatabaseSync; versions: ReturnType<typeof bindVersions>; files: ReturnType<typeof bindSkillFiles>;
  usage: ReturnType<typeof bindUsage>; reviews: ReturnType<typeof bindReviews>;
}) {
  const summary = (head: Head): ManagedSkill => ({ ...head, archived: head.archived === 1, ...usage.stats(head.key) });
  const requireHead = (key: string) => {
    const head = versions.head(key);
    if (!head) throw new Error('This skill has no accepted versions.');
    return head;
  };
  return {
    list: () => versions.heads().map(summary),
    history: (key: string, id?: string) => {
      const head = requireHead(key);
      const selected = versions.version(key, id ?? head.versionId);
      if (!selected) throw new Error('This skill version is unavailable.');
      return { skill: summary(head), versions: versions.versions(key), content: files.read(selected) };
    },
    archive: versions.archive,
    /** Saves a brand-new skill as version 1; the caller has the owner's approval. */
    create: ({ key, name, plugin, content }: { key: string; name: string; plugin: string; content: string }) => sqliteTransaction({ db, work: () => {
      if (versions.head(key)) throw new Error(`A skill named "${name}" already exists. Choose another name or edit it on the Skills page.`);
      versions.append({ key, name, plugin, number: 1, content });
    } }),
    accept: (proposal: Proposal) => sqliteTransaction({ db, work: () => {
      const { id, key, name, plugin, before, after, baseVersionId } = proposal;
      const head = versions.head(key);
      if ((head?.versionId ?? null) !== baseVersionId || head?.archived) throw new Error('The skill changed after this proposal was created.');
      reviews.settle(id, 'accepted');
      let previousVersion = head?.version ?? 0;
      if (previousVersion === 0 && before !== null) {
        previousVersion = 1;
        versions.append({ key, name, plugin, number: previousVersion, content: before });
      }
      versions.append({ key, name, plugin, number: previousVersion + 1, content: after });
    } }),
    rollback: ({ key, versionId, expectedVersionId }: { key: string; versionId: string; expectedVersionId: string }) => sqliteTransaction({ db, work: () => {
      const head = requireHead(key);
      const version = versions.version(key, versionId);
      if (head.archived || head.versionId !== expectedVersionId || !version || version.id === head.versionId) {
        throw new Error('Choose an earlier version of the current active skill.');
      }
      versions.append({ ...head, content: files.read(version), number: head.version + 1, restoredFrom: version.version });
    } }),
  };
}

export function createSkillLearningStore({ db, userData, changed }: { db: DatabaseSync; userData: string; changed: () => void }) {
  db.exec(schema);
  db.exec("UPDATE skill_learning_runs SET status = 'failed' WHERE status = 'reviewing'");
  const files = bindSkillFiles({ userData });
  const usage = bindUsage({ db, changed });
  const reviews = bindReviews(db);
  const versions = bindVersions({ db, files });
  return {
    ...bindSkillHistory({ db, versions, files, usage, reviews }), usage, reviews, head: versions.head,
    read: (head: Head) => files.read({ id: head.versionId, name: head.name }),
  };
}
export type SkillLearningStore = ReturnType<typeof createSkillLearningStore>;
