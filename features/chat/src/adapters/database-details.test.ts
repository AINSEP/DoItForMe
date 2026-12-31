import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { detailReader } from './database-details.ts';

test('only safe content is present before SQL filtering or aggregation', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'search-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const paths = { app: join(dir, 'app'), chats: join(dir, 'chats') };
  const app = new DatabaseSync(paths.app);
  app.exec(`
    CREATE TABLE notifications_events (id, at, read_at, event);
    INSERT INTO notifications_events VALUES ('result:1',1,NULL,'{"name":"done","title":"Done","body":"Invoice"}'),
      ('result:2',2,NULL,'{"name":"due","title":"Hidden","body":"Private","approval":{"id":"private"}}');
    CREATE TABLE plugin_installs (id, enabled, payload);
    INSERT INTO plugin_installs VALUES ('p',1,'{"name":"Calendar","secret":"private"}');
    CREATE TABLE tasks (id, source_url);
    INSERT INTO tasks VALUES ('t','https://person:private@example.org/tasks/1?signature=private#private');
  `);
  app.close();
  const chats = new DatabaseSync(paths.chats);
  chats.exec(`
    CREATE TABLE desktop_chat_usage (run_id, conversation_id, at, input_tokens, output_tokens, cached_tokens, direct_cost_usd);
    INSERT INTO desktop_chat_usage VALUES ('r','c',1,7,4,2,0.5);
    CREATE TABLE desktop_chat_usage_session_charges (run_id, session_key, cost_usd);
    INSERT INTO desktop_chat_usage_session_charges VALUES ('r','private',0.25);
  `);
  chats.close();
  const reader = detailReader(paths);
  const result = await reader.query(`SELECT title, body, p.name, source_url, input_tokens, output_tokens, cached_tokens, cost_usd
    FROM notification_content CROSS JOIN installed_plugins p CROSS JOIN task_links CROSS JOIN chat_usage`);
  assert.deepEqual(result.rows, [['Done', 'Invoice', 'Calendar', 'https://example.org/tasks/1', 7, 4, 2, 0.75]]);
  await assert.rejects(reader.query('SELECT count(*) FROM chat_usage WHERE session_key IS NOT NULL'), /SQL refused/u);
  await assert.rejects(reader.query('SELECT payload FROM installed_plugins'), /SQL refused/u);
});
