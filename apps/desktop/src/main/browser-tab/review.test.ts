import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { CommandRegistry } from '@difm/commands';
import type { AskChatApproval, CommandCaller } from '@difm/contracts';
import { registerBrowserReview } from './wiring.ts';

type Scope = NonNullable<CommandCaller['chatScope']>;

const input = { url: 'https://shop.example.com/cart', action: 'Buy the sample for $10' };

function fixture(answer = true) {
  const registry = new CommandRegistry<CommandCaller>({ newId: randomUUID, now: Date.now, log: () => {},
    approve: async () => assert.fail('The review command raises its own card.') });
  registerBrowserReview(registry);
  const cards: Parameters<AskChatApproval>[0][] = [];
  const approveInChat: AskChatApproval = async (proposal) => { cards.push(proposal); return answer; };
  const review = (scope: Partial<Record<keyof Scope, unknown>>, actor: CommandCaller['actor'] = 'agent') => registry.invoke('action.reviewBrowser', input, {
    actor, origin: actor === 'agent' ? 'ai-run' : 'renderer', scope: 'chat', turn: randomUUID(), signal: new AbortController().signal,
    chatScope: { browserChat: true, browserControl: 'playwright', approveInChat, ...scope } as Scope,
  } as CommandCaller);
  return { review, cards };
}

test('each interactive browser path can put a spending action on a card', async () => {
  const { review, cards } = fixture();
  for (const browserControl of ['ainsep', 'claude-in-chrome', 'codex-browser', 'playwright'] as const) {
    assert.deepEqual(await review({ browserControl }), { approved: true }, browserControl);
  }
  assert.equal(cards.length, 4);
  assert.deepEqual(cards[0]!.details, [{ label: 'Destination', value: input.url }, { label: 'Action', value: input.action }]);
});

test('a run that may not ask gets no card and no approval', async () => {
  const { review, cards } = fixture();
  const refused: [string, Partial<Record<keyof Scope, unknown>>][] = [
    ['no browser', { browserControl: 'none' }],
    ['not a browser chat', { browserChat: false }],
    ['scheduled read-only access', { browserControl: 'claude-in-chrome', browserAccess: 'read-only' }],
    ['scheduled full access', { browserControl: 'claude-in-chrome', browserAccess: 'full' }],
    ['scheduled with access off', { browserControl: 'codex-browser', browserAccess: 'none' }],
  ];
  for (const [name, scope] of refused) assert.deepEqual(await review(scope), { approved: false }, name);
  assert.deepEqual(await review({}, 'user'), { approved: false }, 'not the assistant');
  assert.equal(cards.length, 0);
});

test('a declined card is not an approval', async () => {
  const { review, cards } = fixture(false);
  assert.deepEqual(await review({}), { approved: false });
  assert.equal(cards.length, 1);
});
