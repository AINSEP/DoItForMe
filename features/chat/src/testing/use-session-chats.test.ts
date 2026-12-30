import assert from 'node:assert/strict';
import { it } from 'node:test';
import { sampleStep } from '../react/use-session-chats.ts';

const idle = { busy: false, loading: false, empty: false };

it('starts a bare new chat only where the New chat button would', () => {
  assert.equal(sampleStep({ ...idle, prompt: '' }), 'create');
  assert.equal(sampleStep({ ...idle, prompt: '', empty: true }), 'skip');
  assert.equal(sampleStep({ ...idle, prompt: '', busy: true }), 'skip');
  assert.equal(sampleStep({ ...idle, prompt: '', loading: true, empty: true }), 'wait');
});

it('keeps a drafted example until the chat is free, even on an empty chat', () => {
  assert.equal(sampleStep({ ...idle, prompt: 'Plan my week', empty: true }), 'create');
  assert.equal(sampleStep({ ...idle, prompt: 'Plan my week', busy: true }), 'wait');
});
