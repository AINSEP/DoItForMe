import path from 'node:path';
import { devAddress, isStandaloneRenderer, portInUse, reportPortInUse, type DevMode } from './dev-port.ts';
import { launchChild } from './dev-process.ts';

const cwd = path.resolve(import.meta.dirname, '..');

async function run({ mode, env }: { mode: DevMode; env: NodeJS.ProcessEnv }) {
  const address = devAddress({ mode, env });
  const busy = await portInUse(address);
  const reuse = busy && mode === 'desktop' && env['DIFM_DEV_RENDERER_ONLY'] !== '1' && await isStandaloneRenderer({ ...address, appRoot: cwd });
  if (busy && !reuse) { reportPortInUse(address); return 0; }
  const childEnv = { ...env, DIFM_DEV_PORT: String(address.port), DIFM_REUSE_RENDERER: reuse ? '1' : '0' };
  return runStack({ mode, env: childEnv });
}

async function supervise({ args, env }: { args: string[]; env: NodeJS.ProcessEnv }) {
  const child = launchChild({ command: process.execPath, args, cwd, env, group: true });
  let stopped = false;
  const stop = (signal: 'SIGINT' | 'SIGTERM') => { stopped = true; child.stop(signal); };
  const interrupt = () => stop('SIGINT');
  const terminate = () => stop('SIGTERM');
  process.on('SIGINT', interrupt);
  process.on('SIGTERM', terminate);
  try {
    const code = await child.exited;
    return stopped ? undefined : code;
  } finally {
    child.reap();
    process.removeListener('SIGINT', interrupt);
    process.removeListener('SIGTERM', terminate);
  }
}

async function runStack({ mode, env }: { mode: DevMode; env: NodeJS.ProcessEnv }) {
  // pnpm exposes its JS entry point under this lifecycle variable, including on Windows.
  const pnpm = env['npm_execpath'];
  if (!pnpm || !env['npm_config_user_agent']?.startsWith('pnpm/')) throw new Error('Start DIFM through pnpm.');
  if (mode === 'desktop') return supervise({ args: ['--disable-warning=ExperimentalWarning', 'scripts/dev.ts'], env });
  const build = await supervise({ args: [pnpm, 'run', 'build:web'], env });
  if (build !== 0) return build ?? 0;
  // Use the emitted host and workspaces. On Node 24.2.0, tsx masks Univer's ESM named exports.
  return supervise({ args: ['--disable-warning=ExperimentalWarning', 'dist/web/web-host/index.js'], env: { ...env, DIFM_DEV_HMR: '1' } });
}

try {
  const mode = process.argv[2];
  if (mode !== 'web' && mode !== 'desktop') throw new Error('Choose the web or desktop DIFM development mode.');
  process.exitCode = await run({ mode, env: process.env });
} catch (error) {
  console.error('[difm]', error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
