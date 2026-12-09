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

async function runStack({ mode, env }: { mode: DevMode; env: NodeJS.ProcessEnv }) {
  // pnpm exposes its JS entry point under this lifecycle variable, including on Windows.
  const pnpm = env['npm_execpath'];
  if (!pnpm || !env['npm_config_user_agent']?.startsWith('pnpm/')) throw new Error('Start DIFM through pnpm.');
  let stopped = false;
  let current: ReturnType<typeof launchChild> | undefined;
  const stop = () => { stopped = true; current?.stop(); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    current = launchChild({ command: process.execPath, args: [pnpm, 'run', mode === 'web' ? 'build:web' : 'build:main'], cwd, env });
    const build = await current.exited;
    current.reap();
    current = undefined;
    if (stopped) return 0;
    if (build) return build;
    // Use the emitted host and workspaces. On Node 24.2.0, tsx masks Univer's ESM named exports.
    const entry = mode === 'web' ? 'dist/web/web-host/index.js' : 'scripts/dev.ts';
    current = launchChild({ command: process.execPath, args: ['--disable-warning=ExperimentalWarning', entry], cwd, env: mode === 'web' ? { ...env, DIFM_DEV_HMR: '1' } : env, graceful: true });
    return await current.exited;
  } finally {
    current?.reap();
    process.removeListener('SIGINT', stop);
    process.removeListener('SIGTERM', stop);
  }
}

try {
  const mode = process.argv[2];
  if (mode !== 'web' && mode !== 'desktop') throw new Error('Choose the web or desktop DIFM development mode.');
  process.exitCode = await run({ mode, env: process.env });
} catch (error) {
  console.error('[difm]', error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
