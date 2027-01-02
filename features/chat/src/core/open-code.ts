import type { AgentSelection, DesktopAgentSummary } from '@difm/contracts';

/** The one rule for "is this OpenCode model free": its ID carries a `free` token, or its name says so. */
export function isFreeModel({ id, label = '' }: { id: string; label?: string }) {
  return /(?:^|[/:._-])free(?:$|[/:._-])/iu.test(id.slice(id.indexOf('/') + 1)) || /\bfree\b/iu.test(label);
}

/** A concrete `provider/model` ID. An omitted or `default` model would let the CLI choose for itself. */
export function isProviderModel(id?: string) {
  return Boolean(id && /^[^/\s]+\/[^\s]+$/u.test(id));
}

/** Only OpenCode's own free models run in an isolated configuration, which lets unattended runs disable native tools. */
export function isIsolatedOpenCodeModel(model?: string) {
  return Boolean(model?.startsWith('opencode/') && isFreeModel({ id: model }));
}

export const runFailureNotice = 'The run could not finish. Check the selected agent and its login in Do It For Me.';

/** What a paired phone or messaging channel answers when the chosen engine cannot run its messages. */
export const appToolEngineNotice = 'For unattended runs, choose Claude Code, Codex, Gemini (agy) or a free OpenCode model from the opencode/ provider in the Do It For Me assistant picker.';

const engineNames = new Map([
  ['claude', 'Claude Code'], ['codex', 'Codex'], ['antigravity', 'Gemini (agy)'], ['opencode', 'OpenCode'],
  ['fast-api', 'Fast (API key)'], ['external-driver', 'External driver'],
]);

export function missingEngineNotice(id: string) {
  return `${engineNames.get(id) ?? 'The selected engine'} is not installed. ${appToolEngineNotice}`;
}

export const managedOpenCodeNotice = 'This computer has a managed OpenCode configuration, so free models from opencode/ cannot run in isolation here. Choose another model or engine.';

function openCodeChoices(agents: DesktopAgentSummary[]) {
  return agents.find(({ id }) => id === 'opencode')?.models ?? [];
}

function isUnchosen({ model }: AgentSelection) {
  return !model || model === 'default';
}

// An omitted model would let the CLI choose a public free model on the first turn.
export function providerSelection(selection: AgentSelection, agents: DesktopAgentSummary[]) {
  if (selection.agentId !== 'opencode') return selection;
  // A free model is only ever used when its exact ID is named.
  const models = openCodeChoices(agents);
  const model = isUnchosen(selection) ? models.find((choice) => !isFreeModel(choice))?.id : selection.model;
  return models.some(({ id }) => id === model) ? { ...selection, model } : undefined;
}

/** When only free models are listed, the picker can open OpenCode so the person can choose one. */
export function unchosenSelection(selection: AgentSelection, agents: DesktopAgentSummary[]): AgentSelection | undefined {
  if (selection.agentId !== 'opencode' || !isUnchosen(selection) || !openCodeChoices(agents).length) return undefined;
  return { agentId: selection.agentId };
}
