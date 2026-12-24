import { revisionBinding } from '@difm/commands';
import { geminiToolsSetupCode, redactSecrets } from '@difm/contracts';
import { geminiToolStatus, type GeminiToolState } from '../../contracts/gemini-tools.ts';
import { emptyInput } from './actions.ts';
import { command, type DesktopRegistry } from './service.ts';

import type { GeminiTools } from '@difm/contracts';
export type { GeminiTools };

/** A setup problem in the app's own words, which the chat shows as written. */
export const geminiSetupError = (message: string) => Object.assign(new Error(message), { code: geminiToolsSetupCode });

export function requireGeminiTools(tools: GeminiTools | undefined, state: GeminiToolState, evaluation = false) {
  if (tools) return tools.requireReady(state, evaluation);
  // No engine adapter was bound in this host. Do not attempt setup or start a bridged run.
  throw geminiSetupError('Do It For Me could not read the Antigravity tool settings. Check the Antigravity config and try again.');
}

const approval = {
  title: 'Let Gemini use Do It For Me tools',
  summary: 'Lets Gemini in Antigravity use Do It For Me tools. Each Gemini run gets its own temporary key.',
  actionVerb: 'Allow Gemini tools',
};
const detail = 'Adds Do It For Me to Antigravity’s tool list, and lets Gemini use those tools during a run without asking again in Antigravity. No key is saved.';

export function registerGeminiToolCommands({ registry, tools, evaluation }: {
  registry: DesktopRegistry; tools: () => Promise<GeminiTools | undefined>; evaluation: boolean;
}) {
  const report = async (state: GeminiToolState, canSetup: boolean) => {
    if (state !== 'conflict') return { state, canSetup };
    // A name is a config key someone typed, so it is shown redacted and short.
    const others = (await (await tools())?.blockers?.())?.map((name) => redactSecrets({ input: name }).slice(0, 60));
    return { state, canSetup, ...(others?.length && { others }) };
  };
  const status = async () => report(await (await tools())?.status() ?? 'unreadable', !evaluation);
  registry.register(command({ id: 'agent.geminiToolsStatus', description: 'Check whether Gemini (Antigravity or agy) is configured to use Do It For Me workspace tools.\nUse when: verifying if Gemini / Antigravity can access Do It For Me tools before starting a Gemini run or troubleshooting missing tools.\nDon\'t use when: actually writing the Antigravity MCP configuration — use agent.setupGeminiTools instead; checking all installed AI CLIs — use workspace.setup.engines instead.\nArguments: none; pass an empty object {}.\nReturns: GeminiToolStatus with state ("ready", "setup-required", "conflict", "permissions", or "unreadable"), canSetup (boolean, false in eval mode) and, on conflict, others (names of the other tool servers and hooks to turn off in Antigravity).\nSide effects: none (read-only check of local Antigravity config); does NOT modify files.\nFails when: unexpected fields are provided (INPUT).\nKeywords: gemini tools status, antigravity mcp check, agy tools ready. Example requests: "Can Gemini use Do It For Me tools right now?"; "Check if Antigravity MCP setup is ready".',
    input: emptyInput, output: geminiToolStatus, risk: 'read', apply: status }));
  if (evaluation) return;
  registry.register(command({ id: 'agent.setupGeminiTools', description: 'Register the Do It For Me Jini MCP bridge in local Antigravity settings so Gemini can use workspace tools.\nUse when: agent.geminiToolsStatus reports setup-required, permissions, or conflict and the user wants to enable Do It For Me tools for Gemini/Antigravity.\nDon\'t use when: only checking current readiness — use agent.geminiToolsStatus instead; checking CLI installation status — use workspace.setup.engines instead.\nArguments: none; pass an empty object {}.\nReturns: GeminiToolStatus with updated state ("ready", "conflict", or "permissions") and canSetup: true.\nSide effects: requires explicit owner approval (external risk, requiresRendererApproval); updates ~/.gemini/config/mcp_config.json to add the Jini bridge and grant headless Gemini permission without saving any run key.\nFails when: unexpected keys are passed (INPUT), approval is declined or cancelled (CommandApprovalError), state changed during review (CHANGED), unavailable in evaluation mode (UNAVAILABLE), or setup still ends in setup-required or unreadable (throws Error from requireGeminiTools).\nKeywords: setup gemini tools, connect antigravity mcp, enable agy bridge. Example requests: "Set up Gemini so it can use Do It For Me tools"; "Configure Antigravity MCP bridge for this app".', input: emptyInput, output: geminiToolStatus,
    approvalBinding: revisionBinding('1', 'agent.setupGeminiTools', emptyInput, async () => (await status()).state),
    risk: 'external', requiresRendererApproval: true, approvalCopy: approval,
    approval: () => ({ title: approval.title, detail, confirmLabel: approval.actionVerb }),
    apply: async () => {
      const bound = await tools();
      const state = await bound?.setup() ?? 'unreadable';
      if (state === 'setup-required' || state === 'unreadable') requireGeminiTools(bound, state);
      return report(state, true);
    } }));
}
