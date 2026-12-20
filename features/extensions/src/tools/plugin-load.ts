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
    id: 'plugin.load', description: load.descriptor.description ?? 'Load an installed Agent Plugin’s guidance, skill instructions, or supporting file by pluginId.\nUse when: loading domain guidance for an Agent Plugin found via plugin.searchLocal before acting in its domain.\nDon\'t use when: searching installed Agent Plugins — use plugin.searchLocal instead; or reading a general plugin manifest — use plugin.readFile instead.\nArguments: pluginId (non-empty plugin ID from plugin.searchLocal), optional skill (declared skill name), and optional file (path relative to the skill folder, default SKILL.md).\nReturns: Loaded Agent Plugin guidance text and load status.\nSide effects: None; read-only.\nFails when: Called outside a chat run or input fails validation (INPUT), or command is unavailable (UNAVAILABLE).\nKeywords: load plugin guidance, open agent plugin, read skill file. Examples: "Load guidance for this agent plugin"; "Fetch the SKILL.md file for the matched plugin."',
    input: loadPluginInput, inputSchema: loadPluginInputSchema(), risk: 'read', output: jsonOutput,
    apply: (input, caller) => {
      const { context, options } = chatRun(caller);
      return load.handler(remap({ ...context, input }), options);
    },
  });
}
