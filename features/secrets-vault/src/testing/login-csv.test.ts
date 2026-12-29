import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LoginSummary } from '@difm/contracts';
import { exportLogins, planLoginImport } from '../tools/login-csv.ts';

const saved: LoginSummary = {
  id: '00000000-0000-4000-8000-000000000001', name: 'Studio', url: 'https://studio.example.test/previous',
  username: 'sample', note: '', extraOrigins: ['https://other.example.test'], revision: 7,
  createdAt: '2026-12-01T00:00:00Z', lastUsed: null,
};
const publicText = (value: string) => value;
const header = 'name,url,username,password,note\r\n';

test('login preview marks same-origin accounts and suppresses credentials in invalid rows', () => {
  const csv = '\uFEFF' + header + [
    'Studio,https://studio.example.test/next?draft=1,sample,fixture-first',
    '',
    'Archive,https://archive.example.test,another,fixture-second',
    'Archive,https://archive.example.test/sign-in,another,fixture-third',
    'Exposed,https://sample.example.test,else,fixture-quoted,contains fixture-quoted',
    'Insecure,http://sample.example.test,reader,fixture-fourth',
  ].join('\r\n');
  const result = planLoginImport({ csv, rows: [saved], duplicates: 'skip' }, publicText);
  assert.deepEqual(result.rows, [
    { line: 2, site: 'https://studio.example.test', username: 'sample', status: 'duplicate' },
    { line: 3, site: 'https://archive.example.test', username: 'another', status: 'new' },
    { line: 4, site: 'https://archive.example.test', username: 'another', status: 'duplicate' },
    { line: 5, site: '', username: '', status: 'invalid' },
    { line: 6, site: '', username: '', status: 'invalid' },
  ]);
  assert.deepEqual(result.writes, [{
    name: 'Archive', url: 'https://archive.example.test/', username: 'another', password: 'fixture-second', note: '', extraOrigins: [],
  }]);
});

test('replacement uses the saved revision and associated origins, and leaves ambiguous accounts alone', () => {
  const csv = header + 'Studio,https://studio.example.test/sign-in?session=fixture,sample,fixture-new,Updated\r\n';
  const accepted = planLoginImport({ csv, rows: [saved], duplicates: 'replace' }, publicText);
  assert.deepEqual(accepted.writes, [{
    name: 'Studio', url: 'https://studio.example.test/sign-in', username: 'sample',
    password: 'fixture-new', note: 'Updated', extraOrigins: saved.extraOrigins, version: { id: saved.id, expectedRevision: 7 },
  }]);

  const ambiguous = planLoginImport({ csv, rows: [saved, { ...saved, id: '00000000-0000-4000-8000-000000000002' }],
    duplicates: 'replace' }, publicText);
  assert.deepEqual(ambiguous.rows.map(({ status }) => status), ['duplicate']);
  assert.deepEqual(ambiguous.writes, []);
});

test('malformed input, missing required columns and oversized records return the same public error', () => {
  const parse = (csv: string) => planLoginImport({ csv, rows: [], duplicates: 'skip' }, publicText);
  const source = 'name,https://studio.example.test,reader,';
  for (const csv of ['', 'url,username,note\r\n', header + source + '"fixture-private',
    header + source + 'x'.repeat(64_001), header + (source + 'fixture\r\n').repeat(2_001)]) {
    assert.throws(() => parse(csv), (error: unknown) => error instanceof Error &&
      /Choose a valid .* passwords CSV\./u.test(error.message) && error.cause === undefined);
  }
});

test('CSV export round-trips quotes and multiline notes with a hostname for an unnamed login', () => {
  const csv = exportLogins([{ summary: { ...saved, name: '', note: 'First line\r\n"Second" line' }, password: 'fixture-"quoted"' }]);
  assert.ok(csv.startsWith(header));
  assert.ok(csv.endsWith('\r\n'));
  const { writes } = planLoginImport({ csv, rows: [], duplicates: 'skip' }, publicText);
  assert.deepEqual(writes, [{
    name: 'studio.example.test', url: saved.url, username: saved.username, password: 'fixture-"quoted"',
    note: 'First line\r\n"Second" line', extraOrigins: [],
  }]);
});
