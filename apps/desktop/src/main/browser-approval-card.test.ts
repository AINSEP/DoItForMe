import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCliApprovals, createChatApprovalCards } from '@difm/chat/adapters';
import { approvalAnswer } from '@difm/contracts';
import { SURFACE_EXCHANGE_ID_PARAM } from '@jini-ai/core';
import { parseUIResource } from '@jini-ai/protocol/mcp-ui';
import { chromium } from 'playwright-core';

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
  // The chat starts the frame at the height the card asks for, and shows at most 380px of it.
  const [, asked] = (resource?._meta?.['mcpui.dev/ui-preferred-frame-size'] ?? []) as string[];
  assert.ok(asked);
  const page = await browser.newPage({ viewport: { width: 640, height: Math.min(Number.parseInt(asked, 10), 380) } });
  await page.setContent(markup);
  const hidden = await page.locator('.mcpui-confirmation-content').evaluate((rows) => rows.scrollHeight - rows.clientHeight);
  assert.ok(hidden <= 0, `every open row shows without scrolling (${hidden}px hidden)`);
  // What the person sees before opening anything.
  const open = await page.locator('body').innerText();
  assert.match(open, /delete_drafts/u);
  assert.doesNotMatch(open, /querySelectorAll|^script$|View raw/mu);
  assert.doesNotMatch(open, /Not shown above/u);
  assert.match(await page.locator('body').textContent() ?? '', /querySelectorAll/u, 'the script stays available under Details');
  cards.answer(approvalAnswer.parse({ conversationId: turn.threadId, answer: { [SURFACE_EXCHANGE_ID_PARAM]: id, decision: 'cancel' } }));
  assert.equal((await result).approved, false);
});
