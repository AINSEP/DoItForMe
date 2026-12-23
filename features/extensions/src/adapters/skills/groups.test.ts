import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { bindSkillGroups, selectedSkillGroup } from './groups.ts';
import type { PluginRecord } from '../plugins/registry.ts';

const record = (id: string, enabled = true): PluginRecord => ({
  id, name: id, enabled, version: '1.0.0', family: 'agent', root: '', description: '',
  skills: [{ name: id, file: `skills/${id}/SKILL.md` }], files: [], mcpServers: [],
});

test('group selection uses current member content and skips unavailable entries', async () => {
  using db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE skill_groups (id TEXT PRIMARY KEY, name TEXT, members_json TEXT, revision INTEGER,
    created_at INTEGER, updated_at INTEGER, deleted_at INTEGER)`);
  const trash = {
    move: () => {}, restoreGroup: () => '', groupWasDeleted: () => false,
    registerTable: () => {}, registerSnapshot: () => {}, live: () => '1',
  };
  let records = [record('review'), record('plan'), record('notes')];
  const groups = bindSkillGroups({
    db, trash, now: Date.now, newId: randomUUID,
    records: () => records, effectiveFile: async ({ id }) => `Contents for ${id}`, changed: () => {},
  });
  const group = groups.save({ name: 'Weekly work', members: groups.list().skills.map(({ key }) => key) });
  assert.equal(selectedSkillGroup(`Draft my plan\n/skill-group-${group.id}\n`), group.id);
  assert.match(await groups.instructions(group.id), /Contents for plan/u);
  records = [record('review'), record('plan', false)];
  const next = await groups.instructions(group.id);
  assert.match(next, /Contents for review/u);
  assert.match(next, /unavailable and skipped: plan, notes/u);
  assert.doesNotMatch(next, /Contents for plan|Contents for notes/u);
  assert.equal(groups.list().skills.find(({ name }) => name === 'plan')?.enabled, false);
});
