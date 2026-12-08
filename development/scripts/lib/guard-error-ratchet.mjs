import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compareDebt, exactRenames, snapshot } from './guard-ratchet.mjs';
import { git, sourceFiles } from './guard-source.mjs';
import { errorSource, scanErrors, scanErrorSource } from './guard-errors.mjs';

const adoption = 'ae8f2edbe914b3012d7d821ec150999f2c5735a4';
const baseline = 'development/quality/error-baseline.json';

function historicFindings(root) {
  const files = sourceFiles(root, adoption).filter(errorSource);
  const contents = execFileSync('git', ['cat-file', '--batch'], {
    cwd: root, input: files.map((file) => `${adoption}:${file}\n`).join(''), maxBuffer: 32 * 1024 * 1024,
  });
  let offset = 0;
  return files.flatMap((file) => {
    const end = contents.indexOf(10, offset);
    const header = /^\w+ blob (\d+)$/u.exec(contents.toString('utf8', offset, end));
    if (!header) throw new Error(`Cannot read R1d adoption source ${file}.`);
    offset = end + 1 + Number(header[1]) + 1;
    return scanErrorSource(file, contents.toString('utf8', end + 1, offset - 1));
  });
}

function snapshotAt(root, ref) {
  const object = `${ref}:${baseline}`;
  if (!git(root, ['ls-tree', '--name-only', ref, '--', baseline]).trim()) return;
  return decode(git(root, ['show', object]));
}

function decode(text) {
  const { source, findings } = JSON.parse(text);
  if (source !== adoption || !Array.isArray(findings)) throw new Error('Invalid R1d error allowance.');
  return findings;
}

export function checkErrorRatchet({ root, files, base, prepare }) {
  const file = path.join(root, baseline);
  const actual = scanErrors(root, files);
  const trustedBase = snapshotAt(root, base);
  const trusted = trustedBase ?? historicFindings(root);
  const head = snapshotAt(root, 'HEAD');
  const rowSnapshot = snapshot(actual, {}).findings;
  const proposed = prepare ? rowSnapshot : existsSync(file) ? decode(readFileSync(file, 'utf8')) : [];
  const compared = compareDebt({ actual, proposed, trusted, renames: exactRenames(root, trustedBase ? base : adoption) });
  if (head) compared.raised.push(...compareDebt({ actual: [], proposed, trusted: head, renames: exactRenames(root, 'HEAD') }).raised);
  const counts = (rows) => Object.fromEntries(['catch-uses-error', 'specific-copy', 'catch-reporter-copy']
    .map((name) => [name, rows.filter(({ rule }) => rule === `errors/${name}`).length]));
  console.log('R1d error guard', JSON.stringify({ before: counts(trusted), current: counts(actual) }));
  const issues = Object.entries(compared).flatMap(([kind, rows]) => rows.slice(0, 60).map((row) =>
    `  ${row.file}${row.line ? ':' + row.line : ''} ${row.rule} ${kind}: ${row.message ?? row.key}`));
  if (prepare && !issues.length) {
    const allowance = existsSync(file) ? decode(readFileSync(file, 'utf8')) : trusted;
    const { stale } = compareDebt({ actual, proposed: allowance, trusted });
    for (const row of stale) console.log(`  Dropped ${row.rule} ${row.file} ${row.key}`);
    const rows = proposed.map((row) => '    ' + JSON.stringify(row)).join(',\n');
    writeFileSync(file, `{\n  "source": "${adoption}",\n  "findings": [\n${rows}\n  ]\n}\n`);
  }
  return issues;
}
