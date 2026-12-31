/**
 * The assistant's and the app's theme commands. Reading, switching, exporting and importing are Jini's
 * appearance tools; removing a theme and reading an imported theme's fonts and pictures are service calls
 * Jini leaves to the host.
 */
import { createToolRegistry, ToolInputError, type ToolPolicy } from '@jini-ai/core';
import { createToolExecutor } from '@jini-ai/daemon';
import { createAppearanceToolRegistrations, type AppearanceService } from '@jini-ai/theming/server';
import { jsonOutput, revisionBinding } from '@difm/commands';
import { z } from 'zod';
import { command, type CommandCaller, type DesktopRegistry } from '../commands/service.ts';
import { createDesktopAppearance } from './service.ts';

const principal = { id: 'desktop-operator', roles: ['owner'] };
const policy: ToolPolicy = { authorize: ({ principal: caller }) => caller.id === principal.id ? 'allow' : 'deny' };
/** Jini's appearance tools, registered in a loop: the parity check reads their command IDs from these keys. */
export const appearanceCommandExamples: Record<string, Record<string, unknown>> = {
  'appearance.get': {}, 'appearance.set': { theme: 'classic' }, 'appearance.export': {},
  'appearance.import': { name: 'Rose', css: ':root { --primary: #c4356a; }' },
};
const searchSchema = z.object({ search: z.object({ keywords: z.string(), queries: z.array(z.string()) }) });
const themeId = z.strictObject({ id: z.string().min(1).max(100) });

function registerTools(registry: DesktopRegistry, appearance: AppearanceService) {
  const tools = createToolRegistry({});
  const executor = createToolExecutor({ registry: tools });
  const execute = async (toolId: string, args: unknown, caller: CommandCaller) => {
    const result = await executor.execute({ principal, run: { id: caller.turn }, toolId, input: args },
      caller.signal ? { signal: caller.signal } : {});
    if (result.status !== 'completed') throw new ToolInputError({ message: result.error ?? 'The appearance change did not complete.' });
    return result.output;
  };
  for (const registration of createAppearanceToolRegistrations({ appearance, policy })) {
    // Jini 0.7.65 also offers appearance.remove. The one below carries this app's delete card and revision check.
    if (registration.descriptor.id === 'appearance.remove') continue;
    tools.register(registration);
    const { id, description, inputSchema, sideEffects, metadata } = registration.descriptor;
    const { keywords, queries } = searchSchema.parse(metadata).search;
    registry.register(command({
      id, description: `${description ?? id}\nKeywords: ${keywords}. Examples: ${queries.map((query) => `"${query}"`).join('; ')}.`,
      input: z.record(z.string(), z.unknown()), output: jsonOutput,
      // Jini's set schema is a oneOf of two object shapes; tool schemas also need the top-level type.
      inputSchema: { type: 'object', ...z.record(z.string(), z.unknown()).parse(inputSchema) },
      example: appearanceCommandExamples[id] ?? {},
      usageNotes: 'Read appearance.get first for the theme IDs. Token patches (`tokens`) are not available yet.',
      risk: sideEffects === 'none' ? 'read' : 'local-reversible',
      apply: (args, caller) => execute(id, args, caller),
    }));
  }
}

function registerAppearanceCommands({ registry, appearance }: { registry: DesktopRegistry; appearance: AppearanceService }) {
  registerTools(registry, appearance);
  registry.register(command({
    id: 'appearance.assets',
    description: 'Read the fonts and background pictures of an imported theme.\nUse when: the app draws an imported theme.\nDon\'t use when: listing or switching themes; use appearance.get or appearance.set.\nArguments: id (an imported theme ID from appearance.get).\nReturns: { fonts, backdrop } as base64 and data URLs.\nSide effects: none.\nFails when: the theme was removed.\nKeywords: theme fonts, theme pictures. Examples: "What fonts does my imported theme use?".',
    input: themeId, output: jsonOutput, risk: 'read', example: { id: 'custom-0000' },
    usageNotes: 'Only imported themes have their own files.',
    apply: async (input) => ({ ...await appearance.fonts(input), ...await appearance.backdrop(input) }),
  }));
  registry.register(command({
    id: 'appearance.remove',
    description: 'Delete an imported theme, after owner approval.\nUse when: the user asks to remove a theme they imported.\nDon\'t use when: switching themes; use appearance.set. Built-in themes cannot be removed.\nArguments: id (an imported theme ID from appearance.get).\nReturns: the updated appearance state.\nSide effects: deletes the theme and its files; if it was active, the default theme takes over.\nFails when: the theme was already removed.\nKeywords: remove imported theme, delete theme. Examples: "Delete the theme I imported".',
    input: themeId, output: jsonOutput, risk: 'destructive', example: { id: 'custom-0000' },
    usageNotes: 'Export the theme first if the user may want it back.',
    approvalCopy: { title: 'Remove this theme?', summary: 'Deletes a theme you imported.', actionVerb: 'Remove theme' },
    approvalBinding: revisionBinding('1', 'appearance.remove', themeId, async ({ id }) =>
      [{ kind: 'appearance-theme', id, version: JSON.stringify((await appearance.get()).imported.find((theme) => theme.id === id) ?? null) }]),
    apply: (input) => appearance.remove(input),
  }));
}

/** Opens the profile's theme choice and adds the theme commands to the app's registry. */
export async function withAppearance<T extends { registry: DesktopRegistry }>(bound: T, ports: Parameters<typeof createDesktopAppearance>[0]): Promise<T> {
  registerAppearanceCommands({ registry: bound.registry, appearance: await createDesktopAppearance(ports) });
  return bound;
}
