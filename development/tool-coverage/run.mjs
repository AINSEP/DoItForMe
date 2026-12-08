import { spawnSync } from 'node:child_process';
import { mkdir, readFile, readdir, rm } from 'node:fs/promises';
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
const behavior = (await readdir(import.meta.dirname)).filter((name) => /^behavior.*\.test\.mjs$/u.test(name)).sort();
const unit = [];
const checkFailures = [];
for (const name of [...behavior, 'gate.test.mjs']) {
  const evidence = join(directory, name);
  await mkdir(evidence);
  const checks = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--test', join(import.meta.dirname, name)], {
    cwd: root, env: { ...process.env, DIFM_COVERAGE_EVIDENCE: evidence }, stdio: 'inherit',
  });
  if (checks.status !== 0) checkFailures.push('Checks failed in ' + name + (checks.error ? ': ' + checks.error.message : ''));
  if (behavior.includes(name)) {
    const ids = await readFile(join(evidence, 'covered-tools.json'), 'utf8').catch((error) => {
      if (error.code !== 'ENOENT' || checks.status === 0) throw error;
      return '[]';
    });
    unit.push(...JSON.parse(ids));
  }
}
const combined = [...new Set(unit)].sort();
await publish(join(directory, 'covered-tools.json'), combined);
const evals = latestEvalEvidence(process.env.DIFM_TOOL_COVERAGE_EVAL_DIR ?? join(root, 'development/evals'));
const { allowlist, base } = readAllowlists({ allowInferredBase: true });
const capabilities = demoClaims(join(root, 'evals/scenarios'));
const tested = new Set([...combined, ...evals]);
const result = toolCoverage({ catalog, tested, allowlist, base, capabilities });
result.failures = [...new Set([...result.failures, ...growthFailures(allowlist, base)])];
result.failures.push(...checkFailures);
await publish(join(directory, 'tool-coverage.json'), { catalog: catalog.length, evidence: { unit: combined, evals: [...evals].sort() }, ...result });
console.log(`Catalog ${catalog.length} (${catalog.length - result.unavailable.length} executable) | covered ${result.covered.length} | unavailable ${result.unavailable.length} | grandfathered ${result.grandfathered.length} | failures ${result.failures.length}`);
console.log('Demo capability gaps (' + result.gaps.length + ' of ' + capabilities.length + ' claims):');
for (const { surface, action, tools } of result.gaps) console.log('  ' + surface + ' — ' + action + ' (' + tools.join(' or ') + ')');
for (const failure of result.failures) console.error(failure);
if (result.failures.length) process.exitCode = 1;
