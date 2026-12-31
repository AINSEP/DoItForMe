import { readFileSync } from 'node:fs';
import path from 'node:path';
import { debtAtBase, findingBaseline, parseFindingBaseline, resolveTrustedDebtBase } from '@jini-ai/devops/host-checks';

export { compareDebt, exactRenames } from '@jini-ai/devops/host-checks';

export const baselineFile = 'development/quality/guard-baseline.json';
export const adoptionSource = '6df266481b0312ff1a37fdefc1eada68ef1a415c';

export function resolvedBase(root, ref = process.env.DIFM_GUARD_BASE) {
  if (!ref) throw new Error('Set DIFM_GUARD_BASE to the trusted integration base from Cloud metadata.');
  const first = process.env.DIFM_GUARD_FIRST_COMMIT;
  if (/^0+$/u.test(ref) && !/^[a-f0-9]{40}$/u.test(first ?? '')) {
    throw new Error('A zero base requires trusted DIFM_GUARD_FIRST_COMMIT.');
  }
  try {
    return resolveTrustedDebtBase(root, ref, first);
  } catch (error) {
    if (error.status !== 1 || !error.message.includes('merge-base --is-ancestor')) throw error;
    throw new Error('The trusted guard base is not an ancestor of this checkout. Integrate the approved base before running gates.', { cause: error });
  }
}

export function snapshot(findings, sizes) {
  return findingBaseline(adoptionSource, findings, sizes);
}

function parseBaseline(text, origin) {
  try {
    return parseFindingBaseline(text, adoptionSource);
  } catch (cause) {
    throw new Error(`Missing or invalid ${origin} guard baseline. ${cause.message}`, { cause });
  }
}

export function trustedSnapshot(root, base) {
  const result = debtAtBase({ root, file: baselineFile }, {
    baseRef: base, parse: (text) => parseBaseline(text, `trusted base ${base}`),
  });
  if (!result) throw new Error(`Missing guard baseline at trusted base ${base}.`);
  return result;
}

export function workingSnapshot(root) {
  return parseBaseline(readFileSync(path.join(root, baselineFile), 'utf8'), 'working');
}
