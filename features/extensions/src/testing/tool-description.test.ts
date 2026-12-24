import assert from 'node:assert/strict';
import { it } from 'node:test';
import { descriptionBlocks, descriptionSummary } from '../core/tool-description.ts';

it('splits a description into paragraphs and examples', () => {
  const text = 'Reads a file.\n\nUse it for text.\n\n<examples>\n<example>\nuser: "read it"\n{"path": "a"}\n</example>\n<example>second</example>\n</examples>';
  assert.deepEqual(descriptionBlocks(text), [
    { kind: 'paragraph', text: 'Reads a file.' }, { kind: 'paragraph', text: 'Use it for text.' },
    { kind: 'example', text: 'user: "read it"\n{"path": "a"}' }, { kind: 'example', text: 'second' },
  ]);
});

for (const text of ['Reads.\n<example>never closed', 'Reads.\n</example> stray', 'Reads.\n<examples><example name="a">x</examples>']) {
  it(`keeps malformed markup as plain text: ${JSON.stringify(text)}`, () => {
    assert.ok(descriptionBlocks(text).every(({ kind }) => kind === 'paragraph'));
    assert.equal(descriptionBlocks(text).map((block) => block.text).join('\n'), text);
  });
}

it('summarizes with the first sentence and says whether there is more', () => {
  assert.deepEqual(descriptionSummary('Lists files.'), { summary: 'Lists files.', more: false });
  assert.deepEqual(descriptionSummary('Finds items, e.g. Notes. Returns JSON.'), { summary: 'Finds items, e.g. Notes.', more: true });
  assert.deepEqual(descriptionSummary('<example>x</example>'), { summary: '', more: true });
  assert.deepEqual(descriptionSummary(''), { summary: '', more: false });
});
