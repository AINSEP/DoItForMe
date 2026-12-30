import assert from 'node:assert/strict';
import { test } from 'node:test';
import { redactData } from '@difm/contracts';

test('repeated field names and short values are checked once per disclosure', () => {
  let passes = 0;
  const options = { get exactSecrets() { passes++; return ['saved-vault-value-91827']; } };
  const rows = Array.from({ length: 200 }, (_, n) => ({ status: 'new', kind: 'to-do', note: 'saved-vault-value-91827', order: n }));
  const safe = redactData(rows, options);
  assert.ok(passes < 20, `${passes} redaction passes`);
  assert.equal(JSON.stringify(safe).includes('saved-vault-value-91827'), false);
  assert.equal(safe.length, 200);
});
