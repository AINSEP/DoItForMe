import type { ToolExecutionContext, ToolRegistration } from '@jini-ai/core';
import { z } from 'zod';
import { chatRun, command, jsonOutput } from './commands.ts';

export const loadPluginInput = z.strictObject({
  pluginId: z.string().min(1), skill: z.string().min(1).optional(), file: z.string().min(1).optional(),
});

export function loadPluginInputSchema() {
  const { $schema: _dialect, ...schema } = z.toJSONSchema(loadPluginInput, { target: 'draft-7', io: 'input' });
  return schema;
}

// Jini still owns the pinned plugin resolver and its request lifetime. Bind only
// that handler, with the same Zod input used to advertise its Jini catalog entry.
export function bindJiniPluginLoader(load: ToolRegistration, remap: (context: ToolExecutionContext) => ToolExecutionContext) {
  return command({
    id: 'plugin.load', description: load.descriptor.description ?? 'plugin.load',
    input: loadPluginInput, inputSchema: loadPluginInputSchema(), risk: 'read', output: jsonOutput,
    apply: (input, caller) => {
      const { context, options } = chatRun(caller);
      return load.handler(remap({ ...context, input }), options);
    },
  });
}
