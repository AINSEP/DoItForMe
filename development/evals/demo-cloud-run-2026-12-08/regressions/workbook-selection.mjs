// Run on the output of a fresh cloud fixture case without the user selection supplement.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const file = process.argv[2];
assert.ok(file, 'Supply the sheet-dock result.json from the opt-in Cloud harness');
const result = JSON.parse(readFileSync(file, 'utf8'));
assert.equal(result.id, 'demo-script-sheet-dock');
assert.ok(result.checks.some(({ name, pass }) => name === 'sql:Expenses B6 formula and cached value' && pass),
  'First confirm the same saved Expenses!B6 formula and its cached result');
const evidence = result.fixtureEvidence.find(({ id }) => id === 'xlsx');
assert.equal(evidence?.status, 'verified', 'The scripted assistant must show the exact renderer selection, even before any supplemental user check');
assert.equal(evidence.detail.selection.sheet, 'Expenses');
assert.equal(evidence.detail.selection.range, 'B6');
