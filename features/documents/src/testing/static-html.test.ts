import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sanitizeSlideHtml } from '../adapters/slides/static-html.js';

test('A saved slide keeps underlined, struck and other marked words', () => {
  const html = '<p><u>Gate 4</u> <s>08:00</s> <del>old</del> <ins>new</ins> <kbd>Esc</kbd> <abbr title="Air traffic control">ATC</abbr></p>';
  assert.equal(sanitizeSlideHtml(html), html);
});

test('A table footer is kept', () => {
  const html = '<table><tbody><tr><td>12</td></tr></tbody><tfoot><tr><td>Total 12</td></tr></tfoot></table>';
  assert.equal(sanitizeSlideHtml(html), html);
});

test('A link loses its address but keeps its words, and what is inside it is still cleaned', () => {
  assert.equal(sanitizeSlideHtml('<p>See <a href="https://example.com">the <b>plan</b></a>.</p>'), '<p>See the <b>plan</b>.</p>');
  assert.equal(sanitizeSlideHtml('<a href="javascript:x()"><script>x()</script><b onclick="x()">Go</b></a>'), '<b>Go</b>');
  assert.equal(sanitizeSlideHtml('<svg><a href="#"><text x="1">Hall</text></a></svg>'), '<svg><text x="1">Hall</text></svg>');
});

test('Scripts, frames and forms are still removed with their content', () => {
  assert.equal(sanitizeSlideHtml('<p>Hi</p><script>x()</script><iframe src="https://example.com"></iframe><form><input></form>'), '<p>Hi</p>');
});
