import { spawnSync } from 'node:child_process';
import { mkdir, readFile, rm } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { discoverTests, needsWebHost, testTimeoutFlag } from '../scripts/lib/test-suites.mjs';
import { buildCatalog } from './catalog.mjs';
import { checkScenarioTools, demoClaims } from './claims.mjs';
import { latestEvalEvidence } from './eval-evidence.mjs';
import { growthFailures, readAllowlists } from './allowlist.mjs';
import { toolCoverage } from './gate.mjs';
import { publish } from './artifacts.mjs';

const root = resolve(import.meta.dirname, '../..');
const directory = join(root, '.difm-integration/tool-coverage');
await rm(directory, { recursive: true, force: true });
await mkdir(directory, { recursive: true });
const catalog = await buildCatalog(directory);
const failures = [];
// An unknown scenario ID fails the run, and the behavior suites still run.
try {
  checkScenarioTools(join(root, 'evals/scenarios'), catalog);
} catch (error) {
  failures.push(error.message);
}
const evidence = new Set();
for (const path of discoverTests().filter(needsWebHost).sort()) {
  const file = basename(path);
  const suiteDirectory = join(directory, file);
  await mkdir(suiteDirectory);
  const checks = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', testTimeoutFlag, '--test', path], {
    cwd: root, env: { ...process.env, DIFM_COVERAGE_EVIDENCE: suiteDirectory }, stdio: 'inherit',
  });
  if (checks.status !== 0) failures.push('Checks failed in ' + file + (checks.error ? ': ' + checks.error.message : ''));
  if (!file.startsWith('behavior')) continue;
  const recorded = await readFile(join(suiteDirectory, 'covered-tools.json'), 'utf8').catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    failures.push('Missing behavior evidence from ' + file);
    return '[]';
  });
  for (const id of JSON.parse(recorded)) evidence.add(id);
}
const unit = [...evidence].sort();
await publish(join(directory, 'covered-tools.json'), unit);
const evals = latestEvalEvidence(process.env.DIFM_TOOL_COVERAGE_EVAL_DIR ?? join(root, 'development/evals'));
const { allowlist, base } = readAllowlists({ allowInferredBase: true });
const capabilities = demoClaims(join(root, 'evals/scenarios'));
const tested = new Set([...unit, ...evals]);
const result = toolCoverage({ catalog, tested, allowlist, base, capabilities });
result.failures = [...new Set([...result.failures, ...growthFailures(allowlist, base), ...failures])];
await publish(join(directory, 'tool-coverage.json'), { catalog: catalog.length, evidence: { unit, evals: [...evals].sort() }, ...result });
console.log(`Catalog ${catalog.length} (${catalog.length - result.unavailable.length} executable) | covered ${result.covered.length} | unavailable ${result.unavailable.length} | grandfathered ${result.grandfathered.length} | failures ${result.failures.length}`);
console.log('Demo capability gaps (' + result.gaps.length + ' of ' + capabilities.length + ' claims):');
for (const { surface, action, tools } of result.gaps) console.log('  ' + surface + ' — ' + action + ' (' + tools.join(' or ') + ')');
for (const failure of result.failures) console.error(failure);
if (result.failures.length) process.exitCode = 1;
