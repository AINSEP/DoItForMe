import assert from 'node:assert/strict';
import test from 'node:test';
import { skillDiff } from '../react/skills/skill-diff.ts';

const marks = { keep: ' ', add: '+', remove: '-' };
const shown = (before: string | null, after: string) => skillDiff({ before, after }).map(({ type, text }) => marks[type] + text);

test('an edit shows the old lines, then the new ones, between unchanged lines', () => {
  assert.deepEqual(shown('# Plan\none\ntwo\nend', '# Plan\nuno\ndos\nthree\nend'), [' # Plan', '-one', '-two', '+uno', '+dos', '+three', ' end']);
  assert.deepEqual(shown('a\nb\nc', 'b\nc\nd'), ['-a', ' b', ' c', '+d']);
});

test('line endings and blank ends are not changes', () => {
  assert.deepEqual(shown('a\r\nb\r\n', 'a\nb\n\n'), [' a', ' b']);
  assert.deepEqual(shown('a\nb', 'a\nb\nc'), [' a', ' b', '+c']);
});

test('a new skill is all additions, and an emptied one keeps a blank line', () => {
  assert.deepEqual(shown(null, 'a\n\nb'), ['+a', '+', '+b']);
  assert.deepEqual(shown('a', ''), ['-a', '+']);
});

test('a rewrite too large to line up still shows every old and new line', () => {
  const lines = (name: string) => Array.from({ length: 1200 }, (_, index) => name + index);
  assert.deepEqual(shown(lines('old').join('\n'), lines('new').join('\n')),
    [...lines('old').map((text) => '-' + text), ...lines('new').map((text) => '+' + text)]);
});

test('a file past the line limit is never shown as unchanged or empty', () => {
  const long = Array.from({ length: 6000 }, (_, index) => 'line ' + index);
  const rows = shown(long.join('\n'), [...long, 'added'].join('\n'));
  assert.equal(rows.at(-1), '+added');
  assert.ok(rows.length > 6000);
});
