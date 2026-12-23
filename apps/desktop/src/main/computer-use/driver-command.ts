import { CommandRefusal, revisionBinding } from '@difm/commands';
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
const title = 'Change computer-control driver';
const confirmLabel = 'Apply change';

function target(host: DriverHost, id: string) {
  if (!host.enabled) throw new CommandRefusal('UNAVAILABLE', 'Enable the bundled computer-use plugin.');
  host.assertEnabled();
  const next = host.ports.providers.find((entry) => entry.id === id);
  if (!next) throw new CommandRefusal('INPUT', 'Unknown computer-use provider.');
  return next;
}

export function registerDriverCommand(registry: DesktopRegistry, host: DriverHost) {
  registry.register(command({
    id: 'computer.set_provider', risk: 'external', agentNeedsPerson: true, input,
    output: z.strictObject({ provider: z.string() }),
    description: 'Select the driver used for computer control after approval.\nUse when: the user asks to switch the computer-control program in Computer Use settings.\nDon\'t use when: listing drivers or checking the active session — use computer.state. To stop control use computer.stop.\nArguments: provider (required exact ID from computer.state.providers, including any listed placeholder).\nReturns: the selected provider ID in {provider}.\nSide effects: asks for approval, saves the choice and stops any current session when the driver changes. Grants no app access.\nFails when: the provider is unknown, computer control is disabled, a private login is underway, approval is refused or the selection changes during review.\nKeywords: computer control, switch driver, select provider. Examples: "Switch computer control to Cua Driver"; "Change the computer-control driver to UI-TARS Desktop".',
    example: { provider: 'cua' },
    approvalCopy: { title, summary: 'Switching drivers stops the current session and clears its app grants.', actionVerb: confirmLabel },
    approvalBinding: revisionBinding('1', 'computer.set_provider', input, ({ provider }) =>
      JSON.stringify([host.selected.id, provider])),
    approval: ({ provider }) => ({
      title, confirmLabel, detail: '', rows: [
        { label: 'Current driver', value: host.selected.label, translateValue: true },
        { label: 'New driver', value: target(host, provider).label, translateValue: true },
      ],
    }),
    apply: ({ provider }) => {
      host.configure(provider);
      return { provider: host.selected.id };
    },
  }));
}
