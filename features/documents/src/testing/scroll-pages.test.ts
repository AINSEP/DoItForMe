import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fieldGeometry, geometryChanged, pdfPoint } from '../react/pdf/field-geometry.js';
import { pdfScrollWindow } from '../react/pdf/scroll-pages.js';

test('continuous scrolling tracks mixed page heights and loads only the nearby pages', () => {
  const tops = [8, 1008, 1810, 2502, 3200, 4200, 4900];
  const heights = [992, 794, 684, 690, 992, 692, 690];
  const span = (page: number) => ({ top: tops[page - 1]!, height: heights[page - 1]! });
  const position = (top: number) => pdfScrollWindow({ count: 7, height: 500, total: 5800, top, span });
  assert.deepEqual(position(0), { current: 1, start: 1, end: 2 });
  assert.deepEqual(position(1810), { current: 3, start: 2, end: 4 });
  assert.deepEqual(position(4300), { current: 6, start: 5, end: 7 });
  assert.deepEqual(position(5300), { current: 7, start: 6, end: 7 });
});

test('move clamps the entire box to the page and preserves its size', () => {
  const field = { x: 0.25, y: 0.5, width: 0.25, height: 0.125 };
  assert.deepEqual(fieldGeometry(field, 'move', -1, 1), { ...field, x: 0, y: 0.875 });
  assert.deepEqual(fieldGeometry(field, 'move', 0.125, -0.125), { ...field, x: 0.375, y: 0.375 });
  assert.equal(geometryChanged(field, fieldGeometry(field, 'move', 0, 0)), false);
});

test('resize anchors the top left and respects minimum size and page edge', () => {
  const field = { x: 0.25, y: 0.5, width: 0.25, height: 0.125 };
  assert.deepEqual(fieldGeometry(field, 'resize', 0.125, -0.0625), { ...field, width: 0.375, height: 0.0625 });
  assert.deepEqual(fieldGeometry(field, 'resize', -1, 1), { ...field, width: 0.01, height: 0.5 });
  assert.equal(geometryChanged(field, fieldGeometry(field, 'resize', 0.001, 0)), true);
});

test('pointer coordinates use the visible page box at 200% zoom, including horizontal scrolling', () => {
  assert.deepEqual(pdfPoint({ left: -300, top: 100, width: 1200, height: 1600 }, 0, 900), { x: 0.25, y: 0.5 });
});
