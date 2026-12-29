import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCliApprovals, createChatApprovalCards } from '@difm/chat/adapters';
import { approvalAnswer } from '@difm/contracts';
import { SURFACE_EXCHANGE_ID_PARAM } from '@jini-ai/core';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { chromium, type Frame, type Page } from 'playwright-core';

/** The chat's half of the card's protocol: answer the handshake and give the frame the height it reports. */
async function showAsChatDoes(page: Page, markup: string, startHeight: string) {
  await page.setContent('<body style="margin:0"><iframe style="display:block;border:0;width:100%"></iframe></body>');
  await page.evaluate(({ markup: html, height }) => {
    const frame = document.querySelector('iframe')!;
    frame.style.height = height;
    window.addEventListener('message', ({ data, source }) => {
      if (source !== frame.contentWindow) return;
      if (data.method === 'ui/initialize') frame.contentWindow!.postMessage({ jsonrpc: '2.0', id: data.id, result: {} }, '*');
      if (data.method === 'ui/notifications/size-changed') frame.style.height = data.params.height + 'px';
    });
    frame.srcdoc = html;
  }, { markup, height: startHeight });
  const card = await (await page.waitForSelector('iframe')).contentFrame();
  assert.ok(card);
  await card.waitForSelector('.mcpui-confirmation-content');
  return card;
}

const frameHeight = (page: Page) => page.locator('iframe').evaluate((frame) => frame.getBoundingClientRect().height);

// Opening Details grows the frame and shows every argument of the call, including those with no open row.
async function assertDetailsShowEveryArgument(page: Page, card: Frame, script: string) {
  const closed = await frameHeight(page);
  await card.locator('.mcpui-technical-details > summary').click();
  await page.waitForFunction((height) => document.querySelector('iframe')!.getBoundingClientRect().height > height, closed);
  // Nothing under Details is left to scroll for: the frame grew by all of it.
  await card.waitForFunction(() => {
    const pane = document.querySelector('.mcpui-confirmation-content')!;
    return pane.scrollHeight <= pane.clientHeight;
  });
  const disclosed = card.locator('.mcpui-technical-details .mcpui-detail-group > .mcpui-detail-row');
  assert.deepEqual((await disclosed.allInnerTexts()).map((row) => row.replace(/\s+/gu, ' ').trim()),
    ['Script ' + script.replace(/\s+/gu, ' '), 'Tab ID 7', 'Timeout ms 30000', 'Coordinate 10, 20']);
  for (const row of await disclosed.locator('dd').all()) {
    await row.scrollIntoViewIfNeeded();
    assert.ok(await row.evaluate((value) => {
      const box = value.getBoundingClientRect();
      return value.contains(document.elementFromPoint(box.x + 2, box.y + box.height / 2));
    }), 'each argument can be scrolled into view');
  }
}

test('a tool card keeps a script under Details and adds no list of argument names', async (context) => {
  const cards = createChatApprovalCards();
  let resolveOpened: (value: unknown) => void = () => {};
  const openedPromise = new Promise<unknown>((resolve) => { resolveOpened = resolve; });
  const { signal } = new AbortController();
  const turn = { owner: 'app', threadId: 'synthetic-chat', runId: 'synthetic-run', messageId: 'synthetic-reply',
    lifetime: signal, terminal: false, approvalOpened: (value: unknown) => resolveOpened(value), approvalClosed: () => {} };
  const { ports } = createCliApprovals({ restricted: () => false,
    ask: (proposal) => cards.ask({ turn, record: () => {}, proposal }) });
  const script = "const rows = document.querySelectorAll('li.draft');\nrows.forEach((row) => row.remove());\nreturn rows.length;";
  const result = ports.personalToolApproval.approve({ callId: 'call', serverName: 'pages', toolName: 'delete_drafts',
    input: { script, tabId: 7, timeoutMs: 30_000, coordinate: [10, 20] } },
  { conversationId: turn.threadId, principalId: 'owner', turnId: turn.runId, signal });
  const resource = parseUIResource({ value: await openedPromise })?.resource;
  const markup = resource?.text;
  assert.ok(markup);
  const id = new RegExp(`"${SURFACE_EXCHANGE_ID_PARAM}":"([a-f0-9-]+)"`, 'u').exec(markup)?.[1];
  assert.ok(id);
  const browser = await chromium.launch({ executablePath: process.env.DIFM_CHROMIUM_PATH || process.env.DIFM_TEST_CHROMIUM || chromium.executablePath() });
  context.after(() => browser.close());
  // The chat starts the frame at the height the card asks for, then follows the card's size reports.
  const [, asked] = (resource?._meta?.['mcpui.dev/ui-preferred-frame-size'] ?? []) as string[];
  assert.ok(asked);
  const page = await browser.newPage({ viewport: { width: 640, height: 900 } });
  const card = await showAsChatDoes(page, markup, asked);
  await page.waitForTimeout(200);
  const hidden = await card.locator('.mcpui-confirmation-content').evaluate((rows) => rows.scrollHeight - rows.clientHeight);
  assert.ok(hidden <= 0, `every open row shows without scrolling (${hidden}px hidden)`);
  // What the person sees before opening anything.
  const open = await card.locator('body').innerText();
  assert.match(open, /delete_drafts/u);
  assert.doesNotMatch(open, /querySelectorAll|^script$|View raw/mu);
  assert.doesNotMatch(open, /Not shown above/u);
  assert.match(await card.locator('body').textContent() ?? '', /querySelectorAll/u, 'the script stays available under Details');
  await assertDetailsShowEveryArgument(page, card, script);
  cards.answer(approvalAnswer.parse({ conversationId: turn.threadId, answer: { [SURFACE_EXCHANGE_ID_PARAM]: id, decision: 'cancel' } }));
  assert.equal((await result).approved, false);
});

const approvalCases = [
  { toolName: 'table_operation', input: { operation: 'delete', id: 'row-1' }, asks: true },
  { toolName: 'generate_media', input: { prompt: 'A blue square' }, asks: true },
  { toolName: 'send_message', input: { recipient: 'test-recipient', body: 'Hello' }, asks: true },
  { toolName: 'get_table', input: { operation: 'delete' }, asks: false },
  { toolName: 'table_operation', input: { operation: 'update', id: 'row-1', title: 'Revised' }, asks: false },
  { toolName: 'generate_media_sitemap', input: {}, asks: false },
];

for (const { toolName, input, asks } of approvalCases) {
  test(`CLI approval wiring ${asks ? 'opens a card' : 'runs directly'} for ${toolName} ${JSON.stringify(input)}`, async () => {
    const cards: unknown[] = [];
    const { ports } = createCliApprovals({
      restricted: () => false,
      ask: async (proposal, runId) => {
        assert.equal(runId, 'run');
        cards.push({ id: proposal.descriptor.id, input: proposal.input });
        return false;
      },
    });
    const decision = await ports.personalToolApproval.approve({ callId: 'call', serverName: 'test', toolName, input },
      { conversationId: 'chat', principalId: 'owner', turnId: 'run', signal: new AbortController().signal });
    assert.equal(decision.approved, !asks);
    assert.deepEqual(cards, asks ? [{ id: `mcp__test__${toolName}`, input }] : []);
  });
}
