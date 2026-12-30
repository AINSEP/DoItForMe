import { readFileSync } from 'node:fs';
import path from 'node:path';
import { debtAtBase, findingBaseline, readFindingRows, resolveTrustedDebtBase } from '@jini-ai/devops/host-checks';

export { compareDebt, exactRenames } from '@jini-ai/devops/host-checks';

export const baselineFile = 'development/quality/guard-baseline.json';
export const adoptionSource = '6df266481b0312ff1a37fdefc1eada68ef1a415c';
const version = 1;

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

function validate(data, origin) {
  if (data?.version !== version || data.source !== adoptionSource || !Array.isArray(data.findings) ||
      !data.sizes || typeof data.sizes !== 'object' || Array.isArray(data.sizes)) {
    throw new Error(`Missing or invalid ${origin} guard baseline. Follow the Cloud adoption runbook.`);
  }
  readFindingRows(data.findings);
  return data;
}

export function trustedSnapshot(root, base) {
  return validate(debtAtBase({ root, file: baselineFile }, { baseRef: base }), `trusted base ${base}`);
}

export function workingSnapshot(root) {
  const file = path.join(root, baselineFile);
  return validate(JSON.parse(readFileSync(file, 'utf8')), 'working');
}
