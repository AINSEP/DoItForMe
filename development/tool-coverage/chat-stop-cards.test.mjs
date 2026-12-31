// Chat behaviour a person sees, against the built web host and the synthetic engine.
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { captureFailure, publish } from './artifacts.mjs';
import { createFixture } from './fixture.mjs';
import { visitRoute } from '../../evals/lib/route-url.mjs';

let fixture;
let directory;
before(async () => {
  directory = process.env.DIFM_COVERAGE_EVIDENCE ?? await mkdtemp(join(tmpdir(), 'difm-chat-evidence-'));
  fixture = await createFixture(directory, 'chat-stop-cards', { withCompanion: false });
});
after(async () => {
  await fixture?.close();
  if (!process.env.DIFM_COVERAGE_EVIDENCE) await rm(directory, { recursive: true, force: true });
});

const chat = () => fixture.page.locator('section.difm-chat[data-view=page]:visible').first();
async function send(text) {
  const input = chat().locator('textarea.jini-composer-input');
  await input.fill(text);
  await input.press('Enter');
}

function observeChat(page) {
  return page.evaluateHandle(() => {
    const snapshot = () => {
      const panel = document.querySelector('section.difm-chat[data-view=page]');
      const input = panel?.querySelector('textarea.jini-composer-input');
      const send = panel?.querySelector('.jini-composer-send--send');
      const engine = panel?.querySelector('.jini-runtime-trigger');
      return {
        atMs: Math.round(performance.now()), route: location.pathname + location.search,
        conversationId: sessionStorage.getItem('difm-active-chat'),
        composer: input ? { disabled: input.disabled, readOnly: input.readOnly, draft: input.value } : null,
        sendDisabled: send?.disabled ?? null,
        stopVisible: Boolean(panel?.querySelector('.jini-composer-send--stop')?.getClientRects().length),
        engine: engine ? { label: engine.title, loading: engine.getAttribute('aria-busy') === 'true' } : null,
        notices: Array.from(panel?.querySelectorAll('.difm-chat-notices, .jini-chat-pane__status, .jini-chat-pane__error') ?? [],
          (node) => node.innerText),
        messages: Array.from(panel?.querySelectorAll('[data-message-id]') ?? [], (node) => ({
          id: node.dataset.messageId, status: node.dataset.runStatus, text: node.innerText,
        })),
      };
    };
    const submissions = [];
    const onKeyDown = (event) => {
      if (event.key === 'Enter' && event.target.matches?.('section.difm-chat[data-view=page] textarea.jini-composer-input')) {
        submissions.push(snapshot());
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return { read: () => ({ submissions, failure: snapshot() }), close: () => document.removeEventListener('keydown', onKeyDown, true) };
  });
}

async function captureChatFailure(observer) {
  await captureFailure(fixture.page, directory, 'stop-then-send');
  if (!observer) return;
  try {
    const state = await observer.evaluate((observer) => observer.read());
    console.warn('Chat fixture state:', JSON.stringify(state));
    await publish(join(directory, 'stop-then-send.json'), state);
  } catch (error) {
    console.warn('Could not capture chat fixture state:', error.message);
  }
}

test('a stopped long answer is kept as context and only the next message is answered', async () => {
  let observer;
  try {
    observer = await observeChat(fixture.page);
    await visitRoute({ page: fixture.page, route: '/chat' });
    await send('tool-coverage long answer about the harbour');
    await chat().getByText('Long answer, part one of many.', { exact: false }).waitFor({ timeout: 20_000 });
    await chat().locator('button.jini-composer-send--stop').click();
    await chat().locator('button.jini-composer-send--stop').waitFor({ state: 'hidden', timeout: 20_000 });
    await send('tool-coverage next question about the lighthouse');
    // A message sent right after Stop may wait in the queue for the person to release it.
    const resume = chat().getByRole('button', { name: 'Continue queue' });
    const answer = chat().getByText('Only the new question is answered.');
    await resume.or(answer).first().waitFor({ timeout: 20_000 });
    if (await resume.isVisible()) await resume.click();
    await answer.waitFor({ timeout: 20_000 });
    const { prompt } = JSON.parse(await readFile(join(fixture.root, 'next-prompt.json'), 'utf8'));
    // The stopped run's session is resumed, so the engine gets the new message alone.
    assert.match(prompt, /tool-coverage next question about the lighthouse/u);
    assert.doesNotMatch(prompt, /harbour/u);
    assert.equal(await chat().getByText('Only the new question is answered.').count(), 1);
  } catch (error) {
    await captureChatFailure(observer);
    throw error;
  } finally {
    await observer?.evaluate((observer) => observer.close()).catch(() => {});
    await observer?.dispose().catch(() => {});
  }
});

test('each card of a turn with several approvals keeps its own outcome after a reload', async () => {
  try {
    await fixture.turn(async ({ call, callRaw, approve }) => {
      const invoke = (toolId, input) => call('execute_delegated_tool', { toolId, input });
      for (const [title, decision] of [['Kept harbour note', 'cancel'], ['Removed lighthouse note', 'confirm']]) {
        const note = await invoke('note.create', { title, body: title });
        const remove = { toolId: 'note.remove', input: { id: note.id, revision: note.revision } };
        await Promise.all([callRaw('execute_delegated_tool', remove), approve([title], decision)]);
      }
    });
    // Cards draw in the app's own sandbox page, served on the other loopback name of the same host.
    const sandbox = fixture.host.url.replace('localhost', '127.0.0.1');
    await fixture.page.route((url) => url.origin === sandbox, (route) => route.continue());
    await visitRoute({ page: fixture.page, route: '/chat' });
    await fixture.page.reload();
    await fixture.page.getByRole('button', { name: /^tool-coverage fixture/u }).first().click();
    await chat().locator('iframe').nth(1).waitFor({ timeout: 20_000 });
    await expectCards('Approval declined.', 'Approval granted.');
  } catch (error) {
    await captureFailure(fixture.page, directory, 'cards-after-reload');
    throw error;
  }
});

async function expectCards(...expected) {
  let texts = [];
  for (let attempt = 0; attempt < 50; attempt++) {
    texts = await Promise.all(fixture.page.frames().slice(1).map((frame) => frame.evaluate(() => document.body?.innerText ?? '').catch(() => '')));
    texts = texts.filter((text) => text.includes('Move'));
    if (texts.length === expected.length) break;
    await fixture.page.waitForTimeout(200);
  }
  assert.equal(texts.length, expected.length, JSON.stringify(texts));
  for (const [index, outcome] of expected.entries()) assert(texts[index].includes(outcome), JSON.stringify(texts));
}

// Task names that carry a tooltip are buttons in a table or column, not the kit's floating bubble.
test('a button with the shared tooltip class stays where the layout puts it', async () => {
  const position = await fixture.page.evaluate(() => {
    const button = document.createElement('button');
    button.className = 'difm-task-name jini-tooltip';
    button.dataset.tooltip = 'Waiting';
    document.body.append(button);
    const { position } = getComputedStyle(button);
    button.remove();
    return position;
  });
  assert.equal(position, 'static');
});
