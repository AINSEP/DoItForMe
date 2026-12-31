import { providerSelection } from '../core/open-code.js';
import { CommandRefusal } from '@difm/commands';
import { fastApiId, defaultAgentSelection, agentSelectionInput, type AgentSelection, type DesktopAgentSummary } from '@difm/contracts';
import { emptyInput, jsonOutput, command, type ChatCommandRegistrar } from './command.js';

function missingKey(actor: 'agent' | 'user') {
  return new CommandRefusal('INPUT', actor === 'agent' ? 'Use secrets.requestCredential for the provider, then retry the selection.'
    : 'Open API keys and save a key for this provider, then choose the model again.');
}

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
  const resolve = async (input: AgentSelection, actor: 'agent' | 'user') => {
    const options = input.agentId === 'opencode' ? await listAgents({ rescan: false }) : undefined;
    const resolved = providerSelection(input, options ?? []);
    if (!resolved) throw new CommandRefusal('INPUT', 'Choose an OpenCode model.');
    const selection = validate(resolved);
    if (!selection) throw new CommandRefusal('INPUT', 'Choose a supported agent and model.');
    if (selection.agentId === fastApiId && !fastModelAvailable(selection.model)) throw missingKey(actor);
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
  registry.register(command({ output: jsonOutput, id: 'chat.agents', description: 'List installed AI engines, available models, and task-run support for the assistant picker.\nUse when: showing which AI engines and models can be chosen or looking up valid IDs before calling chat.setSelection.\nDon\'t use when: refreshing newly installed engines from disk — use chat.rescanAgents instead; or checking the currently selected model — use chat.getSelection instead.\nArguments: None (empty object {}).\nReturns: Array of engine entries with id, name, available, taskRuns, models (id, label, reasoning), and reasoningOptions (full summary for user callers).\nSide effects: None; read-only cached inventory.\nFails when: Input is invalid (INPUT) or the command is unavailable (UNAVAILABLE).\nKeywords: list models, AI engines, available assistants.\nExamples: "Which AI models do I have installed?"; "Show me the engines I can switch to."',
    input: emptyInput, risk: 'read', apply: (_, { actor }) => inventory(false, actor) }));
  registry.register(command({ output: jsonOutput, id: 'chat.rescanAgents', description: 'Rescan installed AI engines and refresh their available model catalogs.\nUse when: the user just installed, updated, or signed into an engine and chat.agents is missing it.\nDon\'t use when: reading the cached engine list without rescanning — use chat.agents instead; or changing the active model — use chat.setSelection instead.\nArguments: None (empty object {}).\nReturns: Refreshed array of engine entries with id, name, available, taskRuns, models, and reasoningOptions.\nSide effects: Refreshes the detected engine and model cache; does not change the active selection.\nFails when: Input is invalid (INPUT), undo is running (BUSY), or the command is unavailable (UNAVAILABLE).\nKeywords: refresh models, rescan engines, detect AI tools.\nExamples: "Rescan my computer for newly installed AI models"; "Refresh the list of available engines."',
    input: emptyInput, risk: 'local-reversible', apply: (_, { actor }) => inventory(true, actor) }));
  registry.register(command({ output: jsonOutput, id: 'chat.getSelection', description: 'Read the AI engine, model, and reasoning level currently selected in the assistant picker.\nUse when: checking which assistant engine and model future chats will use.\nDon\'t use when: listing all installed engines — use chat.agents instead; or switching to another engine or model — use chat.setSelection instead.\nArguments: None (empty object {}).\nReturns: Current AgentSelection object (agentId, model, reasoning), falling back to CLI selection if a fast API preset lacks a key, or defaultAgentSelection (agent) / null (user) if unset.\nSide effects: None; read-only.\nFails when: Input is invalid (INPUT) or the command is unavailable (UNAVAILABLE).\nKeywords: current model, selected engine, active assistant.\nExamples: "Which AI model am I using right now?"; "Check my current reasoning setting."',
    input: emptyInput, risk: 'read', apply: (_, { actor }) => {
      const saved = read();
      const selection = saved?.agentId === fastApiId && !fastModelAvailable(saved.model) ? readCli() : saved;
      return selection ?? (actor === 'agent' ? defaultAgentSelection : null);
    } }));
  registry.register(command({ output: jsonOutput, id: 'chat.setSelection', description: 'Set the AI engine, model, and reasoning level used for future chats.\nUse when: the user asks to switch the assistant picker to another installed engine, model, or reasoning preset.\nDon\'t use when: inspecting the current selection — use chat.getSelection instead; or discovering valid engine and model IDs — use chat.agents instead.\nArguments: agentId (installed engine ID from chat.agents), optional model (omit for the engine default), and optional reasoning level per agentSelectionInput.\nReturns: Saved AgentSelection object.\nSide effects: Persists the picker selection for future chats and notifies listeners; does not change the engine mid-turn.\nFails when: Model or engine is invalid, OpenCode model is not listed (or is omitted when only free models are listed), fast API preset has no saved key, or agent selects an unavailable engine (INPUT); or undo is running (BUSY).\nKeywords: switch model, change AI engine, set reasoning.\nExamples: "Switch my assistant to another model for new chats"; "Change the reasoning level in the picker."',
    input: agentSelectionInput, risk: 'local-reversible', apply: async (input, caller) => {
      const { selection, options } = await resolve(input, caller.actor);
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
