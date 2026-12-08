import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { bindActionRuntimes as bindRuntimes, type RuntimeModule } from '../composition/bridges/extensions-adapters.ts';
import type { RuntimeId } from '../../contracts/action-modes.ts';

const load = <T>(dir: string, id: RuntimeId, file: string) => import(pathToFileURL(path.join(dir, id, file)).href) as Promise<T>;

export async function bindActionRuntimes({ bundledDir, ...ports }: Omit<Parameters<typeof bindRuntimes>[0], 'computer'> & { bundledDir: string }) {
  const computer = await load<RuntimeModule & { driver: (root: string) => string }>(bundledDir, 'computer-use', 'runtime.mjs');
  return bindRuntimes({ ...ports, computer });
}
export type ActionRuntimes = Awaited<ReturnType<typeof bindActionRuntimes>>;
