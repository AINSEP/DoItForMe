import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { CommandRegistry, type Caller } from '@difm/commands';
import { skillGroup } from '@difm/contracts';
import { bindSkillGroups, migrateSkillGroups, type PluginRecord } from '@difm/extensions/adapters';
import { registerSkillGroupCommands } from '@difm/extensions/tools';
import { sqliteKernel } from '@jini-ai/db/kernel/sqlite';
import { bindSkillGroupTrash } from './composition/bridges/extensions-adapters.ts';
import { createTrashService } from './composition/bridges/admin-storage.ts';
import { sqliteClient } from './sqlite-client.ts';

const user = { actor: 'user', origin: 'renderer', scope: 'skills', turn: 'owner' } as const;

async function fixture(t: TestContext) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  const kernel = sqliteKernel({ source: sqliteClient({ db, file: ':memory:' }) });
  const migrate = () => migrateSkillGroups({ kernel });
  await migrate();
  const trash = createTrashService({ db, changed: () => {}, retention: () => 'never' });
  const reported: string[] = [];
  const installed: PluginRecord = { id: 'notes', name: 'Notes', enabled: true, version: '1.0.0',
    description: '', root: '', family: 'agent', files: [], mcpServers: [],
    skills: [{ name: 'Planning', file: 'skills/planning/SKILL.md' }] };
  const groups = bindSkillGroups({ db, trash: bindSkillGroupTrash(db, trash), now: () => 10, newId: randomUUID,
    changed: () => {}, report: ({ operation }) => reported.push(operation), records: () => [installed], effectiveFile: async () => 'Test skill' });
  const [member] = groups.list().skills;
  assert.ok(member);
  return { db, groups, trash, member, reported, migrate };
}

test('skill groups survive migration reopen and skip each unsupported row independently', async (t) => {
  const { db, groups, member, reported, migrate } = await fixture(t);
  const live = groups.save({ name: 'Planning', members: [member.key] });
  const insert = db.prepare('INSERT INTO skill_groups VALUES (?, ?, ?, 1, 0, 0, NULL)');
  insert.run(randomUUID(), 'Damaged row', '[');
  insert.run(randomUUID(), 'Newer row', '{"version":2,"members":[]}');
  await migrate();
  assert.deepEqual(groups.list().groups.map(({ id, memberAvailability }) => [id, memberAvailability]), [
    [live.id, [{ key: member.key, name: member.name, enabled: true, reason: undefined }]],
  ]);
  assert.deepEqual(reported, ['extensions.skill.group.decode', 'extensions.skill.group.decode']);
});

test('skill group commands protect revisions, undo edits and restore the original group from Trash', async (t) => {
  const { groups, member, trash } = await fixture(t);
  let approvals = 0;
  const registry = new CommandRegistry<Caller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async ({ preview }) => {
      approvals += 1;
      assert.match(preview?.detail ?? '', /Weekly.*skills stay installed/su);
      return true;
    } });
  registerSkillGroupCommands({ registry, packages: { skillGroups: groups, ready: Promise.resolve() } });
  const ownerEdit = { ...user, turn: 'owner-edit' };
  const saved = skillGroup.parse(await registry.invoke('skill.group.save', { name: 'Weekly', members: [member.key] }, user));
  const identity = { id: saved.id, expectedRevision: saved.revision };
  const update = { ...identity, name: 'Renamed', members: saved.members };
  const edited = skillGroup.parse(await registry.invoke('skill.group.save', update, ownerEdit));
  await assert.rejects(registry.invoke('skill.group.save', update, user), /reload/iu);
  assert.deepEqual((await registry.undo({ ...ownerEdit, turn: 'undo' })).undone, ['skill.group.save']);
  const rolledBack = groups.find(saved.id)!;
  assert.equal(rolledBack.name, 'Weekly');
  assert.ok(rolledBack.revision > edited.revision);
  const agent = { ...user, actor: 'agent', origin: 'ai-run', turn: 'trash' } as const;
  await assert.rejects(registry.invoke('skill.group.delete', identity, agent), /reload|changed/iu);
  assert.equal(approvals, 0);
  await registry.invoke('skill.group.delete', { id: saved.id, expectedRevision: rolledBack.revision }, agent);
  assert.equal(approvals, 1);
  assert.deepEqual(groups.list().groups, []);
  const [item] = trash.list();
  assert.ok(item && item.kind === 'Skill group' && item.title === 'Weekly');
  const restored = skillGroup.parse(await registry.invoke('skill.group.restore', { id: item.id }, agent));
  assert.equal(restored.id, saved.id);
  assert.ok(restored.revision > rolledBack.revision);
  assert.deepEqual(groups.list().groups[0]?.members, saved.members);
});
