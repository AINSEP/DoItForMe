import { providerSelection } from '../core/open-code.js';
import { CommandRefusal } from '@difm/commands';
import { fastApiId, defaultAgentSelection, agentSelectionInput, type AgentSelection, type DesktopAgentSummary } from '@difm/contracts';
import { emptyInput, jsonOutput, command, type ChatCommandRegistrar } from './command.js';

export function registerAgentPickerCommands({ registry, listAgents, read, readCli, save, validate, fastModelAvailable, changed, supportsTaskRuns }: {
  registry: ChatCommandRegistrar;
  supportsTaskRuns: (id: string) => boolean;
  listAgents: (input: { rescan: boolean }) => Promise<DesktopAgentSummary[]>;
  read: () => AgentSelection | null; readCli: () => AgentSelection | null;
  save: (input: { selection: AgentSelection }) => void;
  validate: (input: unknown) => AgentSelection | null;
  fastModelAvailable: (model?: string) => boolean;
  changed: () => void;
}) {
  const resolve = async (input: AgentSelection) => {
    const options = input.agentId === 'opencode' ? await listAgents({ rescan: false }) : undefined;
    const resolved = providerSelection(input, options ?? []);
    if (!resolved) throw new CommandRefusal('INPUT', 'Choose a configured OpenCode model.');
    const selection = validate(resolved);
    if (!selection) throw new CommandRefusal('INPUT', 'Choose a supported agent and model.');
    if (selection.agentId === fastApiId && !fastModelAvailable(selection.model)) throw new CommandRefusal('INPUT', 'Choose a preset with a saved API key.');
    return { selection, options };
  };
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
      const { selection, options } = await resolve(input);
      if (caller.actor === 'agent') {
        const engine = (options ?? await listAgents({ rescan: false })).find(({ id }) => id === selection.agentId);
        if (!engine?.available) throw new CommandRefusal('INPUT', 'Choose an installed agent from chat.agents.');
        caller.signal?.throwIfAborted();
      }
      save({ selection });
      changed();
      return selection;
    } }));
}
