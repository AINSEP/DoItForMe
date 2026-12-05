import type { DatabaseSync } from 'node:sqlite';
import { actionModes, type ActionAudit, type ActionMode, type ActionModeState, type ActionRun } from '../../contracts/action-modes.ts';

const defaults: ActionModeState['enabled'] = { plugin: true, 'browser-tab': true, computer: true };

function websiteOrigin(input: string) {
  const url = URL.canParse(input) ? new URL(input) : null;
  if (!url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.origin.length > 250) {
    throw new Error('Enter a website origin such as https://example.com.');
  }
  return url.origin;
}

export function actionTarget(mode: ActionMode, raw: string) {
  const target = raw.trim();
  if (mode === 'browser-tab') return websiteOrigin(target);
  if (!target || target.length > 250 || /[\p{C}]/u.test(target)) throw new Error('Enter a valid plugin ID or application name.');
  return target;
}

function bindModePreferences(db: DatabaseSync, evalBrowser?: { origin?: string }) {
  const setting = db.prepare('SELECT value FROM action_mode_settings WHERE key = ?');
  const save = db.prepare('INSERT OR REPLACE INTO action_mode_settings VALUES (?, ?)');
  if (evalBrowser) {
    save.run('chrome-integration:claude', 'false');
    save.run('browser-tab', String(Boolean(evalBrowser.origin)));
    db.prepare("DELETE FROM action_mode_permissions WHERE mode = 'browser-tab'").run();
  }
  const chromeIntegration = (engine: 'claude') => !evalBrowser && setting.get('chrome-integration:' + engine)?.value !== 'false';
  const enabled = (mode: ActionMode) => (mode !== 'browser-tab' || !evalBrowser || Boolean(evalBrowser.origin))
    && (setting.get(mode)?.value ?? String(defaults[mode])) === 'true';
  return {
    enabled,
    toggle: (mode: ActionMode, value: boolean) => {
      if (value && mode === 'browser-tab' && evalBrowser && !evalBrowser.origin) throw new Error('No isolated browser tab fixture is available.');
      save.run(mode, String(value));
    },
    chromeIntegration,
    setChromeIntegration: (engine: 'claude', value: boolean) => {
      if (value && evalBrowser) throw new Error('Claude in Chrome is disabled by the host.');
      save.run('chrome-integration:' + engine, String(value));
    },
  };
}

export function bindActionModeStore(db: DatabaseSync, evalBrowser?: { origin?: string }) {
  db.exec(`CREATE TABLE IF NOT EXISTS action_mode_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS action_mode_permissions (mode TEXT NOT NULL, target TEXT NOT NULL, PRIMARY KEY(mode, target)) STRICT;
    CREATE TABLE IF NOT EXISTS action_mode_audit (
      id INTEGER PRIMARY KEY, at INTEGER NOT NULL, runId TEXT NOT NULL, mode TEXT NOT NULL,
      target TEXT NOT NULL, operation TEXT NOT NULL, outcome TEXT NOT NULL
    ) STRICT;
    CREATE INDEX IF NOT EXISTS action_mode_audit_run ON action_mode_audit(runId, id);`);
  db.exec(`INSERT OR REPLACE INTO action_mode_settings
    SELECT 'browser-tab', 'true' FROM action_mode_settings WHERE key = 'browser' AND value = 'isolated-browser';
    DELETE FROM action_mode_settings WHERE key IN ('browser', 'isolated-browser');
    DELETE FROM action_mode_permissions WHERE mode = 'isolated-browser';`);
  const prefs = bindModePreferences(db, evalBrowser);
  const list = db.prepare('SELECT target FROM action_mode_permissions WHERE mode = ? ORDER BY target');
  const one = db.prepare('SELECT 1 FROM action_mode_permissions WHERE mode = ? AND target = ?');
  const add = db.prepare('INSERT OR IGNORE INTO action_mode_permissions VALUES (?, ?)');
  const remove = db.prepare('DELETE FROM action_mode_permissions WHERE mode = ? AND target = ?');
  const record = db.prepare('INSERT INTO action_mode_audit (at, runId, mode, target, operation, outcome) VALUES (?, ?, ?, ?, ?, ?)');
  const recent = db.prepare(`SELECT at, runId, mode, target, operation, outcome FROM action_mode_audit
    WHERE mode IN ('plugin', 'browser-tab', 'computer') ORDER BY id DESC LIMIT 80`);
  const runRows = db.prepare(`SELECT runId, mode, MAX(at) AS at FROM action_mode_audit
    WHERE mode IN ('plugin', 'browser-tab', 'computer') AND outcome <> 'declined' AND runId IN (SELECT runId FROM action_mode_audit GROUP BY runId ORDER BY MAX(id) DESC LIMIT 30)
    GROUP BY runId, mode ORDER BY at DESC`);
  return {
    ...prefs,
    permission: (mode: ActionMode, target: string) => Boolean(one.get(mode, target)),
    permit: (mode: ActionMode, target: string, allow: boolean) => (allow ? add : remove).run(mode, target),
    settings: () => ({
      chromeIntegration: { claude: prefs.chromeIntegration('claude') },
      enabled: Object.fromEntries(actionModes.map((mode) => [mode, prefs.enabled(mode)])) as ActionModeState['enabled'],
      permissions: Object.fromEntries(actionModes.map((mode) => [mode, list.all(mode).map(({ target }) => String(target))])) as ActionModeState['permissions'],
    }),
    record: ({ runId, mode, target, operation, outcome }: Omit<ActionAudit, 'at'>) => record.run(Date.now(), runId, mode, target, operation, outcome),
    audit() {
      const runs = new Map<string, ActionRun>();
      for (const { runId, mode, at } of runRows.all() as { runId: string; mode: ActionMode; at: number }[]) {
        const run = runs.get(runId) ?? { id: runId, modes: [], at };
        run.modes.push(mode);
        runs.set(runId, run);
      }
      return { entries: recent.all() as ActionAudit[], runs: [...runs.values()] };
    },
  };
}
export type ActionModeStore = ReturnType<typeof bindActionModeStore>;
