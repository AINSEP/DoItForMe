import { readFileSync } from 'node:fs';
import path from 'node:path';
import { debtAtBase } from '@jini-ai/devops/host-checks';
import { git } from './guard-source.mjs';

export const baselineFile = 'development/quality/guard-baseline.json';
export const adoptionSource = '6df266481b0312ff1a37fdefc1eada68ef1a415c';
const version = 1;

export function resolvedBase(root, ref = process.env.DIFM_GUARD_BASE) {
  if (git(root, ['rev-parse', '--is-shallow-repository']).trim() !== 'false') {
    throw new Error('Guard history is shallow. Fetch full history and the trusted integration base.');
  }
  if (/^0+$/u.test(ref ?? '')) {
    const first = process.env.DIFM_GUARD_FIRST_COMMIT;
    if (!/^[a-f0-9]{40}$/u.test(first ?? '')) throw new Error('A zero base requires trusted DIFM_GUARD_FIRST_COMMIT.');
    ref = `${first}^`;
  }
  if (!ref) throw new Error('Set DIFM_GUARD_BASE to the trusted integration base from Cloud metadata.');
  const base = git(root, ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`]).trim();
  try {
    git(root, ['merge-base', '--is-ancestor', base, 'HEAD']);
  } catch {
    throw new Error(`Trusted guard base ${base} is not an ancestor of this checkout. Integrate the approved base before running gates.`);
  }
  return base;
}

function identity({ rule, file, key, related }) {
  return JSON.stringify([rule, file, key, related]);
}

function debtRow({ rule, file, key, related, value }) {
  return { rule, file, key, related, value };
}

function compareRows(a, b) {
  const left = identity(a);
  const right = identity(b);
  return left < right ? -1 : left > right ? 1 : b.value - a.value;
}

export function snapshot(findings, sizes) {
  return { version, source: adoptionSource, findings: findings.map(debtRow).sort(compareRows), sizes };
}

function validate(data, origin) {
  if (data?.version !== version || data.source !== adoptionSource || !Array.isArray(data.findings) ||
      !data.sizes || typeof data.sizes !== 'object' || Array.isArray(data.sizes)) {
    throw new Error(`Missing or invalid ${origin} guard baseline. Follow the Cloud adoption runbook.`);
  }
  for (const { rule, file, key, related, value } of data.findings) {
    if (![rule, file, key].every((part) => typeof part === 'string') || !Array.isArray(related) ||
        !related.every((part) => typeof part === 'string') || !Number.isSafeInteger(value) || value < 1) {
      throw new Error(`Invalid finding in ${origin} guard baseline.`);
    }
  }
  return data;
}

export function trustedSnapshot(root, base) {
  return validate(debtAtBase({ root, file: baselineFile }, { baseRef: base }), `trusted base ${base}`);
}

export function workingSnapshot(root) {
  const file = path.join(root, baselineFile);
  return validate(JSON.parse(readFileSync(file, 'utf8')), 'working');
}

/** Only a byte-identical, one-to-one Git rename can relocate an allowance automatically. */
export function exactRenames(root, base) {
  const fields = git(root, ['diff', '--name-status', '-z', '--find-renames=100%', '--diff-filter=R', '-l0', base, '--']).split('\0');
  const renames = new Map();
  for (let i = 0; i < fields.length - 1; i += 3) {
    if (fields[i] === 'R100') renames.set(fields[i + 1], fields[i + 2]);
  }
  return renames;
}

function rekey(row, renames) {
  const related = row.related.map((file) => renames.get(file) ?? file);
  return { ...row, file: renames.get(row.file) ?? row.file, related };
}

function excess(rows, ceiling) {
  const available = new Map();
  for (const row of [...ceiling].sort(compareRows)) {
    const key = identity(row);
    const values = available.get(key) ?? [];
    values.push(row.value);
    available.set(key, values);
  }
  return [...rows].sort(compareRows).filter((row) => {
    const values = available.get(identity(row));
    return !values?.length || row.value > values.shift();
  });
}

export function compareDebt({ actual, proposed, trusted, renames = new Map() }) {
  const ceiling = trusted.map((row) => rekey(row, renames));
  return {
    regressions: excess(actual, ceiling),
    raised: excess(proposed, ceiling),
    missing: excess(actual, proposed),
    stale: excess(proposed, actual),
  };
}
