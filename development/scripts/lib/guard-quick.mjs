import { scanI18n } from '../../../apps/desktop/scripts/i18n-check.mjs';
import { scanBoundaries } from './guard-boundaries.mjs';
import { scanHooks } from './guard-hooks.mjs';
import { scanLint } from './guard-lint.mjs';
import { trustedSnapshot, workingSnapshot } from './guard-ratchet.mjs';
import { compareDebt, exactRenames } from '@jini-ai/devops/host-checks';
import { sourceFiles } from './guard-source.mjs';
import { scanWhy } from './guard-why.mjs';

const rules = new Set(['hooks/not-injected', 'i18n/missing-key', 'lint/difm/dialog-close']);

export async function quickFindings(root, base, names) {
  const inventory = sourceFiles(root);
  const changed = new Set(names);
  const files = inventory.filter((file) => changed.has(file));
  console.log('Checking repository guards on %d changed source files.', files.length);
  const why = scanWhy(root, base, files);
  if (!files.length) return why;

  const boundaries = await scanBoundaries(root, files, inventory);
  const lint = await scanLint(root, files.filter((file) => file.endsWith('.tsx')), { dialogOnly: true });
  const renames = exactRenames(root, base);
  // Restrict both sides of the ratchet. Otherwise every untouched allowance looks stale.
  const wanted = ({ file, rule }) => changed.has(renames.get(file) ?? file)
    && (rules.has(rule) || rule.startsWith('boundary/'));
  const actual = [...boundaries.findings, ...scanHooks(root, files), ...scanI18n(root, files).findings,
    ...lint.findings].filter(wanted);
  const result = compareDebt({ actual, renames, trusted: trustedSnapshot(root, base).findings.filter(wanted),
    proposed: workingSnapshot(root).findings.filter(wanted) });
  return [...why, ...lint.hard, ...result.regressions, ...result.raised,
    ...result.missing.filter((row) => !result.regressions.includes(row)), ...result.stale];
}
