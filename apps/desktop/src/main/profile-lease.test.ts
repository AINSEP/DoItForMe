import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it, type TestContext } from 'node:test';
import { claimProfile, ProfileInUse } from './profile-lease.ts';

function profile(context: TestContext) {
  const userData = mkdtempSync(path.join(tmpdir(), 'difm-profile-'));
  context.after(() => rmSync(userData, { recursive: true, force: true }));
  return { userData, record: path.join(userData, '.difm-running.json') };
}

function claim(context: TestContext, userData: string) {
  const exits: (() => void)[] = [];
  const lease = claimProfile({ userData, mode: 'Desktop' }, { onExit: (release: () => void) => { exits.push(release); return process; } } as never);
  context.after(() => { for (const release of exits) release(); });
  return lease;
}

// Jini writes the record atomically and refuses one it cannot read, so that two processes can never
// share a data folder. It is left exactly as found.
for (const [name, content] of [['an empty', ''], ['a half-written', '{"pid":41,"port":0,"app":"Desk']] as const) {
  it(`refuses ${name} running record and leaves it unchanged`, (context) => {
    const { userData, record } = profile(context);
    writeFileSync(record, content);
    assert.throws(() => claim(context, userData), /running lock is unreadable/u);
    assert.equal(readFileSync(record, 'utf8'), content);
  });
}

it('starts after a forced quit left an empty write lock behind', (context) => {
  const { userData, record } = profile(context);
  writeFileSync(`${record}.lock`, '');
  const longAgo = new Date(Date.now() - 120_000);
  utimesSync(`${record}.lock`, longAgo, longAgo);
  claim(context, userData);
  assert.equal(JSON.parse(readFileSync(record, 'utf8')).pid, process.pid);
});

it('still refuses a profile whose owner is running', (context) => {
  const { userData, record } = profile(context);
  claim(context, userData);
  const before = readFileSync(record, 'utf8');
  assert.throws(() => claim(context, userData), ProfileInUse);
  assert.equal(readFileSync(record, 'utf8'), before);
});
