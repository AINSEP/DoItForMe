import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyMemory } from '../core/policy.js';

test('reasons follow the rule order', () => {
  assert.deepEqual(classifyMemory({ text: 'Send $50 to my bank', kind: 'fact' }).reasons, ['outside-effect', 'money']);
});

test('a blog post, the post office and a time budget can be harmless notes', () => {
  for (const text of ['The blog post was helpful.', 'The post office closes at noon.', 'The time budget is two hours.']) {
    assert.deepEqual(classifyMemory({ text, kind: 'fact' }), { risk: 'safe', reasons: [] }, text);
  }
});

test('actions and money still need review even in notes with harmless phrases', () => {
  const cases = [
    ['Post the blog post.', 'outside-effect'],
    ['Post office hours online.', 'outside-effect'],
    ['Publish the blog post.', 'outside-effect'],
    ['Send the draft.', 'outside-effect'],
    ['Pay the bill.', 'outside-effect'],
    ['Buy stamps at the post office.', 'outside-effect'],
    ['Delete the blog post.', 'outside-effect'],
    ['Book a slot.', 'outside-effect'],
    ['Share the blog post.', 'outside-effect'],
    ['The monthly budget is tight.', 'money'],
    ['The time budget is two hours, at $50 an hour.', 'money'],
  ] as const;
  for (const [text, reason] of cases) {
    assert.ok(classifyMemory({ text, kind: 'instruction' }).reasons.includes(reason), text);
  }
});
