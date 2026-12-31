import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FAKE_SPEECH_RECOGNITION_SCRIPT } from '@jini-ai/voice/testing';
import { visitRoute } from '../../evals/lib/route-url.mjs';
import { createFixture } from './fixture.mjs';

async function hold(page, composer, settings) {
  await page.evaluate((options) => {
    window.__fakeSpeech = { ...options, startMs: 20, wordMs: 40 };
  }, settings);
  await composer.focus();
  await page.keyboard.press('End');
  await page.keyboard.down('Space');
  try {
    if (settings.error) {
      await page.getByText(/Microphone access was denied/u).first().waitFor();
    } else {
      await page.waitForFunction((words) => document.activeElement.value?.includes(words), settings.words);
    }
  } finally {
    await page.keyboard.up('Space');
  }
  // The button itself announces a failed hold until the next capture starts.
  const name = settings.error ? 'Microphone access was denied. Allow microphone access and try again.' : 'Hold to talk';
  const mic = page.getByRole('button', { name, exact: true });
  await mic.waitFor();
  assert.equal(await mic.getAttribute('aria-pressed'), 'false');
  assert.ok(await mic.isEnabled());
}

test('Typed spaces, dictation and a file stay with the draft through permission failure and reload', async () => {
  const fixture = await createFixture(process.env.DIFM_COVERAGE_EVIDENCE ?? '.difm-integration/tool-coverage', 'composer-input');
  const { page } = fixture;
  const button = (name) => page.getByRole('button', { name, exact: true });
  try {
    await page.addInitScript(FAKE_SPEECH_RECOGNITION_SCRIPT);
    await visitRoute({ page, route: '/chat' });
    await page.reload();
    const composer = page.getByRole('textbox', { name: /Ask the assistant/u });
    await composer.click();
    await page.keyboard.type('Pack a coat');
    assert.equal(await composer.inputValue(), 'Pack a coat');
    await hold(page, composer, { words: 'and gloves' });
    assert.equal(await composer.inputValue(), 'Pack a coat and gloves');
    await hold(page, composer, { error: 'not-allowed' });
    assert.equal(await composer.inputValue(), 'Pack a coat and gloves');
    await hold(page, composer, { words: 'for tomorrow' });
    const expected = 'Pack a coat and gloves for tomorrow';
    assert.equal(await composer.inputValue(), expected);
    await button('Add context').click();
    const [file] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('menuitem', { name: 'Attach files' }).click(),
    ]);
    await file.setFiles({ name: 'trip.txt', mimeType: 'text/plain', buffer: Buffer.from('Bring a map') });
    const remove = button('Remove trip.txt');
    await remove.waitFor();
    await page.reload();
    await remove.waitFor();
    assert.equal(await composer.inputValue(), expected);
    await remove.click();
    await remove.waitFor({ state: 'hidden' });
    await page.reload();
    await composer.waitFor();
    assert.equal(await composer.inputValue(), expected);
    assert.equal(await remove.count(), 0);
  } finally {
    await fixture.close();
  }
});

async function checkExample(page) {
  await visitRoute({ page, route: '/tasks?layout=board' });
  const draft = page.getByRole('textbox', { name: /Ask the assistant/u });
  const prompt = 'Draft a reply to my landlord and ask me before sending.';
  await page.getByRole('button', { name: /Use this example: Draft a reply to my landlord/u }).click();
  await page.waitForFunction((text) => [...document.querySelectorAll('textarea')].some((field) => field.value === text), prompt);
  await page.reload();
  await draft.waitFor();
  assert.equal(await draft.inputValue(), prompt);
  await draft.press('Control+End');
  await page.keyboard.type(' Keep it short.');
  await page.reload();
  assert.equal(await draft.inputValue(), prompt + ' Keep it short.');
}

test('A page example survives reload both before and after editing', async () => {
  const fixture = await createFixture(process.env.DIFM_COVERAGE_EVIDENCE ?? '.difm-integration/tool-coverage', 'example-draft');
  try {
    await checkExample(fixture.page);
  } finally {
    await fixture.close();
  }
});
