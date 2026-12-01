import path from 'node:path';
import { createDurableJsonFile, createNodeDurableJsonPorts } from '@jini-ai/platform/fs/durable-json';
import type { AgentSelection } from '../contracts/bridge.ts';
import { desktopAgentDef } from './desktop-agent-inventory.ts';

function isOption({ value }: { value: unknown }): boolean {
  return typeof value === 'string' && value.trim() === value && value.length > 0
    && value.length <= 256 && !value.startsWith('-') && !/[\u0000-\u001f\u007f]/u.test(value);
}

function validOptions({ model, reasoning }: Pick<AgentSelection, 'model' | 'reasoning'>) {
  return (model === undefined || isOption({ value: model })) && (reasoning === undefined || isOption({ value: reasoning }));
}

export function readAgentSelection({ input }: { input: unknown }): AgentSelection | null {
  if (typeof input !== 'object' || input === null) return null;
  const { agentId, model, reasoning } = input as Partial<AgentSelection>;
  if (typeof agentId !== 'string' || !desktopAgentDef({ id: agentId })) return null;
  if (!validOptions({ model, reasoning })) return null;
  return { agentId, ...(model === undefined ? {} : { model }), ...(reasoning === undefined ? {} : { reasoning }) };
}

export function createAgentSelectionStore({ userData }: { userData: string }) {
  const file = createDurableJsonFile({
    ...createNodeDurableJsonPorts({}),
    filePath: path.join(userData, 'chats', 'agent-selection.json'),
    notices: { prefix: 'difm-chat', lockTimeout: () => 'Could not lock the agent preference file.' },
  });
  return {
    read: () => {
      const result = file.read({});
      return result.state === 'ok' ? readAgentSelection({ input: result.value }) : null;
    },
    save: ({ selection }: { selection: AgentSelection }) => file.withLock({
      critical: () => file.write({ value: selection }),
    }),
  };
}
