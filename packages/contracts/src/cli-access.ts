import type { NativeCapabilities } from '@jini-ai/core/contracts/agents';

/** Jini's native CLI capabilities, in the order the chat settings list them. */
export const cliAccessKeys = ['shell', 'fileWrite', 'userMcp', 'subagents', 'userSettings', 'web', 'workflows', 'loginEnvironment'] as const satisfies readonly (keyof NativeCapabilities)[];
export type CliAccessKey = (typeof cliAccessKeys)[number];
/** Only the switches the person has changed. An unset one takes Jini's local-app default, which is on. */
export type CliAccess = Partial<Record<CliAccessKey, boolean | undefined>>;

export const cliAccessRows: readonly { key: CliAccessKey; label: string; description: string }[] = [
  { key: 'shell', label: 'Shell', description: 'Run native commands.' },
  { key: 'fileWrite', label: 'File edits', description: 'Create and edit files directly.' },
  { key: 'userMcp', label: 'Personal MCP servers', description: 'Use the CLI’s configured MCP tools.' },
  { key: 'subagents', label: 'Subagents', description: 'Delegate work on engines that support it.' },
  { key: 'userSettings', label: 'Personal settings', description: 'Load the CLI’s own settings.' },
  { key: 'web', label: 'Web tools', description: 'Use the engine’s native web tools.' },
  { key: 'workflows', label: 'Workflows', description: 'Use the CLI’s native workflows.' },
  { key: 'loginEnvironment', label: 'Login environment', description: 'Use the local CLI environment.' },
];

/** What a person must know about what is on. */
export const cliAccessNote = 'Applies to every Claude Code and Codex run, including scheduled, messaging, phone and task runs. With any switch on, the CLI can read files on this computer. Commands and file changes run without an approval card. Deleting files, and sending, posting or spending through your personal MCP servers, still ask first. A paid OpenCode model runs only with every switch on, and not in scheduled, messaging or phone runs. Where your OpenCode settings already have a permission rule for a personal MCP server, that rule applies and no card is shown.';

export const hasCliAccess = (access: CliAccess | undefined): access is CliAccess => cliAccessKeys.some((key) => access?.[key] === true);
