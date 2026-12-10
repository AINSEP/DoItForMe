import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mcpFailure } from '../core/mcp-failure.ts';

test('connection errors map to fixed reasons, never the raw text', () => {
  assert.deepEqual(mcpFailure(new Error('connect timed out after 60000ms')), { reason: 'timeout', seconds: 60 });
  assert.deepEqual(mcpFailure(new Error("mcp-federation: session is closed (child process error: spawn nope ENOENT)")), { reason: 'not-found' });
  assert.deepEqual(mcpFailure(new Error('mcp-federation: session closed before the request completed (child process exited (code=1, signal=null))')), { reason: 'stopped' });
  assert.deepEqual(mcpFailure(new Error("mcp-federation: the server answered 'initialize' with HTTP 404")), { reason: 'http', status: 404 });
  assert.deepEqual(mcpFailure(new Error('fetch failed', { cause: Object.assign(new Error('connect'), { code: 'ECONNREFUSED' }) })), { reason: 'unreachable' });
  assert.deepEqual(mcpFailure(new Error('token sk-secret-123 rejected')), { reason: 'unknown' });
  assert.deepEqual(mcpFailure(new Error('anything'), { launchUnavailable: true }), { reason: 'not-found' });
});
