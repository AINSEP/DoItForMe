import assert from 'node:assert/strict';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { revealCurrent } from './use-reveal-current.ts';

/** A 100px box with one current entry at a given offset; `height: 0` is a hidden entry. */
function sidebar({ top, height = 20, dragging = false }: { top: number; height?: number; dragging?: boolean }) {
  const { window } = new JSDOM(`<div id="box"><div data-part="root"${dragging ? ' data-dragging="group"' : ''}><a href="#/a" aria-current="page">A</a></div></div>`);
  const box = window.document.querySelector<HTMLElement>('#box')!;
  const entry = box.querySelector('a')!;
  const rect = (y: number, tall: number) => ({ top: y, bottom: y + tall }) as DOMRect;
  box.getBoundingClientRect = () => rect(200, 100);
  entry.getBoundingClientRect = () => rect(200 + top, height);
  entry.getClientRects = () => (height ? [entry.getBoundingClientRect()] : []) as unknown as DOMRectList;
  entry.scrollIntoView = () => assert.fail('scrollIntoView would move the page too');
  entry.focus = () => assert.fail('Focus stays where the person left it');
  box.scrollTop = 50;
  return box;
}

test('the list moves only as far as the current entry needs', () => {
  for (const [top, expected] of [[130, 100], [-30, 20], [0, 50], [80, 50]] as const) {
    const box = sidebar({ top });
    revealCurrent(box);
    assert.equal(box.scrollTop, expected, `entry at ${top}`);
  }
});

test('a hidden entry, a section drag or no current entry leave the list alone', () => {
  const none = sidebar({ top: 130 });
  none.querySelector('a')!.removeAttribute('aria-current');
  for (const box of [sidebar({ top: 130, height: 0 }), sidebar({ top: 130, dragging: true }), none]) {
    revealCurrent(box);
    assert.equal(box.scrollTop, 50);
  }
});
