import assert from 'node:assert/strict';
import { it } from 'node:test';
import { descriptionTail } from './description-tail.ts';

it('reads keywords and quoted requests from every closing spelling', () => {
  for (const marker of ['Example:', 'Examples:', 'Example requests:']) {
    assert.deepEqual(descriptionTail(`Read.\nUse when: Reading.\nKeywords: day plan. ${marker} "What's on?"; “Show today”.`),
      { words: 'day plan.', phrases: ["What's on?", 'Show today'] }, marker);
  }
  assert.deepEqual(descriptionTail('Open a page.\nKeywords: go to.\nExamples: "Take me there".'),
    { words: 'go to.', phrases: ['Take me there'] });
});

it('ignores an example in the middle of a description', () => {
  assert.deepEqual(descriptionTail('Watch.\nExample: “Watch r/codex.” Call watch.create.\nFails when: Offline.'),
    { words: undefined, phrases: [] });
  assert.deepEqual(descriptionTail('Say "hello".'), { words: undefined, phrases: [] });
});
