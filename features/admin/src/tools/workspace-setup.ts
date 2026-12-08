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
  registry.register(command({ id: 'workspace.setup.read', description: 'Read whether first-run setup was completed.',
    input: emptyInput, output: z.strictObject({ complete: z.boolean() }), uiOnly: true, risk: 'read',
    apply: () => ({ complete: values.read({ key }) === true }) }));
  registry.register(command({ id: 'workspace.setup.engines', description: 'Check installation and sign-in for Claude Code, Codex CLI, and Antigravity, including CLIs not found on PATH.',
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
  registry.register(command({ id: 'workspace.setup.complete', description: 'Mark first-run setup as completed.',
    input: emptyInput, output: z.void(), outputSchema: {}, uiOnly: true, risk: 'local-reversible',
    apply: () => { values.set({ key, value: true }); } }));
}
