import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { chmod, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import { bindAgentPackages } from '../../adapters/plugins/agent-packages.ts';
import { bindPackageInstall } from '../../adapters/plugins/package-install.ts';
import { bindRegularPackages } from '../../adapters/plugins/regular-packages.ts';
import type { SkillLearningStore } from '../../adapters/plugins/skill-learning-store.ts';
import type { CommandCaller } from '../commands.ts';
import { registerSkillExport, sharedSkillArchive } from './skill-export-command.ts';

const content = '---\nname: weekly-review\ndescription: "Prepare the weekly review."\n---\n\n1. Collect the notes.\n';

function setup({ text = content, key = 'learned:weekly-review' } = {}) {
  const saved: { name: string; bytes: Uint8Array }[] = [];
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {}, approve: async () => false });
  const skills = { head: (asked: string) => asked === key ? { key, name: 'weekly-review', version: 3 } : undefined,
    read: () => text } as unknown as SkillLearningStore;
  registerSkillExport({ registry, skills, save: async (file) => {
    saved.push(file);
    return { name: file.name, reference: 'LIB:1', page: '#/library/1' };
  } });
  const run = (input: { key: string }) => registry.invoke('skill.export', input,
    { scope: 'test', turn: 'share', actor: 'agent', origin: 'ai-run' });
  return { saved, run };
}

const readZip = (bytes: Uint8Array) => bindAgentPackages({ userData: '/unused' }).files({ bytes, bundled: false });

test('a shared skill file holds the saved SKILL.md unchanged, in a plugin other tools can read', async () => {
  const { saved, run } = setup();
  await run({ key: 'learned:weekly-review' });
  assert.equal(saved[0]?.name, 'weekly-review.skill.zip');
  const files = await readZip(saved[0]!.bytes);
  assert.deepEqual([...files.keys()].sort(), ['plugin.json', 'skills/weekly-review/SKILL.md']);
  assert.equal(files.get('skills/weekly-review/SKILL.md')?.toString('utf8'), content);
  assert.partialDeepStrictEqual(JSON.parse(files.get('plugin.json')!.toString('utf8')), { name: 'shared-weekly-review', version: '1.0.3' });
});

test('a skill holding a secret makes no file, and the refusal does not repeat it', async () => {
  const token = `ghp_${'A1b2'.repeat(9)}`;
  const { saved, run } = setup({ text: `${content}2. Sign in with ${token}.\n` });
  await assert.rejects(run({ key: 'learned:weekly-review' }), (error: Error) => {
    assert.match(error.message, /password, key or token/u);
    assert.ok(!error.message.includes(token));
    return true;
  });
  assert.equal(saved.length, 0);
});

test('plugin skills and unknown keys are refused', async () => {
  const plugin = setup({ key: 'sample:weekly-review' });
  await assert.rejects(plugin.run({ key: 'sample:weekly-review' }), /Only skills made from your chats/u);
  await assert.rejects(plugin.run({ key: 'learned:missing' }), /no saved version/u);
  assert.equal(plugin.saved.length, 0);
});

/** Installed packages are read-only, so their folders are opened before they are deleted. */
async function removeInstalled(root: string) {
  const open = async (folder: string): Promise<void> => {
    await chmod(folder, 0o700);
    const entries = await readdir(folder, { withFileTypes: true });
    await Promise.all(entries.filter((entry) => entry.isDirectory()).map(({ name }) => open(path.join(folder, name))));
  };
  await open(root);
  await rm(root, { recursive: true, force: true });
}

test('a shared file is added through the reviewed upload, and nothing installs before that', async (t) => {
  const userData = await mkdtemp(path.join(tmpdir(), 'difm-shared-skill-'));
  t.after(() => removeInstalled(userData));
  const published: Parameters<Parameters<typeof bindPackageInstall>[0]['taskData']['publish']>[0]['record'][] = [];
  const packages = bindPackageInstall({ agent: bindAgentPackages({ userData }), regular: bindRegularPackages({ userData }), bundledDir: userData,
    registry: { reserved: () => false, get: () => undefined } as unknown as Parameters<typeof bindPackageInstall>[0]['registry'],
    taskData: { publish: ({ record }) => { published.push(record); } } as Parameters<typeof bindPackageInstall>[0]['taskData'],
    exclusive: ({ work }) => work() });

  const preview = await packages.preview({ family: 'agent', bytes: await sharedSkillArchive({ name: 'weekly-review', version: 1, content }) });

  assert.equal(preview.files.find((file) => file.relativePath === 'skills/weekly-review/SKILL.md')?.content, content);
  assert.equal(published.length, 0);
  await assert.rejects(async () => packages.install({ token: 'not-reviewed' }), /preview the package again/u);
  await packages.install({ token: preview.token });
  assert.deepEqual(published[0]?.skills.map(({ name }) => name), ['weekly-review']);
  // No imported-skill record, so it never gets terminal or file access.
  assert.equal(published[0]?.importedSkill, undefined);
});
