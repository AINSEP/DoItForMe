import { revisionBinding, defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { z } from 'zod';
import type { bindPluginPageRuntime } from '../../adapters/views/plugin-page-runtime.ts';

const command = defineCommand<Caller>();

export function registerPluginPageAccess(registry: CommandRegistry<Caller>, pages: ReturnType<typeof bindPluginPageRuntime>) {
  registry.register(command({ output: jsonOutput, id: 'page.pluginAccess', description: 'Ask the owner to grant or revoke access to one reviewed plugin page found by template.search. Pass its contribution ID, digest and grant boolean. After approval, open the returned page with navigation.open. Does not run page actions.',
    input: z.strictObject({ contribution: z.string().min(1).max(200), digest: z.string().regex(/^[a-f0-9]{64}$/u), grant: z.boolean() }),
    risk: 'external', riskFor: (_, caller) => caller.actor === 'user' ? 'local-reversible' : 'external',
    approvalBinding: revisionBinding('1', 'page.pluginAccess', z.strictObject({ contribution: z.string().min(1).max(200), digest: z.string().regex(/^[a-f0-9]{64}$/u), grant: z.boolean() }), (input) => JSON.stringify(pages.accessTarget(input))),
    approval: (input) => {
      const { title, requiresPermissions } = pages.accessTarget(input);
      return { title: input.grant ? 'Grant plugin page access?' : 'Revoke plugin page access?',
        detail: [title, ...requiresPermissions].join('\n'), confirmLabel: 'Confirm' };
    },
    apply: (input) => {
      const { pluginId, routeKey } = pages.accessTarget(input);
      pages.request({ ...input, type: 'pluginPageAccess' });
      return { page: `plugin/${pluginId}/${routeKey}`, granted: input.grant };
    } }));
}
