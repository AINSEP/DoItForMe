import { deepStrictEqual, equal } from 'node:assert/strict';
import { test } from 'node:test';
import { boardRows, clampPlace, dragPlace, freePlace, keyPlace } from '../react/playground/canvas-grid.ts';

test('canvas drags snap to whole cells, stay on the board, and slide off other cards', () => {
  const cell = { width: 40, height: 40 };
  const start = { x: 2, y: 1, w: 12, h: 8 };
  deepStrictEqual(dragPlace(start, { dx: 61, dy: -19 }, 'move', cell, 24), { x: 4, y: 1, w: 12, h: 8 });
  deepStrictEqual(dragPlace(start, { dx: 2000, dy: -400 }, 'move', cell, 24), { x: 12, y: 0, w: 12, h: 8 });
  deepStrictEqual(dragPlace(start, { dx: -900, dy: 900 }, 'resize', cell, 24), { x: 2, y: 1, w: 4, h: 16 });
  deepStrictEqual(clampPlace({ x: 30, y: -2, w: 40, h: 1 }, 24), { x: 0, y: 0, w: 24, h: 3 });
  deepStrictEqual(keyPlace(start, 'ArrowRight', false, 24), { ...start, x: 3 });
  deepStrictEqual(keyPlace(start, 'ArrowDown', true, 24), { ...start, h: 9 });
  equal(keyPlace(start, 'Enter', false, 24), undefined);
  const others = [{ x: 0, y: 0, w: 12, h: 8 }, { x: 0, y: 8, w: 6, h: 4 }];
  deepStrictEqual(freePlace({ x: 4, y: 2, w: 8, h: 6 }, others), { x: 4, y: 12, w: 8, h: 6 });
  deepStrictEqual(freePlace({ x: 12, y: 2, w: 8, h: 6 }, others), { x: 12, y: 2, w: 8, h: 6 });
  equal(boardRows([{ x: 0, y: 10, w: 4, h: 6 }]), 20);
});
