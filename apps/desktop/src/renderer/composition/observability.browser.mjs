import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';
import { createDiagnostics } from '../../main/composition/diagnostics/index.ts';
import { bindObservabilityHttp } from '../../web-host/observability-http.ts';

test('one stored occurrence per uncaught exception and promise rejection', { timeout: 30000 }, async (t) => {
  const userData = await mkdtemp(join(tmpdir(), 'renderer-errors-'));
  t.after(() => rm(userData, { recursive: true, force: true }));
  const diagnostics = await createDiagnostics({ userData, version: 'test', role: 'site-server' });
  t.after(() => diagnostics.closeTraces());
  const bundle = await build({ entryPoints: [join(import.meta.dirname, 'observability-transport.ts')],
    bundle: true, write: false, globalName: 'workspace', format: 'iife' });
  const server = createServer((req, res) => {
    if (req.method === 'POST') return void diagnostics.dispatch('http.observability', () => ingest({ req, res }));
    res.setHeader('Content-Type', 'text/html');
    res.end('<!doctype html><title>Errors</title>');
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const sandboxOrigin = 'http://127.0.0.1:' + server.address().port;
  const ingest = bindObservabilityHttp(diagnostics, { sandboxOrigin, observability: () => true });
  const browser = await chromium.launch({ executablePath: process.env['CHROMIUM_PATH'], args: ['--mute-audio'] });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(sandboxOrigin);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const errors = [];
  const observed = new Promise(resolve => page.on('pageerror', error => {
    errors.push(error.message);
    if (errors.length === 2) resolve();
  }));
  const sent = page.waitForResponse(response => response.request().method() === 'POST');
  await page.evaluate(() => {
    window.workspace.recordWorkspacePage();
    setTimeout(() => { throw new Error('Fixture exception'); });
    void Promise.reject(new Error('Fixture rejection'));
  });
  await observed;
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  assert.ok((await sent).ok());
  await page.waitForLoadState('networkidle');
  const { reader } = diagnostics.localObservability;
  const groups = await reader.readErrorGroups({});
  const occurrences = await Promise.all(groups.rows.map(({ groupId }) => reader.readErrorOccurrences({ groupId })));
  assert.deepEqual(occurrences.flatMap(({ rows }) => rows.map(row => row.message)).sort(),
    ['Fixture exception', 'Fixture rejection']);
  for (const { rows } of occurrences) {
    for (const row of rows) {
      assert.equal(JSON.parse(row.attributes)['page.route'], '/workspace');
      assert.match(row.stack, /at /u);
      assert.ok(row.traceId, row.operation);
      const { spans } = await reader.readTraceSpans({ traceId: row.traceId });
      assert.ok(spans.some(span => span.spanId === row.spanId && span.failed));
    }
  }
});
