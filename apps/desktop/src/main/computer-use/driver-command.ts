import { CommandRefusal } from '@difm/commands';
import type { ComputerUseProviderOption } from '@difm/contracts';
import { z } from 'zod';
import { command, type DesktopRegistry } from '../commands/service.ts';

type DriverHost = {
  readonly enabled: boolean;
  selected: ComputerUseProviderOption;
  ports: { providers: ComputerUseProviderOption[] };
  assertEnabled(): void;
  configure(id: string): void;
};

const input = z.strictObject({ provider: z.string().min(1).max(80) });

function target(host: DriverHost, id: string) {
  if (!host.enabled) throw new CommandRefusal('UNAVAILABLE', 'Enable the bundled computer-use plugin.');
  host.assertEnabled();
  const next = host.ports.providers.find((entry) => entry.id === id);
  if (!next) throw new CommandRefusal('INPUT', 'Unknown computer-use provider.');
  return next;
}

export function registerDriverCommand(registry: DesktopRegistry, host: DriverHost) {
  registry.register(command({
    id: 'computer.set_provider', risk: 'local-reversible', input,
    output: z.strictObject({ provider: z.string() }),
    description: 'Select the driver used for computer control.\nUse when: the user asks to switch the computer-control program in Computer Use settings.\nDon\'t use when: listing drivers or checking the active session — use computer.state. To stop control use computer.stop.\nArguments: provider (required exact ID from computer.state.providers, including any listed placeholder).\nReturns: the selected provider ID in {provider}.\nSide effects: saves the choice and stops any current session when the driver changes. Grants no app access.\nFails when: the provider is unknown, computer control is disabled, a private login is underway.\nKeywords: computer control, switch driver, select provider. Examples: "Switch computer control to Cua Driver"; "Change the computer-control driver to UI-TARS Desktop".',
    example: { provider: 'cua' },
    apply: ({ provider }) => {
      target(host, provider);
      host.configure(provider);
      return { provider: host.selected.id };
    },
  }));
}
