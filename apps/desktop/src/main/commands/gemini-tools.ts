import { geminiToolsEvalSetupHint, geminiToolStatus, type GeminiToolState } from '../../contracts/gemini-tools.ts';
import { emptyInput } from './actions.ts';
import { command, type DesktopRegistry } from './service.ts';

export type GeminiTools = { status: (workspace?: string) => Promise<GeminiToolState>; setup: () => Promise<GeminiToolState> };

export function requireGeminiTools(state: GeminiToolState, evaluation = false) {
  if (state === 'ready') return;
  if (state === 'conflict') throw new Error('Disable other Antigravity MCP servers and hooks before using Do It For Me tools with Gemini.');
  if (state === 'permissions') throw new Error('Set Antigravity tool permissions to Request Review and remove automatic command grants before using Gemini with Do It For Me.');
  if (state === 'unreadable') throw new Error('Do It For Me could not read the Antigravity tool settings. Check the Antigravity config and try again.');
  throw new Error(evaluation
    ? 'Gemini tools are not set up. ' + geminiToolsEvalSetupHint
    : 'Gemini tools are not set up. Approve “Let Gemini use Do It For Me tools” in chat or Settings → AI agent.');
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
    risk: 'external', requiresRendererApproval: true, approvalCopy: approval,
    approval: () => ({ title: approval.title, detail, confirmLabel: approval.actionVerb }),
    apply: async () => {
      const state = await (await tools())?.setup() ?? 'unreadable';
      if (state === 'setup-required' || state === 'unreadable') requireGeminiTools(state);
      return { state, canSetup: true };
    } }));
}
