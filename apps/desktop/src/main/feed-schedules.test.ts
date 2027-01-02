import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { test, type TestContext } from 'node:test';
import { migrateScheduler } from '@difm/scheduler/sqlite';
import type { DesktopScheduleInput } from '@difm/contracts';
import { createDesktopSchedules } from '@difm/tasks/adapters';
import { migrateAppStorage } from './app-storage-migrations.ts';

type Ports = Parameters<typeof createDesktopSchedules>[0];
type Page = { body: string; contentType?: string };
type Post = { id: string; title?: string; text?: string };

const address = 'https://example.org/feed.xml';
const schedule = (job: DesktopScheduleInput['job']): DesktopScheduleInput => ({
  name: 'Posts', timing: { kind: 'hourly', minute: 0 }, timezone: 'UTC', enabled: true, catchUp: true,
  delivery: { kind: 'desktop' }, limits: { timeMs: 60_000, tokens: job.kind === 'agent' ? 6144 : 0, costMicros: 0 }, job,
});
const editorWatch = schedule({ kind: 'model-free', handler: 'watch-url', input: { url: address, format: 'feed' } });
const watchesPage = schedule({ kind: 'model-free', handler: 'watch-feed', input: { url: address, everyMinutes: 60 } });
const promptWatch = schedule({ kind: 'agent', handler: 'run-prompt',
  input: { engine: 'codex', prompt: 'Summarize', watch: { url: address, format: 'feed' } } });

const rss = (...posts: Post[]): Page => ({ contentType: 'application/rss+xml', body: `<rss><channel>${posts.map(({ id, title = `Title ${id}`, text = `Text ${id}` }) =>
  `<item><guid>${id}</guid><title>${title}</title><link>https://example.org/${id}</link><description>${text}</description></item>`).join('')}</channel></rss>` });
const jsonFeed = (...ids: string[]): Page => ({ contentType: 'application/feed+json', body: JSON.stringify({
  version: 'https://jsonfeed.org/version/1.1', items: ids.map((id) => ({ id, title: `Title ${id}`, url: `https://example.org/${id}` })) }) });

async function fixture(context: TestContext, input = editorWatch) {
  const db = new DatabaseSync(':memory:');
  migrateScheduler({ db });
  await migrateAppStorage({ db, file: ':memory:' });
  const pages = new Map<string, Page>();
  const requests: { url: string; headers?: Record<string, string> }[] = [];
  const delivered: { text?: string; posts?: unknown }[] = [];
  const prompts: string[] = [];
  const schedules = createDesktopSchedules({
    db, changed: () => {}, historyReady: Promise.resolve(), engines: () => [{ id: 'codex', name: 'Codex' }], deliveryTargets: () => [],
    packages: { list: () => [] }, tasks: {}, call: async () => assert.fail('No plugin call'),
    readWeb: async ({ url, headers }: { url: string; headers?: Record<string, string> }) => {
      requests.push({ url, headers });
      const page = pages.get(url) ?? assert.fail(url);
      return { url, text: page.body, contentType: page.contentType ?? 'text/html', observedAt: '' };
    },
    chats: { pinning: { list: () => [], setPinned: () => true } },
    trash: { live: '1', register: () => {}, importDeleted: () => {}, move: () => {} },
    createDelivery: () => ({ status: () => undefined, record: ({ text, posts }: { text?: string; posts?: unknown }) => { delivered.push({ text, posts }); } }),
    runEngine: async ({ prompt }: { prompt: string }) => { prompts.push(prompt); return 'Done'; },
  } as unknown as Ports);
  context.after(async () => { await schedules.close(); db.close(); });
  const { id } = schedules.save({ input });
  const check = async (page: Page, trigger: 'scheduled' | 'manual' = 'scheduled') => {
    pages.set(address, page);
    if (trigger === 'manual') schedules.runNow({ id });
    else {
      db.prepare('UPDATE scheduler_schedules SET next_at = ? WHERE id = ?').run(Date.now() - 1, id);
      schedules.resume();
      await new Promise((resolve) => { setTimeout(resolve, 20); });
    }
    await schedules.waitForRun({ id });
    const [run] = schedules.history({ id, limit: 1 });
    assert.equal(run?.status, 'succeeded', run?.summary);
    return { summary: run.summary, ...delivered.at(-1) };
  };
  return { db, id, schedules, pages, requests, prompts, check };
}

/** What the app stored for a schedule editor feed before both kinds of feed watch shared one reader. */
function savedBefore({ db, id }: Awaited<ReturnType<typeof fixture>>, ...posts: string[]) {
  const snapshot = posts.map((post) => ({ key: createHash('sha256').update(post).digest('hex'), text: `Title ${post}` }));
  db.prepare("INSERT INTO scheduler_watch_snapshot VALUES (?, ?, 'feed', ?)").run(id, address, JSON.stringify(snapshot));
}

test('a schedule editor feed watch asks for a feed and reads JSON Feed', async (context) => {
  const { check, requests } = await fixture(context);
  assert.equal((await check(jsonFeed('a'))).summary, 'Watch baseline saved.');
  const { text, posts } = await check(jsonFeed('b', 'a'));
  assert.equal(text, 'Title b\nhttps://example.org/b');
  assert.deepEqual(posts, [{ title: 'Title b', url: 'https://example.org/b' }]);
  assert.match(requests[0]?.headers?.['Accept'] ?? '', /application\/rss\+xml/u);
});

test('a schedule editor feed watch finds the feed a web page advertises', async (context) => {
  const { check, pages } = await fixture(context);
  const page = { body: '<html><head><link rel="alternate" type="application/rss+xml" href="/posts.xml"></head></html>' };
  pages.set('https://example.org/posts.xml', rss({ id: 'a' }));
  await check(page);
  pages.set('https://example.org/posts.xml', rss({ id: 'b' }, { id: 'a' }));
  assert.match((await check(page)).text ?? '', /^Title b\n/u);
});

test('posts that drop off a feed are silent and stay seen when they return', async (context) => {
  const { check } = await fixture(context);
  await check(rss({ id: 'b' }, { id: 'a' }));
  assert.deepEqual(await check(rss({ id: 'b' })), { summary: 'No new entries or changes.', text: '', posts: [] });
  assert.equal((await check(rss({ id: 'b' }, { id: 'a' }))).text, '');
});

test('an edited post is still reported as an update', async (context) => {
  const { check } = await fixture(context);
  await check(rss({ id: 'a' }));
  const { text } = await check(rss({ id: 'a', text: 'Corrected' }));
  assert.equal(text, 'Updated: Title a\nhttps://example.org/a\nCorrected');
  assert.equal((await check(rss({ id: 'a', text: 'Corrected' }))).text, '');
  assert.match((await check(rss({ id: 'a', text: 'Corrected again' }))).text ?? '', /^Updated: .*\nCorrected again$/su);
});

test('a feed that changes at every check does not fill the database', async (context) => {
  const { check, db } = await fixture(context);
  const rows = () => ['snapshot', 'seen'].map((name) => db.prepare(`SELECT count(*) AS count FROM scheduler_watch_${name}`).get()?.['count']);
  await check(rss({ id: 'a', text: '1 comment' }));
  const before = rows();
  for (const count of [2, 3, 4]) await check(rss({ id: 'a', text: `${count} comments` }));
  assert.deepEqual(rows(), before);
});

for (const trigger of ['scheduled', 'manual'] as const) {
  test(`the first ${trigger} check of a feed saved before the update reports only newer posts`, async (context) => {
    const saved = await fixture(context);
    savedBefore(saved, 'b', 'a');
    const { text } = await saved.check(rss({ id: 'c' }, { id: 'b', text: 'Other text' }, { id: 'a' }), trigger);
    assert.equal(text, 'Title c\nhttps://example.org/c\nText c');
    assert.equal((await saved.check(rss({ id: 'c' }, { id: 'a' }), trigger)).text, '');
  });

  test(`the first ${trigger} check of a feed that never ran is silent`, async (context) => {
    const { check } = await fixture(context);
    assert.deepEqual(await check(rss({ id: 'b' }, { id: 'a' }), trigger), { summary: 'Watch baseline saved.', text: '', posts: [] });
  });
}

test('a watch changed between its two saved kinds keeps the posts it has seen', async (context) => {
  const { check, schedules, id } = await fixture(context, watchesPage);
  await check(rss({ id: 'a' }));
  schedules.save({ id, input: editorWatch });
  assert.equal((await check(rss({ id: 'a' }))).text, '');
  schedules.save({ id, input: watchesPage });
  const { text, posts } = await check(rss({ id: 'b' }, { id: 'a' }));
  assert.equal(text, 'Title b\nhttps://example.org/b');
  assert.deepEqual(posts, [{ title: 'Title b', url: 'https://example.org/b' }]);
});

test('a prompt that waits for a feed gets the new posts with their text, and no removed ones', async (context) => {
  const saved = await fixture(context, promptWatch);
  savedBefore(saved, 'a');
  await saved.check(rss({ id: 'b', text: 'Details' }));
  assert.equal(saved.prompts.length, 1);
  assert.match(saved.prompts[0]!, /Title b.*Details/u);
  assert.doesNotMatch(saved.prompts[0]!, /Title a/u);
  assert.equal((await saved.check(rss({ id: 'b', text: 'Details' }))).summary, 'No new entries or changes.');
  assert.equal(saved.prompts.length, 1);
});
