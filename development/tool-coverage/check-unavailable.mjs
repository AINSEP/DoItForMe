import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// Scope restrictions are normal. Only Jini's startup snapshot indicates broken definitions.
export function checkUnavailable(unavailable) {
  assert.deepEqual(unavailable, [], 'Unexpected unavailable assistant tools at startup');
}

if (import.meta.main) {
  const file = process.argv[2] ?? '.difm-integration/tool-coverage/tool-gaps.json';
  checkUnavailable(JSON.parse(await readFile(file, 'utf8')));
}
