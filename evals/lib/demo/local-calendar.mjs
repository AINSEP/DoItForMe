import assert from 'node:assert/strict';
import { routeHashWithRecordIds } from '../route-slugs.mjs';
import { routeOfUrl } from '../route-url.mjs';

export const routeHash = (page) => routeOfUrl(page.url());
export const routeParams = (page, dataDir) => new URLSearchParams(routeHashWithRecordIds(dataDir, routeHash(page)).split('?')[1]);

// This matches the local Calendar details and local SQL row. The Google fixture is never involved.
export async function localCalendarDetail({ page, dataDir, row, start, end, timeZone, location, date = '2026-12-09' }) {
  assert.equal(row.deleted, 0);
  assert.equal(row.all_day, 0);
  assert.equal(row.time_zone, timeZone);
  assert.equal(Date.parse(row.start), Date.parse(start), 'exact stored start instant');
  assert.equal(Date.parse(row.end), Date.parse(end), 'exact stored end instant');
  assert.match(routeHash(page), /^\/calendar\?/u);
  const params = routeParams(page, dataDir);
  assert.equal(params.get('event')?.replace(/^event:/u, ''), row.id);
  assert.equal(params.get('date'), date);
  const panel = page.locator('.difm-calendar-details').filter({ has: page.getByRole('heading', { name: row.title, exact: true }) });
  await panel.waitFor({ state: 'visible', timeout: 8_000 });
  const format = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short', timeZone });
  const expectedStart = format.format(new Date(start));
  const expectedEnd = 'End · ' + format.format(new Date(end));
  const normalize = (text) => text.replace(/\s+/gu, ' ').trim();
  const paragraphs = (await panel.locator('p').allInnerTexts()).map(normalize);
  assert.equal(paragraphs[0], normalize(expectedStart), 'rendered Calendar start');
  assert.ok(paragraphs.includes(normalize(expectedEnd)), 'rendered Calendar end');
  if (location) assert.ok(paragraphs.includes(location) && row.location === location, 'exact rendered and stored location');
  return { id: row.id, start: row.start, end: row.end, rendered: paragraphs, route: routeHash(page) };
}
