import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { journeys } from './sections.mjs';

const title = 'Moonpool desk opening';

async function dashboard(t, href) {
  const browser = await chromium.launch({ args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  const pages = {
    dashboard: '<h1>To-dos due today</h1><a href="' + href + '">' + title + '</a>' +
      '<h2>Schedule errors in the last 24 hours</h2><a href="/schedules">East Ramp weekly audit</a>',
    calendar: '<p>' + title + '</p>',
    schedules: '<p>The training desk did not return the lighting checklist</p>',
  };
  await page.route('**/*', (route) => {
    const id = new URL(route.request().url()).pathname.slice(1);
    return route.fulfill({ contentType: 'text/html', body: '<main>' + pages[id] + '</main>' });
  });
  const go = (id) => page.goto('https://example.test/' + id);
  await go('dashboard');
  const completed = [];
  const step = async (name, work) => { await work(); completed.push(name); };
  const run = () => journeys.dashboard({ page, go, step, calendar: () => [{ id: 'fixture', title }] });
  return { run, completed, page };
}

test('the dashboard check refuses an event that has the right label but points to another page', async (t) => {
  const { run, completed, page } = await dashboard(t, '/schedules');
  await assert.rejects(run(), { code: 'ERR_ASSERTION' });
  assert.deepEqual(completed, []);
  assert.equal(new URL(page.url()).pathname, '/dashboard');
});

test('a dashboard run checks both event navigation and the schedule error after returning', async (t) => {
  const { run, completed, page } = await dashboard(t, '/calendar');
  await run();
  assert.equal(completed.length, 2);
  assert.equal(new URL(page.url()).pathname, '/schedules');
});
