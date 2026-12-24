import { revisionBinding, defineCommand, jsonOutput, type Caller, type CommandRegistry } from '@difm/commands';
import { z } from 'zod';
import type { bindPluginPageRuntime } from '../../adapters/views/plugin-page-runtime.ts';

const command = defineCommand<Caller>();

// The words for each permission a bundled plugin page asks for. An unknown one is shown as written.
const permissionNames: Readonly<Record<string, string>> = { 'simulate-delivery': 'Simulate delivery' };

export function registerPluginPageAccess(registry: CommandRegistry<Caller>, pages: ReturnType<typeof bindPluginPageRuntime>) {
  registry.register(command({ output: jsonOutput, id: 'page.pluginAccess', approvalCopy: { title: 'Change this plugin page’s access?', summary: 'Gives or removes the permissions listed for this page.', actionVerb: 'Confirm' }, description: 'Request owner confirmation to grant or revoke access to a reviewed plugin page.\nUse when: A reviewed-sandbox plugin page found via template.search needs an owner access grant before opening, or the user asks to revoke its access.\nDon\'t use when: Opening a plugin page that already has access — use navigation.open instead; installing a kind "template" page — use template.install instead.\nArguments: Required contribution (qualifiedId from template.search, 1-200 chars), digest (64-char lowercase hex SHA-256 from template.search), and grant (boolean; true to grant, false to revoke).\nReturns: Object with page (route string "plugin/<pluginId>/<routeKey>") and granted (boolean).\nSide effects: Prompts the owner for confirmation when invoked by an agent, updates the persisted plugin page access grant, and revokes mounts if revoked. Does not open the page or run page actions.\nFails when: Throws CommandRefusal with code INPUT on invalid arguments; CHANGED if the plugin page changed during approval; Error if the page is incompatible, digest mismatches, or plugin is disabled when granting; CommandApprovalError if declined or cancelled; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: plugin page permission, grant page access, revoke plugin page. Examples: "Approve access for that plugin page so I can open it"; "Revoke access for the analytics plugin page".',
    input: z.strictObject({ contribution: z.string().min(1).max(200), digest: z.string().regex(/^[a-f0-9]{64}$/u), grant: z.boolean() }),
    risk: 'external', riskFor: (_, caller) => caller.actor === 'user' ? 'local-reversible' : 'external',
    approvalBinding: revisionBinding('1', 'page.pluginAccess', z.strictObject({ contribution: z.string().min(1).max(200), digest: z.string().regex(/^[a-f0-9]{64}$/u), grant: z.boolean() }), (input) => JSON.stringify(pages.accessTarget(input))),
    approval: (input) => {
      const { title, requiresPermissions } = pages.accessTarget(input);
      return { title: input.grant ? 'Grant plugin page access?' : 'Revoke plugin page access?',
        detail: [title, ...requiresPermissions.map((permission) => permissionNames[permission] ?? permission)].join('\n'), confirmLabel: 'Confirm' };
    },
    apply: (input) => {
      const { pluginId, routeKey } = pages.accessTarget(input);
      pages.request({ ...input, type: 'pluginPageAccess' });
      return { page: `plugin/${pluginId}/${routeKey}`, granted: input.grant };
    } }));
}
