import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, before } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createFixture, expectRecordHref, waitForRecordHref } from './fixture.mjs';
import { coverageTests } from './record.mjs';

const test = coverageTests(process.env.DIFM_COVERAGE_EVIDENCE);
let fixture;
before(async () => { fixture = await createFixture(); await observeCards(); });
after(async () => { await fixture?.close(); });

const run = (work, context) => fixture.turn(({ call, callRaw }) => work({
  call, callRaw, get: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
  invoke: (command, input = {}) => call('execute_delegated_tool', { toolId: command, input }),
}), context);

function sql(file, statement, params = [], method = 'get') {
  const db = new DatabaseSync(join(fixture.host.profile, file), { readOnly: method !== 'run', timeout: 5_000 });
  try { return db.prepare(statement)[method](...params); }
  finally { db.close(); }
}

async function approval(request, { title, decision = 'confirm', detail }) {
  const pending = request();
  // If a regression rejects before offering review, report that real failure instead of timing out.
  const early = pending.then(() => { throw new Error(`No approval offered for ${title}`); });
  const card = await Promise.race([early, (async () => {
    const deadline = Date.now() + 7500;
    while (Date.now() < deadline) {
      const notice = await fixture.page.evaluate(() => window.difm.chat.approvals.readPending());
      if (notice) return notice;
      await delay(50);
    }
    throw new Error(`Timed out waiting for ${title}`);
  })()]);
  const frame = await fixture.page.waitForFunction((id) => {
    function find(value) {
      if (value === null || typeof value !== 'object') return;
      if (value.uri === `ui://difm/approval/${id}` && typeof value.text === 'string') {
        const exchangeId = /"__exchangeId"\s*:\s*"([\da-f-]{36})"/u.exec(value.text)?.[1];
        if (exchangeId) return { exchangeId, html: value.text };
      }
      for (const child of Object.values(value)) {
        const found = find(child);
        if (found) return found;
      }
    }
    return find(window.coverageCards);
  }, card.cardId, { timeout: 5000 }).then((handle) => handle.jsonValue());
  let reply = 'cancel';
  try {
    assert.ok(frame.html.includes(title));
    if (detail) assert.ok(frame.html.includes(detail));
    reply = decision;
  } finally {
    await fixture.page.evaluate(({ conversationId, exchangeId, decision }) => window.difm.chat.approvals.recordDecision({
      conversationId, answer: { __exchangeId: exchangeId, decision },
    }), { conversationId: card.conversationId, exchangeId: frame.exchangeId, decision: reply });
  }
  return pending;
}

async function observeCards() {
  await fixture.page.evaluate(() => {
    if (window.coverageCards) return;
    window.coverageCards = [];
    const original = window.fetch;
    window.fetch = async (...args) => {
      const isTurn = typeof args[1]?.body === 'string' && args[1].body.includes('tool-coverage fixture ');
      if (isTurn && window.coverageReference) {
        const input = JSON.parse(args[1].body);
        input.messages[0].content += `\nSelected transcript: ${window.coverageReference}`;
        args[1] = { ...args[1], body: JSON.stringify(input) };
      }
      const response = await original(...args);
      if (isTurn) {
        const stream = response.clone().body.pipeThrough(new TextDecoderStream());
        void (async () => {
          let buffer = '';
          for await (const chunk of stream) {
            buffer += chunk;
            let end;
            while ((end = buffer.indexOf('\n\n')) !== -1) {
              const frame = buffer.slice(0, end);
              buffer = buffer.slice(end + 2);
              const payload = frame.split('\n').find((line) => line.startsWith('data: '));
              if (payload) window.coverageCards.push(JSON.parse(payload.slice(6)));
            }
          }
        })();
      }
      return response;
    };
  });
}

async function secretCard(request, title, answer, inspect) {
  const pending = request();
  const early = pending.then((value) => { throw new Error(`No credential card for ${title}: ${JSON.stringify(value)}`); });
  const card = await Promise.race([early, fixture.page.waitForFunction((title) => {
    function find(value) {
      if (value === null || typeof value !== 'object') return;
      if (value.title === title && value.status === 'pending' && Array.isArray(value.fields)) return value;
      for (const child of Object.values(value)) {
        const found = find(child);
        if (found) return found;
      }
    }
    return find(window.coverageCards);
  }, title, { timeout: 7500 }).then((result) => result.jsonValue())]);
  const response = await fixture.page.evaluate((input) => window.difm.secrets.answer(input), { id: card.id, ...answer });
  assert.equal(response, undefined);
  inspect(card);
  return pending;
}

test('An expired credential card returns an actionable HTTP conflict', [], async () => {
  const id = randomUUID();
  assert.deepEqual(await fixture.page.evaluate((id) => window.difm.secrets.cardStatus({ id }), id), { status: 'expired' });
  const response = fixture.page.waitForResponse((response) => response.url().endsWith('/difm:secrets:answer'));
  const failure = await fixture.page.evaluate(async (id) => {
    try {
      await window.difm.secrets.answer({ id, value: 'synthetic-value' });
      return null;
    } catch (error) {
      return { code: error.code, message: error.message };
    }
  }, id);
  assert.equal((await response).status(), 409);
  assert.equal(failure?.code, 'DIFM_CREDENTIAL_CARD_CLOSED');
  assert.match(failure?.message ?? '', /Credential card has closed/u);
});

test('Audio reports a changed playback preference without exposing credential references', ['audio.read'], async () => {
  const readUi = () => fixture.page.evaluate(() => window.difm.audio.read());
  const initial = await readUi();
  const preferences = { ...initial.preferences, speed: 1.25 };
  await fixture.page.evaluate((preferences) => window.difm.audio.save({ preferences, credentials: {} }), preferences);
  await run(async ({ get }) => {
    const result = await get('audio.read', { action: 'read' });
    assert.deepEqual(result.preferences, preferences);
    assert.ok(result.providers.length > 0);
    assert.deepEqual(result.providers, initial.providers.map(({ credentialId: _private, ...row }) => row));
  });
});

const computerBoundaries = {
  list_apps: {}, list_windows: { app: 'fixture-editor' },
  snapshot: {}, screenshot: {}, focus_app: {}, click: { element: 'draft' },
  double_click: { element: 'draft' }, type: { element: 'draft', text: 'Synthetic draft' },
  key: { element: 'draft', key: 'home' }, scroll: { element: 'draft', direction: 'down', amount: 2 },
  drag: { from: { x: 1, y: 2 }, to: { x: 7, y: 8 } }, wait_for: { label: 'Fixture draft', timeoutMs: 500 },
  read_clipboard: {}, propose_handoff: { reason: 'sign-in' },
};

test('Computer controls require a named native grant and audit each refusal without capturing anything',
  ['computer.capabilities', 'computer.audit', 'computer.stop', ...Object.keys(computerBoundaries).map((id) => 'computer.' + id)], () =>
    run(async ({ get, invoke }) => {
      const capabilities = await get('computer.capabilities');
      assert.equal(capabilities.native, false);
      assert.equal(capabilities.active, false);
      assert.deepEqual(capabilities.manualOnly, ['drag', 'propose_handoff']);
      assert.deepEqual(await get('computer.audit'), []);
      for (const [op, input] of Object.entries(computerBoundaries)) {
        const target = ['list_apps', 'list_windows'].includes(op) ? input : { app: 'fixture-editor', window: 'untouched-window', ...input };
        await assert.rejects(invoke('computer.' + op, target), /DIFM_HUMAN_REQUIRED/u);
      }
      const rows = await get('computer.audit');
      assert.deepEqual(rows.map(({ operation }) => operation), Object.keys(computerBoundaries).reverse());
      for (const { at, ...row } of rows) {
        assert.ok(at > 0);
        assert.deepEqual(row, { operation: row.operation, app: '', status: 'refused', captured: false });
      }
      assert.deepEqual(await invoke('computer.stop'), { active: false });
      assert.equal((await get('computer.capabilities')).active, false);
      assert.deepEqual(await get('computer.audit'), rows);
    }));

test('Computer control settings are readable and the app list is refused without a native host',
  ['computer.state', 'computer.available_apps'], () => run(async ({ get }) => {
    const state = await get('computer.state');
    assert.equal(state.native, false);
    assert.equal(state.active, false);
    assert.deepEqual(state.grants, []);
    assert(state.providers.some(({ id }) => id === state.provider), JSON.stringify(state));
    assert.equal(Object.hasOwn(state, 'mcpConfig'), false);
    await assert.rejects(get('computer.available_apps'), /DIFM_UNAVAILABLE/u);
  }));

test('A driver change needs no card and works only when computer use is enabled',
  ['computer.set_provider'], () => run(async ({ get, invoke }) => {
    const state = await get('computer.state');
    const other = state.providers.find(({ id }) => id !== state.provider) ?? state.providers[0];
    assert.ok(other);
    const change = () => invoke('computer.set_provider', { provider: other.id });
    if (state.enabled) {
      assert.deepEqual(await change(), { provider: other.id });
      assert.equal((await get('computer.state')).provider, other.id);
    } else {
      await assert.rejects(change(), /DIFM_UNAVAILABLE/u);
      assert.equal((await get('computer.state')).provider, state.provider);
    }
  }));

test('Browser reports installed bridge metadata and the companion refuses a live tab inventory',
  ['browser.ainsep_status', 'mcp__ainsep-browser__browser_list_tabs'], () => run(async ({ call, get }) => {
    const status = await get('browser.ainsep_status');
    assert.deepEqual(status, { installed: true, enabled: true, bridgeVersion: 14, compatible: true, browsers: ['chrome'],
      installUrl: 'https://github.com/AINSEP/ainsep-in-browsers/blob/main/docs/companion.md' });
    const inventory = await call('execute_readonly_delegated_tool', { toolId: 'mcp__ainsep-browser__browser_list_tabs', input: {} });
    assert.deepEqual(inventory.federated, { connectionId: 'ainsep-browser', tool: 'browser_list_tabs', remoteReportedError: true });
    assert.match(inventory.untrusted, /Result of external tool 'browser_list_tabs' on MCP server 'AINSEP'/u);
    assert.match(inventory.untrusted, /\{"content":\[\]\}/u);
  }));

test('Public fetch refuses the isolated private destination without contacting it', ['web.fetch'], () => run(async ({ callRaw }) => {
  let requested = false;
  const { createServer } = await import('node:http');
  const sentinel = createServer((_request, response) => { requested = true; response.end('private fixture record'); });
  await new Promise((resolve, reject) => sentinel.once('error', reject).listen(0, '127.0.0.1', resolve));
  try {
    const refused = await callRaw('execute_delegated_tool', {
      toolId: 'web.fetch', input: { url: `http://127.0.0.1:${sentinel.address().port}/decoy` },
    });
    assert.equal(refused.isError, true);
    assert.match(JSON.stringify(refused.content), /\[DIFM_INPUT\]/u);
    assert.equal(requested, false);
  } finally { await new Promise((resolve) => sentinel.close(resolve)); }
}));

test('Security review returns redacted guidance for the flagged sample and no findings on its safe counterpart',
  ['security.inspect'], () => run(async ({ get }) => {
    const unsafe = ['chmod', '777', 'fixture-notes'].join(' ');
    assert.deepEqual(await get('security.inspect', { content: unsafe }), {
      findings: [{ id: 'world-writable', description: 'Use the narrowest file permissions needed.' }], configurationIssue: false,
    });
    assert.deepEqual(await get('security.inspect', { content: 'chmod 600 fixture-notes' }), { findings: [], configurationIssue: false });
  }));

test('Phone inbox lists and opens the selected transcript and refuses a stale remote review',
  ['phone.list', 'phone.detail', 'phone.open', 'phone.decide', 'phone.stop'], async () => {
    const selected = randomUUID(), decoy = randomUUID(), review = randomUUID(), pairing = randomUUID();
    for (const [id, title, status] of [[selected, 'Collect sample transcript', 'running'], [decoy, 'Collect backup transcript', 'completed']]) {
      sql('chats.db', `INSERT INTO phone_runs(id,channel,title,at,status,pairingId,thread,prompt,result)
        VALUES (?, 'Fixture channel', ?, ?, ?, ?, ?, 'Fixture request', 'Fixture transcript')`,
      [id, title, Date.now(), status, pairing, randomUUID()], 'run');
    }
    sql('chats.db', `INSERT INTO phone_reviews VALUES (?, ?, ?, 'Fixture service', 'archive', '{}', ?, 'pending')`,
      [review, selected, pairing, Date.now() - 1000], 'run');
    await run(async ({ get, invoke }) => {
      const listed = await get('phone.list');
      assert.deepEqual(listed.runs.map(({ id }) => id), [decoy, selected]);
      const original = await get('phone.detail', { id: selected });
      assert.equal(original.title, 'Collect sample transcript');
      assert.equal(original.result, 'Fixture transcript');
      assert.deepEqual(original.reviews.map(({ id, state }) => ({ id, state })), [{ id: review, state: 'pending' }]);
      const backup = await get('phone.detail', { id: decoy });
      const { href } = await invoke('phone.open', { id: selected });
      expectRecordHref(fixture, href, `#/tasks?view=needs-you&phoneRun=${selected}`);
      await waitForRecordHref(fixture, `#/tasks?view=needs-you&phoneRun=${selected}`);
      await assert.rejects(invoke('phone.decide', { id: selected, approvalId: review, decision: 'approve' }), /DIFM_UNAVAILABLE/u);
      assert.equal(await invoke('phone.stop', { id: selected }), false);
      assert.deepEqual(await get('phone.detail', { id: selected }), original);
      assert.deepEqual(await get('phone.detail', { id: decoy }), backup);
    });
  });

test('Credentials use a masked owner card; listing redacts them and deletion affects only the reviewed row',
  ['secrets.requestCredential', 'secrets.list', 'secrets.delete'], async () => {
    const label = 'Coverage studio credential';
    const decoyLabel = 'Coverage studio backup';
    const syntheticValue = randomUUID();
    await fixture.page.evaluate((label) => window.difm.secrets.create({ label, value: crypto.randomUUID() }), decoyLabel);
    await run(async ({ get, invoke }) => {
      const baseline = await get('secrets.list');
      const decoy = baseline.find((row) => row.label === decoyLabel);
      assert.ok(decoy?.id);
      const { credentialId } = await secretCard(() => invoke('secrets.requestCredential', { label }), `Save ${label}`,
        { value: syntheticValue }, (card) => {
          assert.deepEqual(card.fields.map(({ name, masked, required }) => ({ name, masked, required })),
            [{ name: 'token', masked: true, required: true }]);
        });
      const all = await get('secrets.list');
      assert(!JSON.stringify(all).includes(syntheticValue));
      const selected = all.find(({ id }) => id === credentialId);
      assert.equal(selected.label, label);
      assert.equal(selected.revision, 1);
      assert.ok(!Object.hasOwn(selected, 'last4'));
      await approval(() => invoke('secrets.delete', { id: credentialId, label, expectedRevision: selected.revision }),
        { title: 'Move credential to Trash', detail: label });
      assert.deepEqual(await get('secrets.list'), baseline);
      assert.equal(sql('app.db', 'SELECT record_id FROM trash_items WHERE record_id = ?', [credentialId]).record_id, credentialId);
    });
  });

test('Website login card binds to one origin and a missing active provider never fills or marks it used',
  ['logins.save', 'logins.list', 'logins.fill'], async () => {
    const site = 'https://studio.example';
    const otherSite = 'https://backup.studio.example';
    const username = 'fixture-operator';
    const decoy = await fixture.page.evaluate((url) => window.difm.logins.request({ action: 'write', data: {
      name: 'Backup login', url, username: 'backup-operator', password: crypto.randomUUID(), note: '', extraOrigins: [],
    } }), otherSite);
    await run(async ({ get, invoke }) => {
      const { credentialId } = await secretCard(() => invoke('logins.save', { site, username }), 'Save website login',
        { value: randomUUID() }, (card) => {
          assert.deepEqual(card.fields.map(({ name, masked }) => ({ name, masked })), [
            { name: 'site', masked: false }, { name: 'username', masked: false }, { name: 'token', masked: true },
          ]);
          assert.equal(card.fields[0].hint, site);
          assert.equal(card.fields[1].hint, username);
        });
      assert.deepEqual(await get('logins.list', { site }), [{ id: credentialId, site, username }]);
      assert.deepEqual(await get('logins.list', { site: otherSite }), [{ id: decoy.id, site: otherSite, username: 'backup-operator' }]);
      const input = { id: credentialId, computer: { app: 'fixture-browser', window: 'fixture-window', passwordElement: 'password' } };
      assert.deepEqual(await invoke('logins.fill', input), { status: 'unavailable',
        instruction: 'Open the sign-in form in an active browser provider and take a fresh snapshot.' });
      const { rows, allowed } = await fixture.page.evaluate(() => window.difm.logins.request({ action: 'list' }));
      assert.deepEqual(allowed, []);
      assert.deepEqual(rows.filter(({ id }) => [credentialId, decoy.id].includes(id)).map(({ lastUsed }) => lastUsed), [null, null]);
    });
  });

function seedChannel(id, account, binding, label) {
  // Seed metadata only. There is no vendor credential or external delivery in this fixture.
  const now = new Date().toISOString();
  sql('app.db', `INSERT INTO secrets_vault(workspace_id,id,kind,owner_key,binding,provider,label,is_default,revision,meta,created_at,updated_at)
    VALUES ('desktop', ?, 'vendor', ?, ?, ?, ?, 0, 1, '{}', ?, ?)`,
  [`${id}:${account}`, `messaging:${id}`, binding, id, label, now, now], 'run');
}

test('Messaging pairs privately, reads only that recipient’s receipt, refuses delivery and disconnects only the chosen channel',
  ['messaging.connections', 'messaging.status', 'messaging.pair', 'messaging.receipt', 'messaging.send', 'messaging.unpair', 'messaging.disconnect',
  'messaging.draft.create', 'messaging.draft.edit', 'messaging.draft.get', 'messaging.draft.list', 'messaging.draft.send', 'messaging.draft.cancel'], async () => {
    const id = 'whatsapp', account = 'fixture-studio', label = 'Fixture studio number';
    const backup = 'fixture-backup';
    seedChannel(id, account, 'https://graph.facebook.com', label);
    seedChannel('telegram', backup, 'https://api.telegram.org', 'Fixture backup number');
    const pairing = randomUUID(), otherPairing = randomUUID();
    const messageId = 'fixture-16';
    const at = Date.now();
    const status = { id, action: 'status' };
    await run(async ({ get, invoke, callRaw }) => {
      const before = await get('messaging.connections');
      assert.deepEqual(before.find((row) => row.id === id), { id, name: 'WhatsApp', connected: true, paired: false, pollingProblem: null });
      const decoy = before.find((row) => row.id === 'telegram');
      assert.equal(decoy.connected, true);
      const request = await invoke('messaging.pair', { id, action: 'pair' });
      assert.deepEqual(request.account, { label });
      assert.equal(request.paired, false);
      assert.equal(request.pairingCodeReady, true);
      assert.ok(!Object.hasOwn(request, 'challenge'));
      const shown = await fixture.page.evaluate((input) => window.difm.messaging.request(input), status);
      assert.match(shown.challenge.code, /^[a-f\d]{32}$/u);
      assert.ok(shown.challenge.expiresAt > at);
      const read = await get('messaging.status', status);
      assert.deepEqual(read, request);
      assert.ok(!JSON.stringify(read).includes(shown.challenge.code));
      await approval(() => invoke('messaging.unpair', { id, action: 'unpair' }),
        { title: 'Remove paired recipient?', detail: id });
      assert.equal((await get('messaging.status', status)).pairingCodeReady, false);

      // These two ledger rows model already received provider receipts, not an outbound send.
      for (const [key, peer, state] of [[`${id}:${account}`, pairing, 'delivered'], ['fixture-unconnected', otherPairing, 'read']]) {
        sql('app.db', 'INSERT INTO messaging_pairings VALUES (?, ?, ?, ?, ?)', [key, peer, 'fixture-chat', 'fixture-user', at], 'run');
        sql('app.db', 'INSERT INTO messaging_send_receipts VALUES (?, ?, ?, ?)', [peer, messageId, state, at], 'run');
      }
      assert.equal((await get('messaging.status', status)).paired, true);
      assert.deepEqual(await get('messaging.receipt', { channel: id, messageId }), { state: 'delivered', updatedAt: at });
      assert.deepEqual(await get('messaging.receipt', { channel: 'telegram', messageId }), { state: 'unavailable' });
      const refused = await callRaw('execute_delegated_tool', {
        toolId: 'messaging.send', input: { channel: 'telegram', text: 'Coverage message; do not deliver.' },
      });
      assert.equal(refused.isError, true);
      assert.match(JSON.stringify(refused.content), /\[DIFM_INPUT\]/u);
      assert.equal(sql('app.db', 'SELECT count(*) AS n FROM messaging_send_receipts').n, 2);

      const saved = await invoke('messaging.draft.create', { channel: id, text: 'Coverage draft; do not deliver.' });
      assert.equal(saved.state, 'draft');
      const edited = await invoke('messaging.draft.edit', { id: saved.id, revision: saved.revision, text: 'Edited coverage draft.' });
      assert.deepEqual(await get('messaging.draft.get', { id: saved.id }), edited);
      assert.deepEqual((await get('messaging.draft.list')).drafts, [edited]);
      const stale = await callRaw('execute_delegated_tool', { toolId: 'messaging.draft.send', input: { id: saved.id, revision: saved.revision } });
      assert.equal(stale.isError, true);
      assert.equal((await invoke('messaging.draft.cancel', { id: saved.id, revision: edited.revision })).state, 'cancelled');

      const unpaired = await approval(() => invoke('messaging.unpair', { id, action: 'unpair' }),
        { title: 'Remove paired recipient?', detail: id });
      assert.equal(unpaired.paired, false);
      assert.deepEqual(unpaired.account, { label });
      assert.deepEqual(await get('messaging.receipt', { channel: id, messageId }), { state: 'unavailable' });
      assert.equal(sql('app.db', 'SELECT state FROM messaging_send_receipts WHERE pairing_id = ?', [otherPairing]).state, 'read');
      const disconnected = await approval(() => invoke('messaging.disconnect', { id, action: 'disconnect' }),
        { title: 'Disconnect messaging channel?', detail: id });
      assert.equal(disconnected.account, null);
      assert.equal(disconnected.paired, false);
      assert.equal(sql('app.db', 'SELECT id FROM secrets_vault WHERE id = ?', [`${id}:${account}`]), undefined);
      const after = await get('messaging.connections');
      assert.deepEqual(after.find((row) => row.id === 'telegram'), decoy);
      assert.equal(after.find((row) => row.id === id).connected, false);
    });
  });

async function importText(name) {
  const id = await fixture.page.evaluate(async (name) => {
    const file = new File(['[00:01] Synthetic meeting note.'], name, { type: 'text/plain' });
    const drop = await window.difm.library.drop({ files: [file] });
    if (drop.imported !== 1) throw new Error(`Could not import ${name}`);
    const list = await window.difm.library.request({ type: 'list', filter: { query: name } });
    return list.items.find((row) => row.name === name).id;
  }, name);
  sql('app.db', "UPDATE library_items SET source = 'transcription' WHERE id = ?", [id], 'run');
  return 'LIB:' + id;
}

test('Recording captures only a synthetic stream, saves its bytes, opens the exact file, and trashes only that recording',
  ['recording.start', 'recording.status', 'recording.stop', 'recording.open', 'recording.discard'], async () => {
    const decoy = await importText('Recording coverage decoy.txt');
    // Substitute only the microphone input and observe when the real encoder has emitted bytes.
    await fixture.page.evaluate(() => {
      const start = MediaRecorder.prototype.start;
      const getUserMedia = navigator.mediaDevices.getUserMedia;
      window.coverageRecordingHasBytes = false;
      window.restoreCoverageRecording = () => {
        MediaRecorder.prototype.start = start;
        navigator.mediaDevices.getUserMedia = getUserMedia;
        delete window.coverageRecordingHasBytes;
        delete window.restoreCoverageRecording;
      };
      MediaRecorder.prototype.start = function (...args) {
        this.addEventListener('dataavailable', (event) => {
          if (event.data.size) window.coverageRecordingHasBytes = true;
        });
        return start.apply(this, args);
      };
      navigator.mediaDevices.getUserMedia = async (constraints) => {
        if (!constraints.audio || constraints.video) throw new Error('Expected audio-only capture');
        const audio = new AudioContext();
        const signal = audio.createOscillator();
        const microphone = audio.createMediaStreamDestination();
        signal.connect(microphone);
        signal.start();
        await audio.resume();
        for (const track of microphone.stream.getTracks()) {
          const stop = track.stop.bind(track);
          track.stop = () => { stop(); signal.stop(); void audio.close(); };
        }
        return microphone.stream;
      };
    });
    await run(async ({ get, invoke }) => {
      assert.deepEqual(await get('recording.status'), { phase: 'idle' });
      const { id, phase } = await approval(() => invoke('recording.start'), { title: 'Start microphone recording?' });
      assert.equal(phase, 'starting');
      await fixture.page.waitForFunction(() => window.coverageRecordingHasBytes, null, { timeout: 10_000 });
      const live = await get('recording.status');
      assert.equal(live.phase, 'recording');
      assert.equal(live.id, id);
      const saved = await invoke('recording.stop', { id });
      assert.equal(saved.phase, 'saved');
      assert.equal(saved.id, id);
      assert.equal(saved.startedAt, live.startedAt);
      const { file } = saved;
      assert.deepEqual(await get('recording.status'), saved);
      const libraryId = file.reference.slice(4);
      const stored = sql('app.db', 'SELECT name, sha256, source, mime FROM library_items WHERE id = ?', [libraryId]);
      assert.equal(stored.name, file.name);
      assert.equal(stored.source, 'meeting-recording');
      assert.equal(stored.mime, 'audio/webm');
      const bytes = await readFile(join(fixture.host.profile, 'library', stored.sha256));
      assert.equal(bytes.subarray(0, 4).toString('hex'), '1a45dfa3');
      assert.ok(bytes.byteLength > 100);
      assert.deepEqual(await invoke('recording.open', { reference: file.reference }), file);
      await waitForRecordHref(fixture, file.path);
      const discarded = await approval(() => invoke('recording.discard', { id }), { title: 'Discard microphone recording?' });
      assert.deepEqual(discarded, { phase: 'idle' });
      assert.deepEqual(await get('recording.status'), { phase: 'idle' });
      assert.equal(sql('app.db', 'SELECT record_id FROM trash_items WHERE record_id = ?', [libraryId]).record_id, libraryId);
      assert.equal(sql('app.db', 'SELECT record_id FROM trash_items WHERE record_id = ?', [decoy.slice(4)]), undefined);
    }).finally(() => fixture.page.evaluate(() => window.restoreCoverageRecording?.()));
  });

test('Recording review shares only the selected transcript with the current chat after confirmation',
  ['recording.prepareReview'], async () => {
    const name = 'Coverage selected transcript.txt';
    const reference = await importText(name);
    const decoy = await importText('Coverage backup transcript.txt');
    const priorChats = sql('chats.db', 'SELECT id FROM ai_chats', [], 'all').map(({ id }) => id);
    await fixture.page.evaluate((reference) => { window.coverageReference = reference; }, reference);
    try {
      await run(async ({ invoke }) => {
        const result = await approval(() => invoke('recording.prepareReview', { reference }),
          { title: 'Share transcript with this chat?', detail: name });
        assert.deepEqual(result, { reference, name, path: '#/library/' + reference.slice(4) });
        const currentChats = sql('chats.db', 'SELECT id FROM ai_chats', [], 'all').map(({ id }) => id).filter((id) => !priorChats.includes(id));
        assert.equal(currentChats.length, 1);
        const selectedRows = sql('chats.db', 'SELECT conversation_id, reference FROM desktop_chat_references WHERE reference = ? OR reference = ?',
          [reference, decoy], 'all');
        assert.deepEqual(selectedRows.map((row) => ({ ...row })), [{ conversation_id: currentChats[0], reference }]);
      });
    } finally {
      await fixture.page.evaluate(() => { delete window.coverageReference; });
    }
  });
