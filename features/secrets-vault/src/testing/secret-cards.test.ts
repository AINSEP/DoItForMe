import assert from 'node:assert/strict';
import test from 'node:test';
import { createSecretCards, credentialPrincipalId, tokenField } from '../adapters/secret-cards.ts';

type Cards = ReturnType<typeof createSecretCards>;

/** Opens one card, lets `act` end it, and returns the tool result with every card state the chat received. */
async function settle(act: (input: { cards: Cards; id: string; stop: () => void }) => void) {
  const cards = createSecretCards();
  const controller = new AbortController();
  const states: string[] = [];
  const result = await cards.ask({
    request: { form: { title: 'Test key', fields: [tokenField], submitLabel: 'Save key' }, save: async () => 'saved-id' },
    context: { executionId: 'execution', principal: { id: credentialPrincipalId, roles: ['owner'] }, run: { id: 'run' }, input: {}, signal: controller.signal },
    options: { emitSurface: async ({ payload }) => {
      const { difmSecretCard } = payload['resource'] as { difmSecretCard: { id: string; status: string } };
      states.push(difmSecretCard.status);
      if (difmSecretCard.status === 'pending') setImmediate(() => act({ cards, id: difmSecretCard.id, stop: () => controller.abort() }));
    } },
  });
  return { result, states };
}

test('a card whose call ends before it is answered is reported as expired', async () => {
  const { result } = await settle(({ stop }) => stop());
  assert.deepEqual(result, { status: 'expired' });
});

test('a card the person cancels is reported as closed, not expired', async () => {
  const { result, states } = await settle(({ cards, id }) => cards.answer({ id, value: null }));
  assert.deepEqual(result, { status: 'closed' });
  assert.equal(states.at(-1), 'closed');
});
