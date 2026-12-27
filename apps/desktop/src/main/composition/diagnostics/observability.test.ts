import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createDiagnostics } from './index.ts';

test('local observability finds a masked server error by its reference and passes its self-test', async () => {
  const userData = await mkdtemp(join(tmpdir(), 'difm-observability-'));
  const diagnostics = await createDiagnostics({ userData, version: 'test', role: 'site-server' });
  try {
    const server = diagnostics.localObservability!;
    const email = 'example-person@example.invalid';
    const { errorId } = diagnostics.record({ operation: 'diagnostics.fixture', error: new Error('Fixture failure for ' + email) });
    const recorded = await server.reader.readError!({ errorId });
    assert.match(recorded.row?.message ?? '', /Fixture failure/u);
    assert.ok(!JSON.stringify(recorded).includes(email));
    const selfTest = await server.selfTest!();
    assert.deepEqual([selfTest.saved, selfTest.readBack, selfTest.secretMasked, selfTest.emailMasked], Array(4).fill('pass'));
    assert.deepEqual(await server.exportStatus(), []);
  } finally {
    await diagnostics.closeTraces();
    await rm(userData, { recursive: true, force: true });
  }
});
