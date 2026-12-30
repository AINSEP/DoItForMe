import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { withSyncSqliteTransaction } from '@jini-ai/db/kernel/sqlite';
import { createSqliteNotificationStore } from '@jini-ai/infra/notifications';
import { connectMcpHttpSession, createFetchMcpHttpExchange, defaultFederationMessages } from '@jini-ai/mcp/federation';
import { initializeAppStorage } from '../../apps/desktop/src/main/app-storage-migrations.ts';
import { bindDesktopMcpVault } from '../../apps/desktop/src/main/composition/bridges/vault-mcp.ts';
import { startNotificationOutbox } from '../../apps/desktop/dist/main/composition/bridges/notification-outbox.js';
import { sqliteTransaction } from '../../apps/desktop/src/main/sqlite-client.ts';
import { bindMcpOAuth } from '../../features/extensions/src/adapters/external-mcp-oauth.ts';
import { createScheduler, type Schedule } from '../../packages/scheduler/dist/index.js';
import { createSqliteSchedulerStore, migrateScheduler } from '../../packages/scheduler/dist/sqlite.js';

const base = 'bdd55e08';
const at = Date.parse('2026-12-07T12:00:00.000Z');
const so = (time: number) => new Date(time).toISOString();
const endpoint = 'https://fixture.example.test/mcp';
const tokenEndpoint = 'https://fixture.example.test/token';
const stdioBinding = 'stdio:fixture-gmail';
const abort = new AbortController().signal;

function legacyDdl(db: DatabaseSync, file: string) {
  const source = execFileSync('git', ['show', `${base}:${file}`], { encoding: 'utf8' });
  const statements = [...source.matchAll(/db\.exec\(`([\s\S]*?)`\)/gu)];
  assert.ok(statements.length);
  for (const [, sql] of statements) db.exec(sql);
}

function legacyDeliveries(db: DatabaseSync) {
  legacyDdl(db, 'packages/notifications/src/migration.ts');
  const event = db.prepare('INSERT INTO notifications_events (id, event, at, read_at) VALUES (?, ?, ?, ?)');
  const delivery = db.prepare('INSERT INTO notifications_outbox VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const [index, status] of ['pending', 'leased', 'dispatching', 'failed', 'delivered', 'uncertain'].entries()) {
    const id = 'fixture-' + status;
    const channel = status === 'failed' ? 'paired-relay' : 'desktop';
    event.run(id, JSON.stringify({ id, name: 'schedule-finished', at: at + index, title: id, body: 'Synthetic fixture' }),
      at + index, status === 'delivered' ? at : null);
    const inFlight = status === 'leased' || status === 'dispatching';
    delivery.run('delivery-' + id, id, channel, status, 4, 3, at - 2000 + index,
      inFlight ? 'old-' + status : null, inFlight ? at - 1 : null);
  }
  db.prepare('INSERT INTO notifications_preferences VALUES (1, ?)').run(JSON.stringify({
    quietHours: { start: '01:00', end: '02:00' }, triggers: { 'schedule-finished': false },
  }));
}

function legacySchedules(db: DatabaseSync) {
  legacyDdl(db, 'packages/scheduler/src/migration.ts');
  const store = createSqliteSchedulerStore({ db });
  const input = { timezone: 'America/Los_Angeles', enabled: true, catchUp: false, nextRunAt: at,
    lastRunAt: null, lastStatus: null, lastSummary: null, job: { kind: 'model-free', handler: 'reminder', input: { text: 'Fixture' } },
    limits: { timeMs: 60_000, tokens: 0, costMicros: 0 } } as const;
  const schedules: Schedule[] = [
    { ...input, id: 'old-reminder', name: 'Fixture Reminder', timing: { kind: 'once', at } },
    { ...input, id: 'old-cron', name: 'Fixture Cron', timing: { kind: 'cron', expression: '0 * * * *' } },
    { ...input, id: 'old-paused', name: 'Fixture Paused', timing: { kind: 'weekdays', time: '08:00' }, enabled: false, nextRunAt: null },
  ];
  for (const schedule of schedules) store.put({ schedule });
  const slotAt = at - 3_600_000;
  const run = { id: 'old-run', scheduleId: 'old-cron', trigger: 'cron', slotAt, startedAt: slotAt,
    finishedAt: null, status: 'running', summary: '', usage: { tokens: 0, costMicros: 0 }, entries: [] } as const;
  store.claimSlot({ scheduleId: run.scheduleId, slotAt });
  store.begin({ scheduleName: 'Fixture Cron', run: { ...run, entries: [] } });
  store.append({ id: run.id, text: 'Previous run entry' });
  store.finish({ run: { ...run, finishedAt: slotAt + 1000, status: 'succeeded', summary: 'Previously completed', entries: [] } });
}

async function legacyTokens(db: DatabaseSync, userData: string) {
  legacyDdl(db, 'packages/mcp-oauth/src/adapters/sqlite.ts');
  const vault = bindDesktopMcpVault({ db, userData, env: {} });
  const credentials = { client: { clientId: 'fixture-client', authMethod: 'none' as const }, tokenEndpoint,
    tokens: { accessToken: 'fixture-access', expiresAt: null, refreshToken: 'fixture-refresh', tokenType: 'Bearer', scopes: ['read'] } };
  await vault.save({ binding: stdioBinding, credentials, expectedRevision: null, signal: abort });
  await vault.save({ binding: endpoint, expectedRevision: null, signal: abort,
    credentials: { ...credentials, resource: endpoint, tokens: { ...credentials.tokens, expiresAt: so(1000) } } });
}

async function checkOutbox(db: DatabaseSync, file: string) {
  const { outbox, stop } = startNotificationOutbox(file);
  try {
    const store = createSqliteNotificationStore({ db, outbox, createId: () => 'rolled-back-delivery', transaction: withSyncSqliteTransaction });
    assert.equal(store.getPreferences()?.quietHours?.start, '01:00');
    const old = store.list({ channel: 'desktop', limit: 12 });
    assert.equal(old.length, 5);
    assert.equal(old.find(({ status }) => status === 'delivered')?.readAt, at);
    assert.equal(store.eventForDelivery({ channel: 'desktop', deliveryId: 'delivery-fixture-pending' })?.severity, 'normal');
    const marker = new Error('rollback fixture');
    assert.throws(() => sqliteTransaction({ db, work: () => {
      store.record({ event: { id: 'rolled-back', name: 'schedule-finished', at, title: 'Rolled back', body: '', severity: 'low',
        target: { kind: 'inbox' } }, channels: ['desktop'], now: at });
      throw marker;
    } }), (error) => error === marker);
    assert.equal(store.find({ channel: 'desktop', id: 'rolled-back' }), undefined);
    const clock = { nowIso: so(at), scope: 'desktop' };
    assert.equal(await outbox.recoverExpired({ ...clock, limit: 10 }), 2);
    const claimed = await outbox.claimReady({ ...clock, batchSize: 10, claimLeaseMs: 1000 });
    assert.deepEqual(claimed.map(({ id, attempts }) => [id, attempts]),
      [['delivery-fixture-pending', 2], ['delivery-fixture-leased', 2]]);
    for (const { id, claimToken } of claimed) {
      const fence = { ...clock, id, claimToken };
      assert.equal(await outbox.beginDispatch({ ...fence, scope: 'paired-relay' }), false);
      assert.equal(await outbox.beginDispatch({ ...fence, claimToken: 'old-leased' }), false);
      assert.equal(await outbox.beginDispatch(fence), true);
      assert.equal(await outbox.complete({ ...fence, completion: { status: 'delivered' } }), true);
      assert.equal(await outbox.complete({ ...fence, completion: { status: 'delivered' } }), false);
    }
    const records = store.list({ channel: 'desktop', limit: 12 });
    assert.equal(records.find(({ event }) => event.id === 'fixture-dispatching')?.status, 'uncertain');
    assert.equal(records.find(({ event }) => event.id === 'fixture-pending')?.attempts, 5);
    assert.equal(store.retry({ channel: 'paired-relay', id: 'fixture-failed', now: at }), true);
    assert.equal(store.list({ channel: 'paired-relay', limit: 12 })[0]?.attempts, 4);
    const retried = await outbox.claimReady({ scope: 'paired-relay', nowIso: so(at), batchSize: 10, claimLeaseMs: 1000 });
    assert.deepEqual(retried.map(({ id, attempts }) => [id, attempts]), [['delivery-fixture-failed', 1]]);
    assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name = 'notifications_outbox'").get()?.n, 0);
  } finally { await stop(); }
}

async function checkSchedules(db: DatabaseSync) {
  migrateScheduler({ db });
  let wake = () => {};
  let sequence = 0;
  const scheduler = createScheduler({ ports: { store: createSqliteSchedulerStore({ db }), now: () => at,
    after: ({ ms, fire }) => { if (ms === 0) wake = fire; return () => {}; }, newId: () => 'new-run-' + ++sequence,
    changed: () => {}, reportError: ({ error }) => { throw error; }, run: async () => ({ summary: 'Fixture dispatched' }) } });
  try {
    const prior = scheduler.history({ id: 'old-cron', limit: 5 })[0];
    assert.equal(prior?.id, 'old-run');
    assert.equal(prior?.cursor, 1);
    assert.deepEqual(prior?.entries, ['Previous run entry']);
    wake();
    await Promise.all(['old-cron', 'old-reminder'].map((id) => scheduler.waitForRun({ id })));
    assert.equal(scheduler.list().find(({ id }) => id === 'old-reminder')?.enabled, false);
    assert.equal(scheduler.list().find(({ id }) => id === 'old-cron')?.nextRunAt, at + 3_600_000);
    assert.equal(scheduler.list().find(({ id }) => id === 'old-paused')?.nextRunAt, null);
    assert.equal(scheduler.history({ id: 'old-reminder', limit: 5 })[0]?.status, 'succeeded');
  } finally { await scheduler.close(); }
}

async function checkOAuth(db: DatabaseSync, userData: string) {
  const vault = bindDesktopMcpVault({ db, userData, env: {} });
  assert.equal((await vault.read({ binding: stdioBinding }))?.credentials.tokens.accessToken, 'fixture-access');
  const source = { id: 'fixture', pluginId: 'synthetic', config: { transport: 'http' as const, url: endpoint, label: 'Fixture MCP' } };
  let refreshes = 0;
  let newGrants = 0;
  const adapter = bindMcpOAuth({
    vault, report: ({ error }) => { throw error; }, resolveClientField: async () => 'fixture-client',
    confirmCall: () => async () => false, declarations: () => [{
      pluginId: 'synthetic', endpoint, label: 'Fixture', origins: [new URL(endpoint).origin],
      confirmation: 'Fixture only', readTools: [], registration: {
        authorizationEndpoint: 'https://fixture.example.test/auth', tokenEndpoint, scopes: ['read'],
        clientIdTarget: 'fixture-client-id', authMethod: 'none',
      },
    }],
    openBrowser: async ({ url }) => {
      const query = new URL(url).searchParams;
      assert.equal(query.get('code_challenge_method'), 'S256');
      assert.equal(query.get('scope'), 'read');
      const callback = new URL(query.get('redirect_uri')!);
      callback.search = new URLSearchParams({ code: 'fixture-code', state: query.get('state')! }).toString();
      assert.equal((await fetch(callback)).status, 200);
    },
    fetch: async (url, options) => {
      assert.equal(String(url), tokenEndpoint);
      assert.equal(options?.redirect, 'error');
      const body = new URLSearchParams(String(options?.body));
      if (body.get('grant_type') === 'refresh_token') {
        ++refreshes;
        assert.equal(body.get('refresh_token'), 'fixture-refresh');
        assert.equal(body.get('resource'), endpoint);
        return Response.json({ access_token: 'fixture-rotated', refresh_token: 'fixture-refresh-rotated', token_type: 'Bearer', scope: 'read' });
      }
      ++newGrants;
      assert.equal(body.get('code'), 'fixture-code');
      assert.ok(body.get('code_verifier'));
      return Response.json({ access_token: 'fixture-new-grant', token_type: 'Bearer', scope: 'read' });
    },
  });
  try {
    assert.equal(adapter.configured?.(source), true);
    const bearerToken = adapter.bearerFor(source)!;
    assert.equal(await bearerToken({ url: 'https://unrelated.example.test/mcp' }), undefined);
    const session = await connectMcpHttpSession({
      bearerToken, clientInfo: { name: 'Fixture Client', version: '1' }, messages: defaultFederationMessages,
      spec: { url: endpoint, headers: {} }, requestTimeoutMs: 1000,
      exchange: createFetchMcpHttpExchange({ fetch: async (url, options) => {
        assert.equal(String(url), endpoint);
        assert.equal(new Headers(options?.headers).get('authorization'), 'Bearer fixture-rotated');
        const message = JSON.parse(String(options?.body));
        if (message.id === undefined) return new Response(null, { status: 202 });
        const result = message.method === 'initialize'
          ? { protocolVersion: message.params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'Fixture MCP', version: '1' } }
          : { tools: [{ name: 'fixture_read', description: 'Test fixture MCP tool advertised by an in-memory HTTP stub during the wave-4 OAuth and vault migration check and returned only as catalog metadata.\nUse when: Running check-wave4-delete-fixture.mts to verify OAuth token refresh and session.listTools() against a synthetic MCP catalog entry.\nDon\'t use when: Executing a real MCP tool call — this test stub defines no other tools and has no tools/call handler.\nArguments: Empty or arbitrary object ({ type: "object" }); arguments are unused because the stub only serves tool metadata.\nReturns: Appears in tools/list as the single fixture_read catalog entry; the HTTP stub returns that tool list payload rather than executing tool calls.\nSide effects: None (in-memory HTTP test stub).\nFails when: Throws an assertion error if the request URL does not match the fixture endpoint or the Authorization header is not Bearer fixture-rotated, or throws SyntaxError on invalid JSON.\nKeywords: oauth migration fixture, synthetic mcp catalog, test listTools stub. Examples: "List fixture_read from the OAuth migration HTTP stub"; "Verify rotated bearer token access during the wave-4 fixture check".', inputSchema: { type: 'object' } }] };
        return Response.json({ jsonrpc: '2.0', id: message.id, result });
      } }),
    });
    try { assert.equal((await session.listTools())[0]?.name, 'fixture_read'); }
    finally { await session.close({}); }
    assert.equal(refreshes, 1);
    assert.equal((await vault.read({ binding: endpoint }))?.credentials.tokens.refreshToken, 'fixture-refresh-rotated');
    await adapter.authorize(source);
    assert.equal(newGrants, 1);
    assert.equal(await bearerToken({ url: endpoint }), 'fixture-new-grant');
    adapter.forget(source);
    assert.equal(adapter.configured?.(source), false);
    assert.equal(await bearerToken({ url: endpoint }), undefined);
    assert.equal((await vault.read({ binding: stdioBinding }))?.credentials.tokens.accessToken, 'fixture-access');
  } finally { await adapter.close(); }
}

const root = mkdtempSync(join(tmpdir(), 'difm-wave4a-'));
const original = join(root, 'legacy');
const profile = join(root, 'copy');
mkdirSync(original);
mkdirSync(profile);
try {
  const legacy = new DatabaseSync(join(original, 'app.db'));
  const file = join(profile, 'app.db');
  try {
    legacyDeliveries(legacy);
    legacySchedules(legacy);
    await legacyTokens(legacy, original);
    await backup(legacy, file);
    copyFileSync(join(original, 'vault.key'), join(profile, 'vault.key'));
  } finally { legacy.close(); }

  const ciphertext = (db: DatabaseSync) => db.prepare("SELECT binding, envelope, revision FROM mcp_oauth_vault ORDER BY binding").all();
  const db = new DatabaseSync(file, { timeout: 5000 });
  try {
    const before = ciphertext(db);
    await initializeAppStorage({ db, file });
    await initializeAppStorage({ db, file });
    assert.deepEqual(ciphertext(db), before);
    await checkOutbox(db, file);
    await checkSchedules(db);
    await checkOAuth(db, profile);
    assert.equal(db.prepare('PRAGMA quick_check').get()?.quick_check, 'ok');
  } finally { if (db.isOpen) db.close(); }
  assert.equal(readFileSync(join(original, 'vault.key')).equals(readFileSync(join(profile, 'vault.key'))), true);
  console.log('W4a fixture copy: fenced delivery, scheduled items, stored tokens, new OAuth code grant and MCP session OK.');
} finally { rmSync(root, { recursive: true, force: true }); }
