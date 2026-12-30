import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { bindSkillGroups, selectedSkillGroup } from './groups.ts';
import type { SkillLearningStore } from '../plugins/skill-learning-store.ts';
import type { PluginRecord } from '../plugins/registry.ts';

const record = (id: string, enabled = true): PluginRecord => ({
  id, name: id, enabled, version: '1.0.0', family: 'agent', root: '', description: '',
  skills: [{ name: id, file: `skills/${id}/SKILL.md` }], files: [], mcpServers: [],
});

function fixture(records: () => PluginRecord[], { db, skills, used = () => {} }: {
  db: DatabaseSync; skills?: SkillLearningStore; used?: (name: string, runId: string | undefined) => void;
}) {
  db.exec(`CREATE TABLE skill_groups (id TEXT PRIMARY KEY, name TEXT, members_json TEXT, revision INTEGER,
    created_at INTEGER, updated_at INTEGER, deleted_at INTEGER)`);
  const trash = {
    move: () => {}, restoreGroup: () => '', groupWasDeleted: () => false,
    registerTable: () => {}, registerSnapshot: () => {}, live: () => '1',
  };
  return bindSkillGroups({ db, trash, now: Date.now, newId: randomUUID, skills, records, changed: () => {},
    effectiveFile: async ({ id, runId }) => { used(id, runId); return `Contents for ${id}`; } });
}

const selection = { runId: 'group-run', scopedTools: true };

test('group selection uses current member content and skips unavailable entries', async () => {
  using db = new DatabaseSync(':memory:');
  let records = [record('review'), record('plan'), record('notes')];
  const groups = fixture(() => records, { db });
  const group = groups.save({ name: 'Weekly work', members: groups.list().skills.map(({ key }) => key) });
  assert.equal(selectedSkillGroup(`/skill-group-${group.id}\nDraft my plan`), group.id);
  for (const request of [`Draft my plan\n/skill-group-${group.id}`, `\n/skill-group-${group.id}`,
    `> /skill-group-${group.id}`, '```\n/skill-group-' + group.id + '\n```', `"/skill-group-${group.id}"`]) {
    assert.equal(selectedSkillGroup(request), undefined);
  }
  assert.match(await groups.instructions(group.id, selection), /Contents for plan/u);
  records = [record('review'), record('plan', false)];
  const next = await groups.instructions(group.id, selection);
  assert.match(next, /Contents for review/u);
  assert.match(next, /plan: This skill is disabled/u);
  assert.match(next, /notes.+This skill is missing/u);
  assert.doesNotMatch(next, /Contents for plan|Contents for notes/u);
  assert.equal(groups.list().skills.find(({ name }) => name === 'plan')?.enabled, false);
});

test('group checks compatibility and tracks installed and learned members for the current run', async () => {
  using db = new DatabaseSync(':memory:');
  const imported = record('imported');
  imported.importedSkill = { source: 'fixture', name: 'imported', capabilities: ['terminal'], grants: ['terminal'],
    platforms: ['fixture-os'], prerequisites: { commands: [], env: [] } };
  const used: [string, string | undefined][] = [];
  const learning = {
    list: () => [{ key: 'learned:notes', name: 'notes', archived: false }],
    head: (key: string) => key === 'learned:notes' ? { archived: false } : undefined,
    read: () => 'Learned note content',
    usage: { used: ({ key, runId }: { key: string; runId: string }) => used.push([key, runId]) },
  } as unknown as SkillLearningStore;
  const groups = fixture(() => [record('plan'), imported], { db, skills: learning, used: (...entry) => used.push(entry) });
  const group = groups.save({ name: 'Planning', members: groups.list().skills.map(({ key }) => key) });
  const instructions = await groups.instructions(group.id, selection);
  assert.match(instructions, /imported: Supported platforms: fixture-os\./u);
  assert.match(instructions, /Learned note content/u);
  assert.deepEqual(used, [['plan', 'group-run'], ['learned:notes', 'group-run']]);
  imported.importedSkill.platforms = [];
  imported.importedSkill.prerequisites = { env: ['DIFM_FIXTURE_UNSET_ENV'], commands: ['difm-fixture-missing-command'] };
  assert.match(await groups.instructions(group.id, selection), /difm-fixture-missing-command.*DIFM_FIXTURE_UNSET_ENV/u);
  assert.match(await groups.instructions(group.id, { ...selection, scopedTools: false }), /imported: Select Claude Code or Codex/u);
  assert.ok(!used.some(([key]) => key === 'imported'));
});
