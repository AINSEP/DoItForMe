import { revisionBinding } from '@difm/commands';
import { geminiToolStatus, type GeminiToolState } from '../../contracts/gemini-tools.ts';
import { emptyInput } from './actions.ts';
import { command, type DesktopRegistry } from './service.ts';

import type { GeminiTools } from '@difm/contracts';
export type { GeminiTools };

export function requireGeminiTools(tools: GeminiTools | undefined, state: GeminiToolState, evaluation = false) {
  if (tools) return tools.requireReady(state, evaluation);
  // No engine adapter was bound in this host. Do not attempt setup or start a bridged run.
  throw new Error('Do It For Me could not read the Antigravity tool settings. Check the Antigravity config and try again.');
}

const approval = {
  title: 'Let Gemini use Do It For Me tools',
  summary: 'Register the Do It For Me bridge in your Antigravity settings. Each Gemini run gets its own temporary key.',
  actionVerb: 'Allow Gemini tools',
};
const detail = 'Adds the Jini bridge to ~/.gemini/config/mcp_config.json and grants that bridge permission for headless Gemini. No run key is saved.';

export function registerGeminiToolCommands({ registry, tools, evaluation }: {
  registry: DesktopRegistry; tools: () => Promise<GeminiTools | undefined>; evaluation: boolean;
}) {
  const status = async () => ({ state: await (await tools())?.status() ?? 'unreadable' as const, canSetup: !evaluation });
  registry.register(command({ id: 'agent.geminiToolsStatus', description: 'Check whether Gemini (Antigravity or agy) can use Do It For Me workspace tools.',
    input: emptyInput, output: geminiToolStatus, risk: 'read', apply: status }));
  if (evaluation) return;
  registry.register(command({ id: 'agent.setupGeminiTools', description: approval.summary, input: emptyInput, output: geminiToolStatus,
    approvalBinding: revisionBinding('1', 'agent.setupGeminiTools', emptyInput, async () => (await status()).state),
    risk: 'external', requiresRendererApproval: true, approvalCopy: approval,
    approval: () => ({ title: approval.title, detail, confirmLabel: approval.actionVerb }),
    apply: async () => {
      const bound = await tools();
      const state = await bound?.setup() ?? 'unreadable';
      if (state === 'setup-required' || state === 'unreadable') requireGeminiTools(bound, state);
      return { state, canSetup: true };
    } }));
}
