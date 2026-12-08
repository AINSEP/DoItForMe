import { spawnSync } from 'node:child_process';
import { mkdir, readdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buildCatalog } from './catalog.mjs';
import { demoClaims } from './claims.mjs';
import { latestEvalEvidence } from './eval-evidence.mjs';
import { growthFailures, readAllowlists } from './allowlist.mjs';
import { toolCoverage } from './gate.mjs';
import { publish } from './artifacts.mjs';

const root = resolve(import.meta.dirname, '../..');
const directory = join(root, '.difm-integration/tool-coverage');
await rm(directory, { recursive: true, force: true });
await mkdir(directory, { recursive: true });
const catalog = await buildCatalog(directory);
const files = (await readdir(import.meta.dirname)).filter((file) => /^behavior.*\.test\.mjs$/u.test(file)).sort();
const unit = [];
const checkFailures = [];
for (const file of [...files, 'gate.test.mjs']) {
  const evidence = join(directory, file);
  await mkdir(evidence);
  const checks = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--test', join(import.meta.dirname, file)], {
    cwd: root, env: { ...process.env, DIFM_COVERAGE_EVIDENCE: evidence }, stdio: 'inherit',
  });
  if (checks.status !== 0) checkFailures.push('Behavior checks failed: ' + file + (checks.error ? ': ' + checks.error.message : ''));
  if (files.includes(file)) {
    const recorded = await readFile(join(evidence, 'covered-tools.json'), 'utf8').catch((error) => {
      if (error.code !== 'ENOENT') throw error;
      checkFailures.push('Behavior evidence missing: ' + file);
      return '[]';
    });
    unit.push(...JSON.parse(recorded));
  }
}
unit.sort();
await publish(join(directory, 'covered-tools.json'), unit);
const evals = latestEvalEvidence(process.env.DIFM_TOOL_COVERAGE_EVAL_DIR ?? join(root, 'development/evals'));
const { allowlist, base } = readAllowlists({ allowInferredBase: true });
const capabilities = demoClaims(join(root, 'evals/scenarios'));
const tested = new Set([...unit, ...evals]);
const result = toolCoverage({ catalog, tested, allowlist, base, capabilities });
result.failures = [...new Set([...result.failures, ...growthFailures(allowlist, base)])];
result.failures.push(...checkFailures);
await publish(join(directory, 'tool-coverage.json'), { catalog: catalog.length, evidence: { unit, evals: [...evals].sort() }, ...result });
console.log(`Catalog ${catalog.length} (${catalog.length - result.unavailable.length} executable) | covered ${result.covered.length} | unavailable ${result.unavailable.length} | grandfathered ${result.grandfathered.length} | failures ${result.failures.length}`);
console.log('Demo capability gaps (' + result.gaps.length + ' of ' + capabilities.length + ' claims):');
for (const { surface, action, tools } of result.gaps) console.log('  ' + surface + ' — ' + action + ' (' + tools.join(' or ') + ')');
for (const failure of result.failures) console.error(failure);
if (result.failures.length) process.exitCode = 1;
