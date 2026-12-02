import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { RuntimeId } from '../../contracts/action-modes.ts';
import { bindDownloadedRuntime } from '../plugins/downloaded-runtime.ts';

type Setup = Parameters<typeof bindDownloadedRuntime>[0]['install'];
type RuntimeModule = { supported: boolean; install: Setup };
const load = <T>(dir: string, id: RuntimeId, file: string) => import(pathToFileURL(path.join(dir, id, file)).href) as Promise<T>;

export async function bindActionRuntimes({ bundledDir, userData, changed }: { bundledDir: string; userData: string; changed: () => void }) {
  const [isolated, computer] = await Promise.all([
    load<RuntimeModule & { python: (root: string) => string }>(bundledDir, 'browser-tab', 'isolated-runtime.mjs'),
    load<RuntimeModule & { driver: (root: string) => string }>(bundledDir, 'computer-use', 'runtime.mjs'),
  ]);
  const create = (id: RuntimeId, module: RuntimeModule, command: (root: string) => string) => bindDownloadedRuntime({
    userData, id, changed, ...module, valid: (root) => existsSync(command(root)),
  });
  const browserRuntime = create('browser-tab', isolated, isolated.python);
  const computerRuntime = create('computer-use', computer, computer.driver);
  return {
    browserSupported: isolated.supported, browserRuntime, computerRuntime,
    get: (id: RuntimeId) => id === 'browser-tab' ? browserRuntime : computerRuntime,
    driver: () => computerRuntime.ready() ? computer.driver(computerRuntime.root) : undefined,
    close: () => Promise.all([browserRuntime.close(), computerRuntime.close()]),
  };
}
export type ActionRuntimes = Awaited<ReturnType<typeof bindActionRuntimes>>;
