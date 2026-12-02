import { readLegacySetting, type AppValues } from './app-values.ts';
import type { AgentSelection } from '../contracts/bridge.ts';
import { fastApiId } from '../contracts/fast-api.ts';
import { desktopAgentDef } from './desktop-agent-inventory.ts';

function isOption({ value }: { value: unknown }): boolean {
  return typeof value === 'string' && value.trim() === value && value.length > 0
    && value.length <= 256 && !value.startsWith('-') && !/[\u0000-\u001f\u007f]/u.test(value);
}

function validOptions({ agentId, model, reasoning }: AgentSelection) {
  const validModel = model === undefined || isOption({ value: model });
  return validModel && (reasoning === undefined || (agentId !== fastApiId && isOption({ value: reasoning })));
}

export function readAgentSelection({ input }: { input: unknown }): AgentSelection | null {
  if (typeof input !== 'object' || input === null) return null;
  const { agentId, model, reasoning } = input as Partial<AgentSelection>;
  if (typeof agentId !== 'string' || (agentId !== fastApiId && !desktopAgentDef({ id: agentId }))) return null;
  if (!validOptions({ agentId, model, reasoning })) return null;
  return { agentId, ...(model === undefined ? {} : { model }), ...(reasoning === undefined ? {} : { reasoning }) };
}

export function createAgentSelectionStore({ userData, values }: { userData: string; values: AppValues }) {
  const key = 'agent-selection';
  const read = () => readAgentSelection({ input: readLegacySetting({ values, userData, key }) });
  return {
    read,
    readCli: () => {
      const selection = read();
      return selection?.agentId === fastApiId
        ? readAgentSelection({ input: values.read({ key: 'last-cli-selection' }) })
        : selection;
    },
    save: ({ selection }: { selection: AgentSelection }) => {
      const previous = read();
      if (selection.agentId === fastApiId && previous && previous.agentId !== fastApiId) {
        values.setAll({ entries: [['last-cli-selection', previous], [key, selection]] });
      } else values.set({ key, value: selection });
    },
  };
}
