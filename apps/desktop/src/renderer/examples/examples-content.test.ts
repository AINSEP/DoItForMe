import assert from 'node:assert/strict';
import { it } from 'node:test';
import { examplePageId, examplePages, pageExamples } from '../../contracts/page-examples.ts';
import { examplesEs } from './examples-i18n.ts';

const es: Readonly<Record<string, string>> = examplesEs;

it('gives every page a caption and one to three examples, all translated', () => {
  for (const page of examplePages) {
    const examples = pageExamples(page)!;
    assert.ok(examples.items.length >= 1 && examples.items.length <= 3, page);
    for (const text of [examples.caption, ...examples.items.flatMap(({ title, note, prompt }) => [title, note, prompt])]) {
      assert.ok(es[text], `${page}: missing Spanish for "${text}"`);
    }
  }
});

it('maps route aliases to their page and ignores pages without examples', () => {
  assert.equal(examplePageId('inbox'), 'tasks');
  assert.equal(examplePageId('needs-you'), 'tasks');
  assert.equal(examplePageId('scheduled-jobs'), 'schedules');
  assert.equal(examplePageId('memory'), 'memory');
  assert.equal(examplePageId('settings'), undefined);
  assert.equal(pageExamples(undefined), undefined);
});
