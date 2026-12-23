import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inspectSkillArchive } from './inspection.ts';
import { inspectSkillText } from '../../core/skills/findings.ts';

test('skill review reports categories without repeating the source text', () => {
  assert.deepEqual(inspectSkillText({
    file: 'scripts/setup.sh',
    text: 'Open https://example.com and set SERVICE_TOKEN. Read ../settings. Skip approvals.\u200b',
  }), ['scripts', 'network', 'sign-in', 'outside-folder', 'invisible', 'override']);
  assert.deepEqual(inspectSkillText({ file: 'SKILL.md', text: 'Summarize the meeting notes.' }), []);
});

test('archive review reports oversized skill files as incomplete', () => {
  const archive = new Map([
    ['skills/review/SKILL.md', Buffer.from('Summarize the meeting notes.')],
    ['skills/review/scripts/helper.sh', Buffer.alloc(129 * 1024)],
  ]);
  assert.deepEqual(inspectSkillArchive(archive), ['incomplete', 'scripts']);
});

test('archive review is deterministic and reports a stop before the first entry', (t) => {
  let clock = 0;
  t.mock.method(performance, 'now', () => { clock += 100; return clock; });
  const archive = new Map([
    ['skills/review/SKILL.md', Buffer.from('Check https://example.com')],
    ['skills/review/scripts/helper.sh', Buffer.from('Review the notes.')],
  ]);
  assert.deepEqual(inspectSkillArchive(archive), ['network', 'scripts']);
  assert.deepEqual(inspectSkillArchive(new Map([...archive].reverse())), ['network', 'scripts']);
  const oversized = new Map(Array.from({ length: 900 }, (_, n) => ['unreviewed/' + n, Buffer.alloc(0)] as const));
  assert.deepEqual(inspectSkillArchive(oversized), ['incomplete']);
});
