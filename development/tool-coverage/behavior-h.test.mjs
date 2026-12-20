import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before } from 'node:test';
import { createFixture } from './fixture.mjs';
import { credential, telegramFixture } from './fixture-telegram.mjs';
import { coverageTests } from './record.mjs';

const directory = process.env.DIFM_COVERAGE_EVIDENCE;
let fixture;
let server;
let url;
const posts = [];
const telegram = telegramFixture();
const test = coverageTests(directory, () => fixture?.page);
const title = 'Harbor workshop';
const page = `<!doctype html>
  <title>${title}</title><h1>${title}</h1>
  <form method="post" action="/receipt">
    <label>Workshop name <input name="workshop" required></label>
    <label>Session <select name="session"><option value="am">Morning</option><option value="pm">Afternoon</option></select></label>
    <label><input type="checkbox" name="materials" value="yes"> Include materials</label>
    <button>Submit form</button>
  </form>
  <table aria-label="Workshop schedule"><tr><th>Session</th><th>Seats</th></tr><tr><td>Morning</td><td>4</td></tr></table>
  <div style="height:2400px"></div><p id="footer" hidden>Harbor footer reached</p>
  <script>
    addEventListener('scroll', () => { document.querySelector('#footer').hidden = scrollY < 500; });
  </script>`;

async function serve(request, response) {
  if (request.url.startsWith('/bot')) {
    try {
      response.setHeader('Content-Type', 'application/json');
      response.end(await telegram.respond(request));
    } catch (error) {
      response.writeHead(400).end(JSON.stringify({ ok: false, error: error.message }));
    }
    return;
  }
  response.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (request.method === 'POST' && request.url === '/receipt') {
    request.setEncoding('utf8');
    let body = '';
    for await (const chunk of request) body += chunk;
    posts.push(Object.fromEntries(new URLSearchParams(body)));
    response.end('<title>Workshop receipt</title><h1>Workshop entry received</h1>');
    return;
  }
  response.end(page);
}

before(async () => {
  server = createServer(serve).listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  url = origin + '/workshop';
  fixture = await createFixture(directory, 'browser-and-task', { withCompanion: false, builtInBrowser: true });
});

after(async () => {
  try { await fixture?.close(); }
  finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
  }
});

const invoke = ({ call }) => (toolId, input = {}) => call('execute_delegated_tool', { toolId, input });
const open = (call) => call('tab.navigate', { url });
const control = async (call, name) => {
  const { controls } = await call('tab.snapshot');
  const item = controls.find((item) => item.name === name);
  assert(item, 'Missing browser control ' + name);
  return item;
};

const browserTest = (id, description, verify) => test(description, [id], () => fixture.turn(async (turn) => {
  const call = invoke(turn);
  assert.equal((await call('browser.control_status')).provider, 'playwright');
  await verify(call, turn);
}));

browserTest('tab.navigate', 'Navigate to the loopback workshop and receive its HTTP status', async (call) => {
  assert.deepEqual(await open(call), { status: 'navigated', url, httpStatus: 200 });
});

browserTest('tab.snapshot', 'Read the workshop title, text and labeled form controls', async (call) => {
  await open(call);
  const snapshot = await call('tab.snapshot');
  assert.equal(snapshot.url, url);
  assert.equal(snapshot.title, title);
  assert.match(snapshot.text, /Harbor workshop/u);
  const field = snapshot.controls.find(({ name }) => name === 'Workshop name');
  assert.equal(field.role, 'text');
  assert.equal(field.enabled, true);
  assert.match(field.ref, /^r[0-9a-f]{8}-\d+$/u);
});

browserTest('tab.click', 'Toggle the materials checkbox and read its changed state', async (call) => {
  await open(call);
  const before = await control(call, 'Include materials');
  assert.equal(before.checked, false);
  assert.deepEqual(await call('tab.click', { ref: before.ref }), { status: 'staged', ref: before.ref });
  assert.equal((await control(call, 'Include materials')).checked, true);
});

browserTest('tab.fill', 'Stage a workshop name and receive the exact field receipt', async (call) => {
  await open(call);
  const { ref } = await control(call, 'Workshop name');
  assert.deepEqual(await call('tab.fill', { ref, text: 'Harbor printing' }), { status: 'staged', ref, accepted: true });
});

browserTest('tab.select', 'Choose the afternoon session and read the selected label', async (call) => {
  await open(call);
  const { ref, options, selected } = await control(call, 'Session');
  assert.deepEqual(options, ['Morning', 'Afternoon']);
  assert.equal(selected, 'Morning');
  assert.deepEqual(await call('tab.select', { ref, label: 'Afternoon' }), { status: 'staged', ref });
  assert.equal((await control(call, 'Session')).selected, 'Afternoon');
});

browserTest('tab.extract_table', 'Extract the exact workshop schedule cells', async (call) => {
  await open(call);
  const { ref } = await control(call, 'Workshop schedule');
  assert.deepEqual(await call('tab.extract_table', { ref }), { rows: [['Session', 'Seats'], ['Morning', '4']], truncated: false });
});

browserTest('tab.scroll', 'Scroll far enough to reveal the workshop footer', async (call) => {
  await open(call);
  assert.doesNotMatch((await call('tab.snapshot')).text, /Harbor footer reached/u);
  assert.deepEqual(await call('tab.scroll', { direction: 'down', pixels: 700 }), { status: 'scrolled' });
  assert.deepEqual(await call('tab.wait_for', { state: 'visible', text: 'Harbor footer reached' }), { matched: true });
});

browserTest('tab.wait_for', 'Match a visible workshop heading and a hidden footer', async (call) => {
  await open(call);
  assert.deepEqual(await call('tab.wait_for', { state: 'visible', text: title }), { matched: true });
  assert.deepEqual(await call('tab.wait_for', { state: 'hidden', text: 'Harbor footer reached' }), { matched: true });
});

browserTest('tab.screenshot', 'Receive a JPEG capture of the workshop page', async (call, { callRaw }) => {
  await open(call);
  const result = await callRaw('execute_readonly_delegated_tool', { toolId: 'tab.screenshot', input: {} });
  assert(!result.isError, JSON.stringify(result.content));
  const capture = result.content.find(({ type }) => type === 'image');
  assert.equal(capture.mimeType, 'image/jpeg');
  const bytes = Buffer.from(capture.data, 'base64');
  assert(bytes.length > 1000);
  assert.equal(bytes.subarray(0, 3).toString('hex'), 'ffd8ff');
  assert.equal(bytes.subarray(-2).toString('hex'), 'ffd9');
});

browserTest('tab.submit', 'Submit the reviewed workshop form and observe its recorded fields', async (call, turn) => {
  await open(call);
  const ref = async (name) => (await control(call, name)).ref;
  await call('tab.fill', { ref: await ref('Workshop name'), text: 'Harbor printing' });
  await call('tab.select', { ref: await ref('Session'), label: 'Afternoon' });
  await call('tab.click', { ref: await ref('Include materials') });
  const submit = await ref('Submit form');
  const [result] = await Promise.all([
    call('tab.submit', { ref: submit }),
    turn.approve(['Submit website form?', '/receipt', 'Harbor printing', 'pm']),
  ]);
  assert.equal(result.status, 'submitting');
  assert.deepEqual(await call('tab.wait_for', { state: 'visible', text: 'Workshop entry received' }), { matched: true });
  assert.deepEqual(posts, [{ workshop: 'Harbor printing', session: 'pm', materials: 'yes' }]);
});

const typeId = 'job-application';
const answer = { key: 'Workshop availability', answer: 'Afternoons', typeId };
const taskTest = (id, description, verify) => test(description, [id], () => fixture.taskTurn(
  { typeId, fields: { company: 'Coverage Studio', role: 'Printmaker' } },
  (turn, claim) => verify(invoke(turn), claim),
));
const progress = (call) => call('taskRun.progress');
const step = async (call) => {
  const { current } = await progress(call);
  return { key: current.key, version: current.attempt };
};

taskTest('taskRun.progress', 'Read the actual task and current intake attempt', async (call, { task }) => {
  const result = await progress(call);
  assert.equal(result.task.id, task.id);
  assert.deepEqual(result.task.fields, { company: 'Coverage Studio', role: 'Printmaker' });
  assert.deepEqual(result.steps.map(({ key }) => key), ['intake', 'screen', 'draft', 'review', 'submit']);
  assert.equal(result.current.key, 'intake');
  assert.equal(result.current.attempt, 1);
});

taskTest('taskRun.skill', 'Read the installed playbook skill named in task progress', async (call) => {
  assert((await progress(call)).skills.includes('watch-job-feed'));
  const skill = await call('taskRun.skill', { name: 'watch-job-feed' });
  assert.equal(skill.name, 'watch-job-feed');
  assert.match(skill.content, /Read or watch a public Greenhouse job board/u);
});

taskTest('taskRun.references', 'Read a saved answer scoped to the task type', async (call) => {
  await fixture.page.evaluate(({ answer: value, ...input }) => window.difm.tasks.saveReference({ kind: 'answer', ...input, value }), answer);
  const result = await call('taskRun.references');
  assert.deepEqual(result.answers.find(({ key }) => key === answer.key), answer);
  assert.equal(result.site, null);
});

taskTest('taskRun.complete', 'Record the intake outcome and advance to screening', async (call) => {
  const result = await call('taskRun.complete', { ...await step(call), outcome: 'done', notes: 'Recorded the workshop opportunity.' });
  assert.equal(result.state, 'running');
  assert.equal(result.next.key, 'screen');
  const after = await progress(call);
  assert.equal(after.current.key, 'screen');
  assert.equal(after.steps.find(({ key }) => key === 'intake').state, 'done');
});

taskTest('taskRun.draft', 'Save a screening draft on the active task and read it back', async (call) => {
  await call('taskRun.complete', { ...await step(call), outcome: 'done', notes: 'Recorded the workshop opportunity.' });
  const current = await step(call);
  const content = 'Afternoon sessions fit the workshop schedule.';
  const draft = await call('taskRun.draft', { ...current, kind: 'Screening', content });
  const after = await progress(call);
  assert.equal(after.current.key, 'screen');
  assert.deepEqual(after.drafts, [{ id: draft.id, kind: 'Screening', content, state: 'draft' }]);
});

test('Save a CSV attachment during a paired phone run and deliver its exact bytes',
  ['phone.saveAttachment'], async () => {
    const phone = await createFixture(directory, 'phone', { telegramOrigin: new URL(url).origin });
    try { await verifyPhoneAttachment(phone); }
    finally { await phone.close(); }
  });

async function verifyPhoneAttachment(phone) {
  const { challenge, account } = await phone.page.evaluate(async (credential) => {
    await window.difm.chat.saveSelection({ agentId: 'claude' });
    const request = (input) => window.difm.messaging.request({ id: 'telegram', ...input });
    await request({ action: 'connect', credential });
    return request({ action: 'pair' });
  }, credential);
  assert.equal(account.label, 'tool_coverage_bot');
  telegram.send('/pair ' + challenge.code);
  await (await phone.page.waitForFunction(async () =>
    (await window.difm.messaging.request({ id: 'telegram', action: 'status' })).paired,
  null, { polling: 250, timeout: 15000 })).dispose();

  const name = 'Harbor seats.csv';
  await phone.phoneTurn(telegram.send, async (turn) => {
    const result = await invoke(turn)('phone.saveAttachment', {
      name, format: 'csv', rows: [['Session', 'Seats'], ['Morning', '4']],
    });
    assert.equal(result.name, name);
  });
  for (let n = 0; n < 80 && !telegram.attachments.length; n++) await delay(250);
  assert.deepEqual(telegram.attachments, [
    { chatId: '81', name, mime: 'text/csv', content: '"Session","Seats"\r\n"Morning","4"\r\n' },
  ]);
}
