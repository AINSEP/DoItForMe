// Advisory CI trial: would tsrs agree with tsc, and what does Oxlint report? tsc stays the gate.
// Runs only after `pnpm run gates` passed, so tsc has accepted every config listed here.
import { spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function report(label, { status, output }, seconds, pattern) {
  const lines = output.split('\n').filter(Boolean);
  const errors = lines.filter((line) => pattern.test(line));
  const ran = status === 0 || errors.length > 0;
  const head = `### ${label}: ${ran ? `${errors.length} errors` : 'did not run'} in ${seconds.toFixed(1)}s`;
  const shown = (ran ? errors.slice(0, 20) : lines.slice(-20)).join('\n');
  return { head, ran, clean: status === 0, text: shown ? `${head}\n\n~~~\n${shown}\n~~~\n` : `${head}\n` };
}

export function verdict(config, { ran, clean }) {
  const answer = !ran ? 'unknown (tsrs did not run)' : clean ? 'yes' : 'NO';
  return `tsrs agreed with tsc for ${config}: ${answer}\n`;
}

function run(tool, args) {
  const start = Date.now();
  const result = spawnSync(process.execPath, [`node_modules/${tool}/bin/${tool}`, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}${result.error?.message ?? ''}`;
  return [{ status: result.status, output }, (Date.now() - start) / 1000];
}

function configs() {
  const built = JSON.parse(readFileSync('tsconfig.workspaces.json', 'utf8')).references
    .map(({ path }) => path.replace(/^\.\//, ''))
    .map((path) => path.endsWith('.json') ? path : `${path}/tsconfig.json`);
  const packages = ['notifications', 'editor', 'memory', 'mcp-oauth', 'scheduler', 'pdf', 'sheets'];
  const desktop = ['main', 'web', 'preload', 'renderer', 'scripts'];
  return [...built, ...packages.map((name) => `packages/${name}/tsconfig.json`),
    ...desktop.map((name) => `apps/desktop/tsconfig.${name}.json`)];
}

function main() {
  // Written as each check finishes, so a step timeout keeps what already ran.
  const write = (text) => { process.stdout.write(text); appendFileSync(process.env.GITHUB_STEP_SUMMARY, text); };
  const lint = run('oxlint', ['-c', '.oxlintrc.json', '--format=unix', 'apps', 'features', 'packages', 'plugins', 'scripts']);
  write(report('oxlint', ...lint, /^[^:]+:\d+:\d+: /).text);
  for (const config of configs()) {
    const result = report(`tsrs ${config}`, ...run('tsrs', ['--noEmit', '--noUncheckedSideEffectImports', 'false', '-p', config]), /error TS\d+/);
    write(`${result.text}${verdict(config, result)}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();
