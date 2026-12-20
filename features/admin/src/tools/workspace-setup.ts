import { z } from 'zod';
import { defineCommand, type Caller, type CommandRegistry } from '@difm/commands';
import { type HealthContribution, type SetupEngine, setupEngineQuery } from '@difm/contracts';
import type { AdminValues } from '../core/index.ts';
import { emptyInput } from './input.ts';

export function registerSetupCommands<C extends Caller>({ registry, values, engineHealth }: {
  registry: Pick<CommandRegistry<C>, 'register'>; values: AdminValues; engineHealth: HealthContribution<SetupEngine[], string | undefined>;
}) {
  const command = defineCommand<C>();
  const scans = new Map<string | undefined, Promise<SetupEngine[]>>();
  const key = 'workspace-setup-complete';
  registry.register(command({ id: 'workspace.setup.read',
    description: 'Read whether first-run workspace setup has been completed.\nUse when: Called by the desktop UI to decide whether to show the onboarding/first-run setup flow.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use workspace.setup.engines to check AI engine readiness instead.\nArguments: None (empty object {}).\nReturns: Object with { complete: boolean }.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on unexpected fields, or UNAVAILABLE if disabled.\nKeywords: setup status, onboarding complete, first-run check. Examples: "Check if first-run setup is complete"; "Read onboarding state".',
    input: emptyInput, output: z.strictObject({ complete: z.boolean() }), uiOnly: true, risk: 'read',
    apply: () => ({ complete: values.read({ key }) === true }) }));
  registry.register(command({ id: 'workspace.setup.engines',
    description: 'Check local CLI installation and sign-in status for Claude Code, Codex CLI, and Antigravity.\nUse when: Diagnosing which AI engines are installed or signed in on this machine, including CLIs outside PATH.\nDon\'t use when: Listing available chat agents/models for the picker — use chat.agents instead; rescanning agent inventory — use chat.rescanAgents instead.\nArguments: Optional engineId to check a single engine; omit engineId to scan all engines.\nReturns: Array of objects with id, name, command, and status ("missing-cli", "ok", "missing", or "unknown"). User callers also receive launchPath; agent callers never receive absolute paths.\nSide effects: Runs local CLI health checks (deduplicated per engineId while in flight). Does not modify settings or sign in.\nFails when: Throws CommandRefusal with code INPUT on invalid engineId, or UNAVAILABLE if disabled.\nKeywords: engine status, cli setup, claude code codex sign-in, check engines. Examples: "Are Claude Code and Codex installed and signed in?"; "Check if my AI engines are ready".',
    input: setupEngineQuery, output: z.array(z.strictObject({
      id: z.string(), name: z.string(), command: z.string(), launchPath: z.string().optional(),
      status: z.enum(['missing-cli', 'ok', 'missing', 'unknown']),
    })), risk: 'read',
    apply: async ({ engineId }, { actor }) => {
      let scan = scans.get(engineId);
      if (!scan) {
        scan = Promise.resolve().then(() => engineHealth.check(engineId)).finally(() => { scans.delete(engineId); });
        scans.set(engineId, scan);
      }
      const results = await scan;
      return actor === 'user' ? results : results.map(({ id, name, command: bin, status }) => ({ id, name, command: bin, status }));
    } }));
  registry.register(command({ id: 'workspace.setup.complete',
    description: 'Mark first-run workspace setup as completed in local settings.\nUse when: Called by the desktop UI when the user finishes the onboarding wizard.\nDon\'t use when: Acting as the chat assistant — this command is UI-only; use workspace.setup.engines to inspect engine readiness instead.\nArguments: None (empty object {}).\nReturns: Nothing (void).\nSide effects: Persists workspace-setup-complete as true in admin settings.\nFails when: Throws CommandRefusal with code HUMAN_REQUIRED if called by the agent, INPUT on unexpected fields, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: complete setup, finish onboarding, mark first-run done. Examples: "Finish first-run setup"; "Mark workspace onboarding as completed".',
    input: emptyInput, output: z.void(), outputSchema: {}, uiOnly: true, risk: 'local-reversible',
    apply: () => { values.set({ key, value: true }); } }));
}
