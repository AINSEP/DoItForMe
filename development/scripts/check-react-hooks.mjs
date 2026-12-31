import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { compareDebt } from '@jini-ai/devops/host-checks';
import { resolvedBase } from './lib/guard-ratchet.mjs';
import { git } from './lib/guard-source.mjs';

const root = path.resolve(import.meta.dirname, '../..');
const lint = path.join(root, 'node_modules/oxlint/bin/oxlint');
const sourceRoot = /^(apps\/desktop\/src|features|packages|plugins)\//u;
const extension = /\.(?:[cm]?[jt]s|[jt]sx)$/u;

function findings(cwd, config) {
  const files = git(cwd, ['ls-files', '-z']).split('\0').filter((file) => sourceRoot.test(file) && extension.test(file));
  const json = execFileSync(process.execPath, [lint, '-c', config, '-f', 'json', '--', ...files], {
    cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024,
  });
  return JSON.parse(json).diagnostics;
}

function findingKey(cwd, { filename, code, message, labels }, cache) {
  if (!cache.has(filename)) cache.set(filename, readFileSync(path.join(cwd, filename)));
  const span = labels[0]?.span;
  const anchor = span ? cache.get(filename).subarray(span.offset, span.offset + span.length).toString() : '';
  // Oxlint lists missing dependencies in an order that changes when unrelated lines of the file change, and points at
  // the first one listed. Such a finding is told apart by its names; findings with the same key are still counted.
  const list = /'[^']+'(?:(?:, and |, | and )'[^']+')+/u;
  const named = message.replace(list, (names) => names.match(/'[^']+'/gu).sort().join(', '));
  return JSON.stringify([filename, code, named, labels.map(({ label }) => label), list.test(message) ? '' : anchor.trim()]);
}

function newFindings(baseline, current, checkout) {
  const rows = (cwd, diagnostics) => {
    const sources = new Map();
    return diagnostics.map((finding) => ({
      ...finding, rule: finding.code, file: finding.filename,
      key: findingKey(cwd, finding, sources), related: [], value: 1,
    }));
  };
  return compareDebt({ actual: rows(root, current), proposed: [], trusted: rows(checkout, baseline) }).regressions;
}

function main() {
  const base = resolvedBase(root);
  const temp = mkdtempSync(path.join(root, '.react-hooks-'));
  const checkout = path.join(temp, 'base');
  const config = path.join(temp, 'oxlint.json');
  const { plugins, rules } = JSON.parse(readFileSync(path.join(root, '.oxlintrc.json'), 'utf8'));
  writeFileSync(config, JSON.stringify({ plugins, rules, categories: { correctness: 'off' } }));
  try {
    git(root, ['worktree', 'add', '--quiet', '--detach', checkout, base]);
    try {
      const baseline = findings(checkout, config);
      const current = findings(root, config);
      const added = newFindings(baseline, current, checkout);
      for (const { filename, labels, code, message } of added) {
        console.error(`${filename}:${labels[0]?.span.line ?? 1} ${code} ${message}`);
      }
      console.log(`React hook findings: ${baseline.length} on base, ${current.length} now, ${added.length} new.`);
      return added.length ? 1 : 0;
    } finally {
      git(root, ['worktree', 'remove', checkout]);
    }
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

process.exitCode = main();
