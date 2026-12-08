import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { resolvedBase } from '../scripts/lib/guard-ratchet.mjs';

const root = resolve(import.meta.dirname, '../..');
const path = 'development/tool-coverage/allowlist.json';
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));

export function todoFailures(allowlist) {
  if (!allowlist || typeof allowlist !== 'object' || Array.isArray(allowlist)) return ['Allowlist must map exact tool IDs to todo links'];
  return Object.entries(allowlist).flatMap(([name, todo]) =>
    /^[\w.-]+$/u.test(name) && typeof todo === 'string' && /^todos\.md#[\w-]+$/u.test(todo) ? [] : ['Exception needs one todo link: ' + name]);
}

export function growthFailures(allowlist, base) {
  return [...todoFailures(allowlist), ...todoFailures(base),
    ...Object.keys(allowlist ?? {}).filter((name) => !Object.hasOwn(base ?? {}, name)).map((name) => 'Allowlist grew: ' + name)];
}

function inferBase() {
  for (const ref of ['origin/codex/refactor', 'origin/HEAD']) {
    if (git('branch', '-r', '--list', ref)) return git('merge-base', 'HEAD', ref);
  }
}

export function readAllowlists({ allowInferredBase = false } = {}) {
  const base = resolvedBase(root, process.env.DIFM_GUARD_BASE || (allowInferredBase ? inferBase() : undefined));
  const hasFile = (ref) => Boolean(git('ls-tree', '--name-only', ref, '--', path));
  // Only the original committed file can bootstrap this policy when the integration base
  // predates it. A working copy (or later remove/re-add) cannot expand that initial list.
  const initial = hasFile(base) ? base : git('log', '--first-parent', '--full-history', '--diff-filter=A',
    '--format=%H', '--reverse', 'HEAD', '--', path).split('\n')[0];
  if (!initial) throw new Error('No committed tool coverage allowlist exists on this branch or its base.');
  return { allowlist: json(resolve(root, path)), base: JSON.parse(git('show', initial + ':' + path)), initial };
}

if (import.meta.main) {
  const { allowlist, base, initial } = readAllowlists();
  const failures = growthFailures(allowlist, base);
  if (failures.length) console.error(failures.join('\n'));
  else console.log('Tool coverage allowlist shrink-only check passed (' + Object.keys(allowlist).length + ' vs ' + Object.keys(base).length + ' at ' + initial.slice(0, 8) + ').');
  process.exitCode = Number(Boolean(failures.length));
}
