import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import type { PluginPackages } from '../../adapters/plugins/packages.ts';
import type { SkillLearningStore } from '../../adapters/plugins/skill-learning-store.ts';
import type { DesktopRegistry } from '../commands.ts';
import { describeLearnedSkills } from '../plugins/learned-skill-tool.ts';
import { bindSkillImportCommands } from './imports.ts';

test('skill import approval binds source content independently of inspection findings', async (t) => {
  const bundledDir = await mkdtemp(join(tmpdir(), 'difm-skill-review-'));
  t.after(() => rm(bundledDir, { recursive: true, force: true }));
  const root = join(bundledDir, 'skill-sources', 'fixture');
  const folder = join(root, 'notes');
  const main = join(folder, 'SKILL.md');
  await mkdir(folder, { recursive: true });
  await writeFile(join(root, 'catalog.json'), JSON.stringify({ name: 'Fixture', entries: [{ skill: 'notes', category: 'Writing' }] }));
  const document = (body: string) => '---\nname: notes\ndescription: Summarize notes\n---\n' + body;
  await writeFile(main, document('Write a summary.'));
  const packages = { bundledDir, find: () => undefined, ready: Promise.resolve() } as unknown as PluginPackages;
  const commands: Parameters<DesktopRegistry['register']>[0][] = [];
  bindSkillImportCommands({ packages, changed: () => {}, registry: { register: (command) => commands.push(command) } });
  const freshness = commands.find(({ info }) => info.id === 'skill.import')?.approvalBinding?.freshness;
  assert.equal(freshness?.kind, 'revision');
  if (freshness?.kind !== 'revision') throw new Error('Expected a revision binding.');
  const input = JSON.stringify({ source: 'fixture', skill: 'notes' });
  const caller = { actor: 'agent', origin: 'ai-run', scope: 'fixture', turn: 'turn' } as const;
  const original = await freshness.readRevision(caller, input);
  await writeFile(join(folder, 'helper.sh'), 'Review the notes.');
  assert.deepEqual(await freshness.readRevision(caller, input), original);
  await writeFile(main, document('Write a brief report.'));
  assert.notDeepEqual(await freshness.readRevision(caller, input), original);
});

test('turn skill inventory keeps complete names inside its character and name limits', () => {
  const list = (long: boolean) => Array.from({ length: 35 }, (_, n) => ({
    key: 'learned:item-' + n, name: 'item-' + n + (long ? '-' + 'a'.repeat(70) : ''), archived: false,
  }));
  const inventory = (long: boolean) => describeLearnedSkills({ skills: { list: () => list(long) } as unknown as SkillLearningStore });
  assert.match(inventory(false), /item-29/u);
  assert.doesNotMatch(inventory(false), /item-30/u);
  const text = inventory(true);
  assert.ok(text.length <= 1300);
  const names = text.match(/item-\d+-a+/gu);
  assert.ok(names?.length && names.length < 30);
  assert.ok(names.every((name) => /a{70}$/u.test(name)));
});

test('a scheduled or phone run cannot request an imported skill grant', async () => {
  const commands: Parameters<DesktopRegistry['register']>[0][] = [];
  const packages = { ready: Promise.resolve() } as PluginPackages;
  bindSkillImportCommands({ packages, changed: () => assert.fail('The grant changed'), registry: { register: (command) => commands.push(command) } });
  const freshness = commands.find(({ info }) => info.id === 'skill.enable')?.approvalBinding?.freshness;
  assert(freshness?.kind === 'revision');
  const input = JSON.stringify({ source: 'hermes', skill: 'systematic-debugging', grants: ['terminal', 'files'] });
  for (const actorScope of [{ scheduled: true }, { phone: {} }]) {
    await assert.rejects(freshness.readRevision({
      actor: 'agent', origin: 'ai-run', scope: 'fixture', turn: 'turn',
      chatScope: { ...actorScope, approveInChat: async () => assert.fail('A card was requested') },
    }, input), /interactive app chat/u);
  }
});
