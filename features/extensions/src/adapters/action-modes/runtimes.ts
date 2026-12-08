import type { VaultDiagnostics } from '@difm/contracts';
import { existsSync } from 'node:fs';
import type { RuntimeId } from '@difm/contracts';
import { bindDownloadedRuntime } from '../plugins/downloaded-runtime.ts';

type Setup = Parameters<typeof bindDownloadedRuntime>[0]['install'];
export type RuntimeModule = { supported: boolean; install: Setup };

export function bindActionRuntimes({ computer, userData, changed, report }: { computer: RuntimeModule & { driver: (root: string) => string }; userData: string; changed: () => void; report?: VaultDiagnostics }) {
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
