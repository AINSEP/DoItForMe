import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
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
  return JSON.stringify([filename, code, message, labels.map(({ label }) => label), anchor.trim()]);
}

function newFindings(baseline, current, checkout) {
  const remaining = new Map();
  const oldSource = new Map();
  const newSource = new Map();
  for (const finding of baseline) {
    const key = findingKey(checkout, finding, oldSource);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  return current.filter((finding) => {
    const key = findingKey(root, finding, newSource);
    const count = remaining.get(key) ?? 0;
    if (!count) return true;
    remaining.set(key, count - 1);
    return false;
  });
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
