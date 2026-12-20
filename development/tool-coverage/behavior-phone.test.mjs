import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { after, before } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { createFixture } from './fixture.mjs';
import { credential, telegramFixture } from './fixture-telegram.mjs';
import { coverageTests } from './record.mjs';

const directory = process.env.DIFM_COVERAGE_EVIDENCE;
const telegram = telegramFixture();
let server;
let phone;
const test = coverageTests(directory, () => phone?.page);

before(async () => {
  server = createServer(async (request, response) => {
    response.setHeader('Content-Type', 'application/json');
    try { response.end(await telegram.respond(request)); }
    catch (error) { response.writeHead(400).end(JSON.stringify({ ok: false, error: error.message })); }
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  phone = await createFixture(directory, 'phone', {
    withCompanion: false, telegramOrigin: 'http://127.0.0.1:' + server.address().port,
  });
});

after(async () => {
  try { await phone?.close(); }
  finally {
    if (server?.listening) await new Promise((resolve) => server.close(resolve));
  }
});

test('Save a CSV attachment during a paired phone run and deliver its exact bytes',
  ['phone.saveAttachment'], async () => {
    try { await verifyPhoneAttachment(); }
    catch (error) {
      const runs = await phone.page.evaluate(() => window.difm.phoneRuns.list({}));
      throw new Error(JSON.stringify({ error: error.message, runs, polls: telegram.polls, host: phone.host.errors() }), { cause: error });
    }
  });

async function verifyPhoneAttachment() {
  const { challenge, account } = await phone.page.evaluate(async (credential) => {
    await window.difm.chat.saveSelection({ agentId: 'claude' });
    const request = (input) => window.difm.messaging.request({ id: 'telegram', ...input });
    await request({ action: 'connect', credential });
    return request({ action: 'pair' });
  }, credential);
  assert.equal(account.label, 'tool_coverage_bot');
  telegram.send('/pair ' + challenge.code);
  await waitForPairing();

  const name = 'Harbor seats.csv';
  await phone.phoneTurn(telegram.send, async (turn) => {
    const result = await turn.call('execute_delegated_tool', { toolId: 'phone.saveAttachment',
      input: { name, format: 'csv', rows: [['Session', 'Seats'], ['Morning', '4']] },
    });
    assert.equal(result.name, name);
  });
  for (let n = 0; n < 80 && !telegram.attachments.length; n++) await delay(250);
  assert.deepEqual(telegram.attachments, [
    { chatId: '81', name, mime: 'text/csv', content: '"Session","Seats"\r\n"Morning","4"\r\n' },
  ]);
}

async function waitForPairing() {
  // Wait for the status RPC itself. A Promise returned to Playwright's
  // waitForFunction can resolve false after already satisfying its truthiness check.
  for (let attempt = 0; attempt < 60; attempt++) {
    const status = await phone.page.evaluate(() => window.difm.messaging.request({ id: 'telegram', action: 'status' }));
    if (status.paired) return;
    await delay(250);
  }
  assert.fail('The loopback Telegram chat did not pair');
}
