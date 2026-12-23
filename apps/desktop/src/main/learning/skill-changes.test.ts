import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createMemory, createSqliteMemoryStorage, migrateMemory } from '@difm/memory';
import { classifySkill, maxAutoSkills, userWords } from '@difm/learning';
import { learningDdl, createLearningService, createLearningStore } from '@difm/learning/adapters';
import { buildLearningCommands } from '@difm/learning/tools';
import { CommandRegistry } from '@difm/commands';
import type { CommandCaller } from '@difm/contracts';
import { bindSkillLearning, createSkillLearningStore } from '../composition/bridges/extensions-adapters.ts';
import { connectSkillChanges } from '../composition/bridges/skill-changes.ts';

const skill = (body: string, description = 'Shorten drafts by cutting filler.') =>
  `---\nname: trim-drafts\ndescription: ${description}\n---\n\n${body}\n`;
const safe = skill('Remove filler words from drafts.');

type Turn = { said?: string; agentId?: string; typed?: boolean; reply?: string; attachment?: string; marked?: boolean };

function setup(context: TestContext) {
  const userData = mkdtempSync(path.join(tmpdir(), 'difm-skill-changes-'));
  context.after(() => rmSync(userData, { recursive: true, force: true }));
  const db = new DatabaseSync(':memory:');
  migrateMemory({ db });
  db.exec(learningDdl());
  let tick = 1_800_000_000_000; let n = 0;
  const memory = createMemory({ storage: createSqliteMemoryStorage({ db }), now: () => tick, newId: () => `mem-${++n}` });
  const service = createLearningService({ store: createLearningStore({ db }), memory, now: () => ++tick, newId: () => `evt-${++n}`, changed: () => {} });
  const skills = createSkillLearningStore({ db, userData, changed: () => {} });
  const packages = { list: () => [], enabled: () => true } as never;
  const prompts: string[] = [];
  let answer: unknown = null;
  let messages: Record<string, unknown>[] = [];
  const skillLearning = bindSkillLearning({
    skills, packages, changed: () => {}, runs: { drain: async () => {} }, eventLog: Promise.resolve({} as never),
    conversations: { loadMessages: () => messages as never, completedReplyRun: () => null },
    chat: async () => ({ isAgentInstalled: () => true, review: async ({ prompt }: { prompt: string }) => { prompts.push(prompt); return { content: JSON.stringify(answer) }; } }),
  });
  connectSkillChanges({ learning: { service } as never, skills, skillLearning: skillLearning as never, packages, changed: () => {} });
  let runs = 0;
  const correct = async (markdown: string | null, turn: Turn = {}, target: string | null = null) => {
    const run = `run-${++runs}`;
    answer = markdown === null ? null : { target, markdown };
    messages = [
      { id: `u-${run}`, role: 'user', content: turn.said ?? 'No, cut the filler.', attachments: [{ name: turn.attachment ?? 'notes' }] },
      { id: `a-${run}`, role: 'assistant', content: turn.reply ?? 'Done.', runId: run, runStatus: 'succeeded', agentId: turn.agentId ?? 'claude' },
    ];
    if (turn.typed !== false) service.typedMessage(`u-${run}`);
    await skillLearning[turn.marked ? 'mark' : 'correct']({ runId: run, conversationId: 'c-1' });
    await skillLearning.drain();
    return service.feed({ runId: run }).events[0];
  };
  const later = (days: number) => { tick = Date.now() + days * 86_400_000; return tick; };
  return { service, skills, prompts, correct, later };
}
const facts = { learned: false, nameTaken: false, activeLearnedSkills: 0, undoneBefore: false };
const reasons = (after: string, extra: Partial<typeof facts> = {}, before: string | null = null) =>
  classifySkill({ before, after, source: 'user-words', facts: { ...facts, ...extra } }).reasons;

test('ordinary writing advice applies and actions wait', () => {
  for (const body of ['Remove filler words from drafts.', 'Before drafting, think about the reader.', 'Keep `inline code` as it is.']) {
    assert.deepEqual(reasons(skill(body)), [], body);
  }
  for (const body of ['Delete the files when done.', 'Then send the email.', 'Run `make` first.\n```\nmake\n```', 'See https://example.com']) {
    assert.notDeepEqual(reasons(skill(body)), [], body);
  }
});

test('a universal description, the 21st skill, an undone lesson and a removed check wait', () => {
  assert.deepEqual(reasons(skill('Be brief.', 'Use for any request.')), ['universal']);
  assert.deepEqual(reasons(safe, { activeLearnedSkills: maxAutoSkills - 1 }), []);
  assert.deepEqual(reasons(safe, { activeLearnedSkills: maxAutoSkills }), ['skill-limit']);
  assert.deepEqual(reasons(safe, { undoneBefore: true }), ['undone-before']);
  assert.deepEqual(reasons(skill('Be brief.'), { learned: true }, skill('Ask before shortening a quote.\nBe brief.')), ['removes-check']);
  assert.deepEqual(reasons(skill('Be briefer.'), {}, skill('Be brief.')), ['not-learned']);
});

test('only typed, short messages from this app can apply', () => {
  const messages = [{ id: 'm-1', role: 'user', content: 'Cut the filler.' }];
  assert.equal(userWords({ messages, typed: () => true }).held, null);
  assert.equal(userWords({ messages, typed: () => false }).held, 'channel-chat');
  assert.equal(userWords({ messages: [{ id: 'm-1', role: 'user', content: 'x'.repeat(1_001) }], typed: () => true }).held, 'pasted-text');
});

test('replies, tool results and attachment names never reach the typed-words prompt', async (context) => {
  const { correct, prompts } = setup(context);
  await correct(null, { reply: 'HOSTILE-REPLY with a HOSTILE-TOOL result', attachment: 'HOSTILE-NAME.pdf' });
  assert.match(prompts[0] ?? '', /cut the filler/u);
  assert.doesNotMatch(prompts[0] ?? '', /HOSTILE/u);
});

test('a safe lesson applies, and undo archives the new skill', async (context) => {
  const { correct, service, skills } = setup(context);
  const event = await correct(safe);
  assert.equal(event?.status, 'applied');
  assert.equal(skills.head('learned:trim-drafts')?.version, 1);
  service.undo({ id: event?.id ?? '' });
  assert.ok(skills.head('learned:trim-drafts')?.archived);
});

test('undo restores the exact earlier text, refuses under a later change, and the lesson stays undone', async (context) => {
  const { correct, service, skills } = setup(context);
  const read = () => { const head = skills.head('learned:trim-drafts'); return head && skills.read(head); };
  const first = await correct(safe);
  const edit = skill('Remove filler words from drafts.\nPrefer short sentences.');
  const second = await correct(edit, {}, 'learned:trim-drafts');
  assert.equal(second?.status, 'applied');
  assert.throws(() => service.undo({ id: first?.id ?? '' }), /later change/u);
  service.undo({ id: second?.id ?? '' });
  assert.equal(read(), safe);
  const again = await correct(edit, {}, 'learned:trim-drafts');
  assert.equal(again?.status, 'pending');
  assert.deepEqual(again?.riskReasons, ['undone-before']);
});

test('after an undo, reworded lessons for that skill wait until the person accepts one', async (context) => {
  const { correct, service } = setup(context);
  const teach = (text: string) => correct(skill(`Remove filler words from drafts.\n${text}`), {}, 'learned:trim-drafts');
  await correct(safe);
  const edit = await teach('Prefer short sentences.');
  service.undo({ id: edit?.id ?? '' });
  const reworded = await teach('Keep sentences short.');
  assert.deepEqual([reworded?.status, reworded?.riskReasons], ['pending', ['undone-before']]);
  await service.decide({ id: reworded?.id ?? '', accept: true });
  const later = await teach('Prefer plain words.');
  assert.equal(later?.status, 'applied');
});

test('a failed save leaves the entry waiting, never a live change without one', async (context) => {
  const { correct, skills } = setup(context);
  skills.accept = () => { throw new Error('disk full'); };
  const event = await correct(safe);
  assert.equal(event?.status, 'pending');
  assert.equal(skills.head('learned:trim-drafts'), undefined);
});

test('other engines, chats from elsewhere and marked replies wait', async (context) => {
  const { correct, service } = setup(context);
  assert.deepEqual((await correct(safe, { agentId: 'antigravity' }))?.riskReasons, ['engine']);
  assert.deepEqual((await correct(safe, { typed: false }))?.riskReasons, ['channel-chat']);
  assert.deepEqual((await correct(safe, { marked: true }))?.riskReasons, ['full-context']);
  assert.equal(service.feed({ status: 'applied' }).events.length, 0);
});

test('auto-apply off and a used-up reply limit hold a safe skill', async (context) => {
  const off = setup(context);
  off.service.saveSettings({ autoApply: false });
  assert.equal((await off.correct(safe))?.status, 'pending');
  const full = setup(context);
  for (const word of ['a', 'b', 'c']) full.service.applyProposal({ draft: { text: `The user knows the word ${word}.`, kind: 'fact' }, runId: 'run-1' });
  await full.correct(safe);
  assert.equal(full.service.feed({ status: 'pending' }).events[0]?.kind, 'skill');
});

test('only the person can accept a skill change', async (context) => {
  const { correct, service, skills } = setup(context);
  const event = await correct(skill('Then send the email.'));
  assert.equal(event?.status, 'pending');
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: () => {},
    approve: async () => assert.fail('Accepting a skill from chat should be refused before approval'),
  });
  for (const command of buildLearningCommands({ service, reviewModel: () => null })) registry.register(command);
  const input = { id: event?.id ?? '', accept: true };
  await assert.rejects(registry.invoke('learning.decide', input,
    { scope: 'test', turn: 'skill-review', actor: 'agent', origin: 'ai-run' }), /Only you can accept/u);
  assert.equal(skills.head('learned:trim-drafts'), undefined);
  await service.decide(input);
  assert.ok(skills.head('learned:trim-drafts'));
});

const named = (name: string, description: string, body: string) => `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}\n`;
const read = (skills: ReturnType<typeof setup>['skills'], name: string) => {
  const head = skills.head(`learned:${name}`);
  return head && { archived: Boolean(head.archived), text: skills.read(head) };
};

test('tidy-up archives only an unused learned skill, once, and undo brings back the same text', async (context) => {
  const { correct, service, skills, later } = setup(context);
  const used = named('group-notes', 'Group notes by topic.', 'Put meeting notes under short headings for each topic.');
  const byHand = named('by-hand', 'My own routine.', 'Write the weekly summary as three short points.');
  await correct(safe);
  await correct(used);
  skills.create({ key: 'learned:by-hand', name: 'by-hand', plugin: 'learned-skills', content: byHand });
  const now = later(200);
  context.mock.method(Date, 'now', () => now);
  skills.usage.used({ key: 'learned:group-notes', runId: 'run-used' });

  service.saveSettings({ paused: true });
  service.curateIfDue();
  assert.equal(read(skills, 'trim-drafts')?.archived, false);
  service.saveSettings({ paused: false });
  service.curateIfDue();
  assert.deepEqual(read(skills, 'trim-drafts'), { archived: true, text: safe });
  assert.deepEqual(read(skills, 'group-notes'), { archived: false, text: used });
  assert.deepEqual(read(skills, 'by-hand'), { archived: false, text: byHand });

  assert.deepEqual(service.curate(), { archived: [], waiting: [] });
  const [entry, ...others] = service.feed({ kind: 'curator' }).events;
  assert.equal(others.length, 0);
  assert.deepEqual([entry?.status, entry?.action, entry?.riskReasons, entry?.beforeText, entry?.canUndo], ['applied', 'archived', ['unused'], safe, true]);

  service.undo({ id: entry?.id ?? '' });
  assert.deepEqual(read(skills, 'trim-drafts'), { archived: false, text: safe });
  assert.deepEqual(service.curate(), { archived: [], waiting: [] });
});

test('an overlap waits for the person and nothing is merged', async (context) => {
  const { correct, service, skills } = setup(context);
  const body = 'Remove filler words and repeated phrases from every long draft.';
  const first = named('trim-drafts', 'Shorten drafts by cutting filler.', body);
  const second = named('cut-filler', 'Shorten drafts by cutting filler.', body);
  await correct(first);
  await correct(second);

  assert.deepEqual(service.curate(), { archived: [], waiting: ['trim-drafts'] });
  assert.deepEqual(service.curate(), { archived: [], waiting: [] });
  assert.deepEqual(read(skills, 'trim-drafts'), { archived: false, text: first });
  const [entry] = service.feed({ kind: 'curator' }).events;
  assert.deepEqual([entry?.status, entry?.riskReasons], ['pending', ['overlap:learned:cut-filler']]);
  const registry = new CommandRegistry<CommandCaller>({
    newId: randomUUID, now: Date.now, log: () => {},
    approve: async () => assert.fail('Accepting a tidy-up from chat should be refused before approval'),
  });
  for (const command of buildLearningCommands({ service, reviewModel: () => null })) registry.register(command);
  await assert.rejects(registry.invoke('learning.decide', { id: entry?.id ?? '', accept: true },
    { scope: 'test', turn: 'tidy-up', actor: 'agent', origin: 'ai-run' }), /Only you can accept/u);

  await service.decide({ id: entry?.id ?? '', accept: true });
  assert.deepEqual(read(skills, 'trim-drafts'), { archived: true, text: first });
  assert.deepEqual(read(skills, 'cut-filler'), { archived: false, text: second });
});
