import assert from 'node:assert/strict';
import { after, before } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createFixture } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
let fixture;
before(async () => { fixture = await createFixture(); await observeCards(); });
after(async () => { await fixture?.close(); });

const run = (work) => fixture.turn(({ call }) => work({
  invoke: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
}));

// Same card capture as behavior-f: read the approval iframe HTML from the streamed turn.
async function observeCards() {
  await fixture.page.evaluate(() => {
    if (window.redactionCards) return;
    window.redactionCards = [];
    const original = window.fetch;
    window.fetch = async (...args) => {
      const response = await original(...args);
      if (typeof args[1]?.body === 'string' && args[1].body.includes('tool-coverage fixture ')) {
        void (async () => {
          let buffer = '';
          for await (const chunk of response.clone().body.pipeThrough(new TextDecoderStream())) {
            buffer += chunk;
            let end;
            while ((end = buffer.indexOf('\n\n')) !== -1) {
              const payload = buffer.slice(0, end).split('\n').find((line) => line.startsWith('data: '));
              buffer = buffer.slice(end + 2);
              if (payload) window.redactionCards.push(JSON.parse(payload.slice(6)));
            }
          }
        })();
      }
      return response;
    };
  });
}

async function approve(request, title, check = () => {}) {
  const pending = request();
  const early = pending.then(() => { throw new Error(`No approval offered for ${title}`); });
  const card = await Promise.race([early, (async () => {
    for (const deadline = Date.now() + 7500; Date.now() < deadline; await delay(50)) {
      const notice = await fixture.page.evaluate(() => window.difm.chat.approvals.readPending());
      if (notice) return notice;
    }
    throw new Error(`Timed out waiting for ${title}`);
  })()]);
  const frame = await fixture.page.waitForFunction((id) => {
    const find = (value) => {
      if (value === null || typeof value !== 'object') return undefined;
      if (value.uri === `ui://difm/approval/${id}` && typeof value.text === 'string') {
        const exchangeId = /"__exchangeId"\s*:\s*"([\da-f-]{36})"/u.exec(value.text)?.[1];
        if (exchangeId) return { exchangeId, html: value.text };
      }
      for (const child of Object.values(value)) { const found = find(child); if (found) return found; }
      return undefined;
    };
    return find(window.redactionCards);
  }, card.cardId, { timeout: 5000 }).then((handle) => handle.jsonValue());
  let decision = 'cancel';
  try { assert.ok(frame.html.includes(title)); check(frame.html); decision = 'confirm'; }
  finally {
    await fixture.page.evaluate(({ conversationId, exchangeId, decision }) => window.difm.chat.approvals.recordDecision({
      conversationId, answer: { __exchangeId: exchangeId, decision },
    }), { conversationId: card.conversationId, exchangeId: frame.exchangeId, decision });
  }
  return pending;
}

test('Redact in chat starts off, turns on without review, and turning it off needs the owner',
  ['secrets.list', 'secrets.set_redact_in_chat'], async () => {
    const label = 'Coverage redaction credential';
    const shortLabel = 'Coverage short credential';
    await fixture.page.evaluate(({ label, shortLabel }) => Promise.all([
      window.difm.secrets.create({ label, value: crypto.randomUUID() }),
      window.difm.secrets.create({ label: shortLabel, value: 'ad' }),
    ]), { label, shortLabel });
    await run(async ({ invoke }) => {
      const rows = await invoke('secrets.list');
      const row = rows.find((entry) => entry.label === label);
      const short = rows.find((entry) => entry.label === shortLabel);
      assert.equal(row.redactInChat, false);
      assert.equal(row.redactable, true);
      assert.equal(short.redactable, false);

      const on = await invoke('secrets.set_redact_in_chat', { id: row.id, expectedRevision: row.revision, on: true });
      assert.equal(on.redactInChat, true);
      const listed = (await invoke('secrets.list')).find(({ id }) => id === row.id);
      assert.equal(listed.redactInChat, true);
      assert.equal(listed.revision, on.revision);

      await assert.rejects(invoke('secrets.set_redact_in_chat', { id: short.id, expectedRevision: short.revision, on: true }),
        /Too short to hide in chat/u);

      const off = await approve(() => invoke('secrets.set_redact_in_chat', { id: row.id, expectedRevision: listed.revision, on: false }),
        'Stop hiding a credential in chat');
      assert.equal(off.redactInChat, false);
      assert.equal((await invoke('secrets.list')).find(({ id }) => id === row.id).redactInChat, false);
      assert(!JSON.stringify(await invoke('secrets.list')).includes('"value"'));
    });
  });


test('Website passwords start unhidden; the AI turns hiding on by site and username, and off only with the owner',
  ['logins.set_redact_in_chat'], async () => {
    const site = 'https://redaction-coverage.example';
    const username = 'coverage-owner';
    const { id } = await fixture.page.evaluate(({ site, username }) => window.difm.logins.request({ action: 'write', data: {
      name: 'Coverage login', url: site, username, password: crypto.randomUUID(), note: '', extraOrigins: [],
    } }), { site, username });
    await fixture.page.evaluate(({ site }) => window.difm.logins.request({ action: 'write', data: {
      name: 'Short coverage login', url: site, username: 'short-user', password: 'Jordan', note: '', extraOrigins: [],
    } }), { site });
    const row = async (login) => (await fixture.page.evaluate(() => window.difm.logins.request({ action: 'list' }))).rows
      .find((entry) => entry.id === login);
    assert.equal((await row(id)).redactInChat, false);
    await run(async ({ invoke }) => {
      await assert.rejects(invoke('logins.set_redact_in_chat', { site, on: true }), /Pass the exact username/u);
      assert.deepEqual(await invoke('logins.set_redact_in_chat', { site, username, on: true }),
        { id, site, username, redactInChat: true });
      await assert.rejects(invoke('logins.set_redact_in_chat', { site, username: 'short-user', on: true }), /Too short to hide in chat/u);
      const off = await approve(() => invoke('logins.set_redact_in_chat', { id, on: false }), 'Stop hiding a website password in chat');
      assert.equal(off.redactInChat, false);
    });
    assert.equal((await row(id)).redactInChat, false);
  });

test('The AI moves a saved website login to Trash by site and username, after the owner approves', ['logins.delete'], async () => {
  const site = 'https://login-delete-coverage.example';
  const usernames = ['remove-me', 'keep-me'];
  const password = crypto.randomUUID();
  for (const username of usernames) {
    await fixture.page.evaluate(({ site, username, password }) => window.difm.logins.request({ action: 'write', data: {
      name: 'Delete coverage login', url: site, username, password, note: '', extraOrigins: [],
    } }), { site, username, password });
  }
  await run(async ({ invoke }) => {
    await assert.rejects(invoke('logins.delete', { site }), /Pass the exact username/u);
    const removed = await approve(() => invoke('logins.delete', { site, username: 'remove-me' }), 'Move website login to Trash');
    assert.equal(removed.username, 'remove-me');
    assert.deepEqual((await invoke('logins.list', { site })).map(({ username }) => username), ['keep-me']);
    await approve(() => invoke('logins.delete', { site }), 'Move website login to Trash', (card) => {
      assert.ok(card.includes(site) && card.includes('keep-me'), 'The card names the account when the request does not');
      assert.ok(!card.includes(password));
    });
    assert.deepEqual(await invoke('logins.list', { site }), []);
  });
});
