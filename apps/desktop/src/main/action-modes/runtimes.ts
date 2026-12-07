import type { VaultDiagnostics } from '@difm/contracts';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { RuntimeId } from '../../contracts/action-modes.ts';
import { bindDownloadedRuntime } from '../plugins/downloaded-runtime.ts';

type Setup = Parameters<typeof bindDownloadedRuntime>[0]['install'];
type RuntimeModule = { supported: boolean; install: Setup };
const load = <T>(dir: string, id: RuntimeId, file: string) => import(pathToFileURL(path.join(dir, id, file)).href) as Promise<T>;

export async function bindActionRuntimes({ bundledDir, userData, changed, report }: { bundledDir: string; userData: string; changed: () => void; report?: VaultDiagnostics }) {
  const computer = await load<RuntimeModule & { driver: (root: string) => string }>(bundledDir, 'computer-use', 'runtime.mjs');
  const create = (id: RuntimeId, module: RuntimeModule, command: (root: string) => string) => bindDownloadedRuntime({
    userData, id, changed, report, ...module, valid: (root) => existsSync(command(root)),
  });
  const computerRuntime = create('computer-use', computer, computer.driver);
  return {
    computerRuntime,
    driver: () => computerRuntime.ready() ? computer.driver(computerRuntime.root) : undefined,
    close: computerRuntime.close,
  };
}
export type ActionRuntimes = Awaited<ReturnType<typeof bindActionRuntimes>>;
