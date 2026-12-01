/**
 * Dev launcher: starts the Vite dev server, then runs Electron against it and stops the server
 * when the window process exits. Pure Node, so `npm run dev` works the same on macOS and Windows.
 * Expects `npm run build:main` to have produced dist/main and dist/preload first.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { createServer, type ViteDevServer } from 'vite';

const appRoot = path.resolve(import.meta.dirname, '..');

async function startRenderer({ configFile }: { configFile: string }): Promise<{ server: ViteDevServer; url: string }> {
  const server = await createServer({ configFile });
  await server.listen();
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error('Vite did not report a local URL.');
  return { server, url };
}

function launchElectron({ url }: { url: string }): ChildProcess {
  // The `electron` package's Node entry exports the path of the downloaded binary.
  const electronBinary = createRequire(import.meta.url)('electron') as string;
  return spawn(electronBinary, ['.'], {
    cwd: appRoot,
    stdio: 'inherit',
    env: { ...process.env, DIFM_RENDERER_URL: url },
  });
}

async function main(): Promise<void> {
  const { server, url } = await startRenderer({ configFile: path.join(appRoot, 'vite.config.mts') });
  if (process.env['DIFM_DEV_RENDERER_ONLY'] === '1') {
    console.info(`DIFM renderer listening at ${url}`);
    return;
  }
  const electron = launchElectron({ url });
  const stop = (): void => { electron.kill(); };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  electron.once('exit', (code) => {
    void server.close().then(() => process.exit(code ?? 0));
  });
}

await main();
