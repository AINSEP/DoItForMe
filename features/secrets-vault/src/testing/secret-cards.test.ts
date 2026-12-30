import assert from 'node:assert/strict';
import test from 'node:test';
import { CredentialCardClosed } from '../core/vault-failure.ts';
import { keptCardLifetimeMs, keptCardLimit } from '../adapters/secret-card-late.ts';
import { memoryCardOutcomes } from '../adapters/secret-card-outcomes.ts';
import { createSecretCards } from '../adapters/secret-cards.ts';
import { credentialPrincipalId, tokenField } from '../core/secret-card-fields.ts';

type Cards = ReturnType<typeof createSecretCards>;
type Request = Parameters<Cards['ask']>[0]['request'];
type Saved = Parameters<Request['save']>[0];

const secret = 'sk-test-secret-value';
const form = { title: 'Test key', fields: [tokenField, { name: 'name', label: 'Name', required: true }], submitLabel: 'Save key' };

/** Opens one card, lets `act` end it, and returns the tool result with every card state the chat received. */
async function settle(act: (input: { cards: Cards; id: string; stop: () => void }) => void, {
  cards = createSecretCards(), save = async () => 'saved-id', principal = credentialPrincipalId,
}: { cards?: Cards; save?: Request['save']; principal?: string } = {}) {
  const controller = new AbortController();
  const states: string[] = [];
  let cardId = '';
  const result = await cards.ask({
    request: { form, save },
    context: { executionId: 'execution', principal: { id: principal, roles: ['owner'] }, run: { id: 'run' }, input: {}, signal: controller.signal },
    options: { emitSurface: async ({ payload }) => {
      const { difmSecretCard } = payload['resource'] as { difmSecretCard: { id: string; status: string } };
      states.push(difmSecretCard.status);
      cardId = difmSecretCard.id;
      if (difmSecretCard.status === 'pending') setImmediate(() => act({ cards, id: difmSecretCard.id, stop: () => controller.abort() }));
    } },
  });
  return { result, states, cards, id: cardId };
}

/** A card whose assistant turn ended before the person answered. */
const abandoned = (options?: Parameters<typeof settle>[1]) => settle(({ stop }) => stop(), options);
const answer = (id: string) => ({ id, value: secret, fields: { name: 'work' } });

test('a card whose call ends before it is answered stays fillable and saves once', async () => {
  const saved: Saved[] = [];
  const { result, states, cards, id } = await abandoned({ save: async (input) => { saved.push(input); return 'saved-id'; } });
  assert.deepEqual(result, { status: 'expired' });
  assert.deepEqual(states, ['pending']);
  assert.deepEqual(cards.status({ id }), { status: 'pending' });
  await cards.answer(answer(id));
  assert.equal(saved.length, 1);
  assert.equal(saved[0]!.value, secret);
  assert.deepEqual(saved[0]!.fields, { name: 'work' });
  assert.equal(saved[0]!.signal.aborted, false);
  assert.deepEqual(cards.status({ id }), { status: 'saved' });
  await assert.rejects(cards.answer(answer(id)), /Credential card has closed\./u);
});

test('a second answer while a late save is running is refused', async () => {
  let release = () => {};
  let saves = 0;
  const { cards, id } = await abandoned({ save: () => new Promise((resolve) => { saves += 1; release = () => resolve('saved-id'); }) });
  const first = cards.answer(answer(id));
  await assert.rejects(cards.answer(answer(id)), /Credential card has closed\./u);
  assert.deepEqual(cards.status({ id }), { status: 'pending' });
  release();
  await first;
  assert.equal(saves, 1);
});

test('a late save that fails is reported as failed without the value', async () => {
  const reports: unknown[] = [];
  const cards = createSecretCards({ report: (entry) => reports.push(entry) });
  const { id } = await abandoned({ cards, save: async ({ value }) => { throw new Error(`rejected ${value}`); } });
  await cards.answer(answer(id));
  assert.deepEqual(cards.status({ id }), { status: 'failed' });
  assert.equal(reports.length, 1);
  assert.ok(!String((reports[0] as { error: Error }).error).includes(secret));
});

test('a late save that ran out of time is recorded as a timeout without the value', async () => {
  const reports: unknown[] = [];
  const cards = createSecretCards({ report: (entry) => reports.push(entry) });
  const { id } = await abandoned({ cards, save: async ({ value }) => { throw new DOMException(`slow ${value}`, 'TimeoutError'); } });
  await cards.answer(answer(id));
  assert.deepEqual(cards.status({ id }), { status: 'failed' });
  assert.equal(String((reports[0] as { error: Error }).error), 'TimeoutError: Could not save the credential.');
});

test('an incomplete late answer is refused and the card stays fillable', async () => {
  const { cards, id } = await abandoned({ save: async () => assert.fail('must not save') });
  await assert.rejects(cards.answer({ id, value: secret }), /field is missing/u);
  await assert.rejects(cards.answer({ id, value: ' ', fields: { name: 'work' } }), /field is missing/u);
  assert.deepEqual(cards.status({ id }), { status: 'pending' });
});

test('a late cancel saves nothing and closes the card', async () => {
  const { cards, id } = await abandoned({ save: async () => assert.fail('must not save') });
  await cards.answer({ id, value: null });
  assert.deepEqual(cards.status({ id }), { status: 'closed' });
  await assert.rejects(cards.answer(answer(id)), /Credential card has closed\./u);
});

test('a card the person cancels as the run stops cannot be reopened', async () => {
  const { result, cards, id } = await settle(({ cards, id, stop }) => {
    void cards.answer({ id, value: null });
    stop();
  });
  assert.deepEqual(result, { status: 'expired' });
  assert.deepEqual(cards.status({ id }), { status: 'expired' });
  await assert.rejects(cards.answer(answer(id)), /Credential card has closed\./u);
});

test('a card answered during the call saves through the call', async () => {
  const { result, states, cards, id } = await settle(({ cards, id }) => { void cards.answer(answer(id)); });
  assert.deepEqual(result, { credentialId: 'saved-id' });
  assert.equal(states.at(-1), 'saved');
  assert.deepEqual(cards.status({ id }), { status: 'saved' });
});

test('only the desktop operator can leave a card to be answered later', async () => {
  const { cards, id } = await abandoned({ principal: 'someone-else' });
  assert.deepEqual(cards.status({ id }), { status: 'expired' });
  await assert.rejects(cards.answer(answer(id)), /Credential card has closed\./u);
});

test('a kept card expires', async () => {
  let time = 0;
  const cards = createSecretCards({ now: () => time });
  const { id } = await abandoned({ cards });
  time = keptCardLifetimeMs;
  assert.deepEqual(cards.status({ id }), { status: 'expired' });
  await assert.rejects(cards.answer(answer(id)), CredentialCardClosed);
  await assert.rejects(cards.answer(answer(id)), /Credential card has closed\./u);
});

test('the oldest kept card is dropped when there are too many', async () => {
  const cards = createSecretCards();
  const ids: string[] = [];
  for (let count = 0; count <= keptCardLimit; count += 1) ids.push((await abandoned({ cards })).id);
  assert.deepEqual(cards.status({ id: ids[0]! }), { status: 'expired' });
  assert.deepEqual(cards.status({ id: ids[1]! }), { status: 'pending' });
});

test('after a restart an outcome is remembered, an unanswered card is expired, and no secret is stored', async () => {
  const written: string[] = [];
  const memory = memoryCardOutcomes();
  const outcomes = { read: memory.read, write: (id: string, outcome: Parameters<typeof memory.write>[1]) => {
    written.push(`${id} ${outcome}`);
    memory.write(id, outcome);
  } };
  const cards = createSecretCards({ outcomes });
  const answered = (await abandoned({ cards })).id;
  const unanswered = (await abandoned({ cards })).id;
  await cards.answer(answer(answered));
  const restarted = createSecretCards({ outcomes });
  assert.deepEqual(restarted.status({ id: answered }), { status: 'saved' });
  assert.deepEqual(restarted.status({ id: unanswered }), { status: 'expired' });
  assert.deepEqual(written, [`${answered} saved`]);
});

test('a card the person cancels during the call is reported as closed', async () => {
  const { result, states, cards, id } = await settle(({ cards, id }) => { void cards.answer({ id, value: null }); });
  assert.deepEqual(result, { status: 'closed' });
  assert.equal(states.at(-1), 'closed');
  assert.deepEqual(cards.status({ id }), { status: 'closed' });
});

const unwritable = { read: () => undefined, write: () => { throw new Error(`disk error near ${secret}`); } };

test('a late save still reads as saved when its outcome cannot be written', async () => {
  const reports: { error: unknown }[] = [];
  const cards = createSecretCards({ outcomes: unwritable, report: (entry) => reports.push(entry) });
  const { id } = await abandoned({ cards });
  await cards.answer(answer(id));
  assert.deepEqual(cards.status({ id }), { status: 'saved' });
  assert.equal(reports.length, 1);
  assert.ok(!String(reports[0]!.error).includes(secret));
});

test('a live save still returns the credential when its outcome cannot be written', async () => {
  const cards = createSecretCards({ outcomes: unwritable });
  const { result } = await settle(({ cards, id }) => { void cards.answer(answer(id)); }, { cards });
  assert.deepEqual(result, { credentialId: 'saved-id' });
});

/** A card answered during the call, whose run is stopped while the save is still running. */
async function stoppedWhileSaving(finish: () => string) {
  const cards = createSecretCards();
  let id = '';
  let stopRun = () => {};
  const during: unknown[] = [];
  await settle(({ id: cardId, stop }) => {
    id = cardId;
    stopRun = stop;
    void cards.answer(answer(cardId));
  }, { cards, save: async () => {
    stopRun();
    during.push(cards.status({ id }));
    return finish();
  } });
  assert.deepEqual(during, [{ status: 'pending' }]);
  return cards.status({ id });
}

test('a run stopped during a save that then succeeds ends as saved', async () => {
  assert.deepEqual(await stoppedWhileSaving(() => 'saved-id'), { status: 'saved' });
});

test('a run stopped during a save that then fails ends as failed', async () => {
  assert.deepEqual(await stoppedWhileSaving(() => { throw new Error('rejected'); }), { status: 'failed' });
});
