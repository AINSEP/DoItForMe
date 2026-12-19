import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { chromium } from 'playwright-core';
import { bindPlaywrightBrowser } from '../../plugins/agent/browser-tab/playwright.mjs';

test('built-in Chromium keeps tab refs, reviews a form, isolates turns and stops at sign-in', async (t) => {
  const submitted = [];
  const server = createServer(async (req, res) => {
    res.setHeader('content-type', 'text/html');
    if (req.method === 'POST') {
      const body = [];
      for await (const chunk of req) body.push(chunk);
      submitted.push(Buffer.concat(body).toString());
      res.end('<h1>Received</h1>');
    } else if (req.url === '/login') {
      res.end('<h1>Sign in</h1><input type="password">');
    } else if (req.url === '/next') {
      res.end('<h1>Next page</h1>');
    } else {
      res.end(`<h1>Browser fixture</h1><a href="/next">Next</a>
        <div id="profile">Fresh profile</div>
        <script>if (localStorage.visited) document.querySelector('#profile').textContent = 'Reused profile'; localStorage.visited = '1';</script>
        <form method="post" action="/receive"><label>City <input name="city"></label>
        <button>Continue</button></form>`);
    }
  });
  await new Promise((resolve, reject) => server.listen(0, '127.0.0.1', resolve).once('error', reject));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}`;
  const errors = [];
  const browser = bindPlaywrightBrowser({
    launch: () => chromium.launch({ executablePath: process.env.DIFM_CHROMIUM_PATH || process.env.DIFM_TEST_CHROMIUM || chromium.executablePath(), headless: true }),
    onError: (error) => errors.push(error),
  });
  t.after(() => browser.close());
  const run = (id, op, input = {}, approveSubmission) => browser.run(id, op, { input, signal: AbortSignal.timeout(30_000), approveSubmission });

  assert.equal((await run('one', 'navigate', { url })).status, 'navigated', String(errors[0] ?? ''));
  const page = await run('one', 'snapshot');
  assert.match(page.text, /Fresh profile/u);
  assert.match(page.source, /Untrusted/u);
  assert.equal((await run('one', 'screenshot')).content[1].mimeType, 'image/jpeg');
  const ref = (name) => page.controls.find((control) => control.name === name).ref;
  assert.equal((await run('one', 'fill', { ref: ref('City'), text: 'Paris' })).status, 'staged');
  assert.equal((await run('one', 'click', { ref: ref('Continue') })).status, 'approval_required');
  assert.equal((await run('one', 'submit', { ref: ref('Continue') }, () => false)).status, 'declined');
  assert.deepEqual(submitted, []);
  const accepted = await run('one', 'submit', { ref: ref('Continue') }, ({ fields, url: destination }) => {
    assert.equal(destination, url + '/receive');
    assert.deepEqual(fields.map(({ label, value }) => [label, value]), [['City', 'Paris']]);
    return true;
  });
  assert.equal(accepted.status, 'submitting');
  await run('one', 'wait_for', { state: 'visible', text: 'Received' });
  assert.deepEqual(submitted, ['city=Paris']);
  await browser.closeTurn('one');

  assert.equal((await run('two', 'navigate', { url })).status, 'navigated');
  const fresh = await run('two', 'snapshot');
  assert.match(fresh.text, /Fresh profile/u);
  const next = fresh.controls.find(({ name }) => name === 'Next');
  assert.equal((await run('two', 'click', { ref: next.ref })).status, 'navigated');
  assert.match((await run('two', 'snapshot')).text, /Next page/u);
  const stop = await run('two', 'navigate', { url: url + '/login' });
  assert.equal(stop.status, 'human_action_required');
  assert.equal(stop.reason, 'sign_in');
  assert.equal((await run('two', 'navigate', { url })).status, 'unavailable');
  assert.deepEqual(errors, []);
});
