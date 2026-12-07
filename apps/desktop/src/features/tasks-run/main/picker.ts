import { fastApiId } from '../../../contracts/fast-api.ts';
import { defaultAgentSelection, type AgentSelection, type DesktopAgentSummary } from '../../../contracts/bridge.ts';
import { emptyInput, jsonOutput, command } from '../../../main/commands/actions.ts';
import type { DesktopRegistry } from '../../../main/commands/service.ts';
import { agentSelectionInput } from '../contracts/index.ts';
import { supportsTaskRuns } from './runner.ts';

export function registerAgentPickerCommands({ registry, listAgents, read, readCli, save, validate, fastModelAvailable, changed }: {
  registry: DesktopRegistry;
  listAgents: (input: { rescan: boolean }) => Promise<DesktopAgentSummary[]>;
  read: () => AgentSelection | null;
  readCli: () => AgentSelection | null;
  save: (input: { selection: AgentSelection }) => void;
  validate: (input: unknown) => AgentSelection | null;
  fastModelAvailable: (model?: string) => boolean;
  changed: () => void;
}) {
  const inventory = async (rescan: boolean, actor: 'agent' | 'user') => {
    const agents = await listAgents({ rescan });
    if (actor === 'user') return agents;
    return agents.map(({ id, name, available, models, reasoningOptions }) => ({
      id, name, available, taskRuns: supportsTaskRuns(id),
      models: models.map(({ id, label, reasoning }) => ({ id, label, reasoning })), reasoningOptions,
    }));
  };
  registry.register(command({ output: jsonOutput, id: 'chat.agents', description: 'List installed engines, available models and task-run support for the assistant picker.',
    input: emptyInput, risk: 'read', apply: (_, { actor }) => inventory(false, actor) }));
  registry.register(command({ output: jsonOutput, id: 'chat.rescanAgents', description: 'Rescan installed engines and their model catalogs.',
    input: emptyInput, risk: 'local-reversible', apply: (_, { actor }) => inventory(true, actor) }));
  registry.register(command({ output: jsonOutput, id: 'chat.getSelection', description: 'Read the assistant engine, model and reasoning currently selected in the picker.',
    input: emptyInput, risk: 'read', apply: (_, { actor }) => {
      const saved = read();
      const selection = saved?.agentId === fastApiId && !fastModelAvailable(saved.model) ? readCli() : saved;
      return selection ?? (actor === 'agent' ? defaultAgentSelection : null);
    } }));
  registry.register(command({ output: jsonOutput, id: 'chat.setSelection', description: 'Set the assistant picker for future chats. Use chat.agents for engine and model IDs. Omit model for the engine default.',
    input: agentSelectionInput, risk: 'local-reversible', apply: async (input, caller) => {
      const selection = validate(input);
      if (!selection) throw new Error('Choose a supported agent and model.');
      if (selection.agentId === fastApiId && !fastModelAvailable(selection.model)) throw new Error('Choose a preset with a saved API key.');
      if (caller.actor === 'agent') {
        const engine = (await listAgents({ rescan: false })).find(({ id }) => id === selection.agentId);
        if (!engine?.available) throw new Error('Choose an installed agent from chat.agents.');
        caller.signal?.throwIfAborted();
      }
      save({ selection });
      changed();
      return selection;
    } }));
}
