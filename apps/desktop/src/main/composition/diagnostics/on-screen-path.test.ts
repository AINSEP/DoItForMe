import assert from 'node:assert/strict';
import { it } from 'node:test';
import { ToolInputError } from '@jini-ai/core';
import { forgetSecret, redactSecrets, rememberSecret } from '../../../contracts/redaction.ts';
import { redactChatCredentials } from '../../../contracts/chat-credentials.ts';
import { makeReporter } from './reporter.ts';

const paths = '/Users/sam/Documents/report.pdf and /home/sam/notes.txt';

it('keeps a file path readable in an on-screen error', () => {
  const { reporter } = makeReporter({ ports: {}, version: '1', persist: () => {} });
  const failure = reporter.describe({ operation: 'files.open', step: 'run', scope: 'desktop',
    error: new ToolInputError({ message: `Could not open ${paths}` }),
    fallback: { message: `Could not open ${paths}`, action: 'Try again.' } } as Parameters<typeof reporter.describe>[0]);
  assert.match(failure.error.message, new RegExp(paths));
});

it('keeps code typed in a chat message and still masks it in logs and saved errors', () => {
  const typed = 'Why does <input type="password" value={value} /> with password={value} not update?';
  assert.deepEqual(redactChatCredentials({ text: typed }), { text: typed, secretRedacted: false, count: 0 });
  assert.equal(redactSecrets({ input: 'password={value}' }), 'password=[REDACTED:labeled_secret]');
});

it('still masks a value that only looks like a template in chat', () => {
  for (const typed of ['password={"abc123def456"}', 'password=hunter2secret99', 'password={value} password=hunter2secret99']) {
    const { text, secretRedacted } = redactChatCredentials({ text: typed });
    assert.equal(secretRedacted, true, typed);
    assert.doesNotMatch(text, /abc123def456|hunter2secret99/u);
  }
});

it('masks a saved value in chat even when it sits between braces', (context) => {
  rememberSecret('madeUpSavedValue', 'test-record');
  context.after(() => forgetSecret('test-record'));
  const { text } = redactChatCredentials({ text: 'password={madeUpSavedValue}' });
  assert.doesNotMatch(text, /madeUpSavedValue/u);
});
