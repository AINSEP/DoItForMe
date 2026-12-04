import { ToolInputError, type ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { packageToggle } from '../../contracts/plugins.ts';
import type { bindDesktopConfirmation } from '../external-mcp-confirmation.ts';
import type { bindTogglePlugin } from './ipc.ts';
import type { PluginPackages } from './packages.ts';

export function buildPluginToggleTool({ packages, toggle, confirm }: {
  packages: PluginPackages; toggle: ReturnType<typeof bindTogglePlugin>; confirm: ReturnType<typeof bindDesktopConfirmation>;
}): ToolRegistration {
  const review = confirm({ label: 'plugin', confirmation: 'Change the enabled state of this installed plugin?' });
  return {
    descriptor: { id: 'set_plugin_enabled', description: 'Enable or disable an installed plugin at the user’s request. The user must confirm the change in the app.',
      readOnly: false, metadata: { approval: { class: 'edit', confirmation: 'direct' } }, inputSchema: z.toJSONSchema(packageToggle) },
    policy: { authorize: ({ principal }) => principal.id === 'desktop-operator' ? 'allow' : 'deny' },
    handler: async ({ input, run, signal }, options) => {
      const change = packageToggle.parse(input);
      const plugin = packages.get(change);
      if (plugin.enabled === change.enabled) return { ...change, status: 'unchanged' };
      const { confirmed } = await review({ context: { run, signal, onApprovalStateChange: options?.onApprovalStateChange },
        request: { remoteName: 'set_plugin_enabled', arguments: { ...change, name: plugin.name } } });
      if (!confirmed) return { status: 'declined' };
      const current = packages.get(change);
      if (current.digest !== plugin.digest || current.root !== plugin.root) throw new ToolInputError({ message: 'The plugin changed during review. Ask again.' });
      signal.throwIfAborted();
      await toggle(change);
      return { ...change, status: 'updated' };
    },
  };
}
