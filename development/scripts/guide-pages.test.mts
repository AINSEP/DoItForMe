import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { DIFM_PANELS, customPanel, viewsPanel } from '@difm/contracts';
import { guidePageProblems, screenOf, screensWithoutGuide } from './guide-pages.ts';

const references = path.join(import.meta.dirname, '../../plugins/agent/difm-playbook/skills/difm-playbook/references');
const pages = readdirSync(references).map((file) => path.basename(file, '.json'));

test('every built-in screen has a guide page or a stated reason', () => {
  const routes = [...DIFM_PANELS, viewsPanel, customPanel].map((panel) => `route ${panel.path ?? '/' + panel.id}`);
  assert.deepEqual(guidePageProblems({ routes: [...routes, 'route /notes/:id'], pages }), []);
  for (const [screen, reason] of Object.entries(screensWithoutGuide)) assert.ok(reason.length > 20, screen);
});

test('Learning and Connectors pages carry both languages', () => {
  for (const id of ['learning', 'connectors']) {
    const page = JSON.parse(readFileSync(path.join(references, id + '.json'), 'utf8'));
    assert.equal(page.id, id);
    for (const text of [page.title, page.en, page.es]) assert.ok(typeof text === 'string' && text.trim());
    assert.notEqual(page.en, page.es);
  }
});

test('a new screen or a stale exemption is reported', () => {
  assert.deepEqual(guidePageProblems({ routes: ['route /added', 'route /files?all=1'], pages: ['folders'], exempt: {} }),
    ['Screen without a guide page: added']);
  assert.deepEqual(guidePageProblems({ routes: ['route /learning'], pages: ['learning'], exempt: { learning: 'x', gone: 'y' } }),
    ['Stale guide page exemption: learning', 'Stale guide page exemption: gone']);
});

test('addresses resolve to the screen that shows them', () => {
  assert.deepEqual(['route /', 'route /tasks-:type?task=:id', 'route /view-:id', 'route /sheets', 'route /pdfs/:id/sign'].map(screenOf),
    ['chat', 'tasks', 'views', 'library', 'pdfs']);
});
