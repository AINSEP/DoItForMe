import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findMissingDependencies } from './check-asar-deps.mjs';

test('reports the missing runtime dependency of a packaged workspace', () => {
  const desktop = {
    name: 'difm-desktop',
    dependencies: { '@difm/tasks': 'workspace:*', '@fullcalendar/core': '6.1.22' },
    devDependencies: { electron: '43.8.13' },
  };
  const tasks = {
    name: '@difm/tasks',
    dependencies: { '@fullcalendar/core': '6.1.22', fflate: '0.8.2', 'csv-parse': '7.0.3' },
  };
  const listing = [
    '/node_modules/@difm/tasks/package.json',
    '/node_modules/@difm/tasks/node_modules/csv-parse/package.json',
    '/node_modules/@fullcalendar/core/package.json',
    '/node_modules/unrelated/node_modules/fflate/package.json',
  ];

  assert.deepEqual(findMissingDependencies(listing, desktop, () => tasks), ['@difm/tasks → fflate']);
  listing.push('/node_modules/fflate/package.json');
  assert.deepEqual(findMissingDependencies(listing, desktop, () => tasks), []);
});
