import { executeDdl, migrate, sourceChecksum } from '@jini-ai/db/migrate';

type Kernel = Parameters<typeof executeDdl>[0]['kernel'];

type Steps = Parameters<typeof migrate>[0]['steps'];

const checksum = '32435a537e1375195d9d38144d1ffbb58bdc1f82cde82a35079e0662ffd58419';
const skillChecksum = '0453a05abd90a59405d76fa68d2a729195a6d3a52dd8a0a7491575480ec7e9de';

/** The ledgered steps. The DDL lives inside so the storage guard reads it as ledgered; `seen` hands it to tests. */
function learningSteps(seen: (text: string) => void = () => undefined): Steps {
  const ddl = `CREATE TABLE IF NOT EXISTS learning_events (
  id TEXT PRIMARY KEY, group_id TEXT NOT NULL, kind TEXT NOT NULL, action TEXT NOT NULL, target_key TEXT NOT NULL,
  before_text TEXT, after_text TEXT, risk TEXT NOT NULL, risk_reasons TEXT NOT NULL, status TEXT NOT NULL, cause TEXT NOT NULL,
  source_run_id TEXT, source_conversation_id TEXT, source_message_id TEXT, created_at INTEGER NOT NULL, decided_at INTEGER, undo_of TEXT
) STRICT;
CREATE INDEX IF NOT EXISTS learning_events_feed ON learning_events(created_at DESC, id);
CREATE INDEX IF NOT EXISTS learning_events_status ON learning_events(status, created_at DESC);
CREATE INDEX IF NOT EXISTS learning_events_target ON learning_events(target_key);
CREATE INDEX IF NOT EXISTS learning_events_run ON learning_events(source_run_id);
CREATE TABLE IF NOT EXISTS learning_settings (id INTEGER PRIMARY KEY CHECK(id = 1), value TEXT NOT NULL) STRICT;
CREATE TABLE IF NOT EXISTS learning_review_days (day TEXT PRIMARY KEY, count INTEGER NOT NULL) STRICT;`;
  seen(ddl);
  const skillDdl = `ALTER TABLE learning_events ADD COLUMN review_id TEXT;
ALTER TABLE learning_events ADD COLUMN base_version_id TEXT;
CREATE TABLE IF NOT EXISTS learning_typed_messages (message_id TEXT PRIMARY KEY) STRICT;`;
  seen(skillDdl);
  const manualDdl = `ALTER TABLE learning_events ADD COLUMN saved_manually INTEGER NOT NULL DEFAULT 0;`;
  seen(manualDdl);
  return [
    { id: '0001_learning_ledger', checksum, up: async (target) => {
      if (sourceChecksum({ text: ddl }) !== checksum) throw new Error('Learning migration checksum changed.');
      await executeDdl({ kernel: target, ddl });
    } },
    { id: '0002_skill_changes', checksum: skillChecksum, up: async (target) => {
      if (sourceChecksum({ text: skillDdl }) !== skillChecksum) throw new Error('Learning migration checksum changed.');
      await executeDdl({ kernel: target, ddl: skillDdl });
    } },
    { id: '0003_manual_memory_save', checksum: '308c988797c39737955bacaae879e55f32489b54e6a694458d6b46c435033542', up: async (target) => {
      await executeDdl({ kernel: target, ddl: manualDdl });
    } },
  ];
}

export function learningDdl() {
  let text = '';
  learningSteps((seen) => { text += seen + '\n'; });
  return text;
}

export function migrateLearning({ kernel }: { kernel: Kernel }) {
  return migrate({ kernel, ledgerTable: 'difm_learning_migrations', steps: [...learningSteps()] },
    { appName: 'Do It For Me', atomicity: 'batch', historyCheck: 'ordered-prefix' });
}
