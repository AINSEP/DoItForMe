import type { NativeCapabilities } from '@jini-ai/core/contracts/agents';

/**
 * The CLI's own tools that a person can switch on for the chat.
 * The person's own MCP servers are not offered: their calls would skip the app's approval cards.
 */
export const cliAccessKeys = ['shell', 'fileWrite', 'web', 'subagents', 'workflows', 'userSettings'] as const satisfies readonly (keyof NativeCapabilities)[];
export type CliAccessKey = (typeof cliAccessKeys)[number];
/** Unset is off: nothing is granted until the person turns it on. */
export type CliAccess = Partial<Record<CliAccessKey, boolean | undefined>>;

export const cliAccessRows: readonly { key: CliAccessKey; label: string; description: string }[] = [
  { key: 'shell', label: 'Bash/shell', description: 'Run terminal commands such as git, npm or scripts.' },
  { key: 'fileWrite', label: 'File edit/write', description: 'Create and edit files with the CLI’s file tools.' },
  { key: 'web', label: 'Web fetch', description: 'Open web addresses with the CLI’s web fetch. Web search stays on either way.' },
  { key: 'subagents', label: 'Subagents/Task', description: 'Hand parts of a task to other agents. Stays off while the assistant controls Chrome through Claude.' },
  { key: 'workflows', label: 'Workflows', description: 'Use scheduled tasks, worktrees and remote workflows.' },
  { key: 'userSettings', label: 'Your skills and settings', description: 'Load your own CLI skills, settings, hooks and plugins.' },
];

/** What a person must know before turning any of it on. */
export const cliAccessNote = 'Applies to Claude Code and Codex, and only to messages you type here. With any switch on, the CLI can read files on this computer. Commands and file changes run here without an approval card.';

export const hasCliAccess = (access: CliAccess | undefined): access is CliAccess => cliAccessKeys.some((key) => access?.[key] === true);
