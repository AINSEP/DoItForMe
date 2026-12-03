import { z } from 'zod';

/**
 * Errors the model can act on. Each names what was wrong and what to send instead, because the
 * model reads only this text when it repairs a call.
 */
const usage: Record<string, string> = {
  find: '{"command": "task.list", "input": {}}',
  get: '{"command": "task.get", "input": {"id": "..."}}',
  invoke: '{"command": "task.create", "input": {"title": "..."}}',
  search_commands: '{"query": "create task"} (or {} to list commands)',
  describe_command: '{"command": "task.create"}',
  undo: '{}',
};

function issues(error: z.ZodError) {
  return z.prettifyError(error).replace(/\s*\n\s*/gu, ' ').slice(0, 600);
}

/** The surface tool's own arguments did not parse. */
export function argumentError(tool: string, error: z.ZodError) {
  return `${tool} could not use these arguments: ${issues(error)}. Send ${usage[tool] ?? 'the documented arguments'}.`;
}

/** A command failed; a command-input error points at describe_command so the next call can be right. */
export function commandError(error: unknown, command: unknown) {
  if (error instanceof z.ZodError) {
    const id = typeof command === 'string' ? command : 'the command';
    return `${id} rejected its input: ${issues(error)}. Call describe_command with {"command": "${id}"} for its input schema, then retry.`;
  }
  return error instanceof Error && error.message ? error.message : 'The command failed.';
}

export function unknownCommand(command: string, suggestions: string[]) {
  const hint = suggestions.length ? ` Closest matches: ${suggestions.join(', ')}.` : '';
  return `There is no command "${command}".${hint} Call search_commands with a few words about the action to find command IDs.`;
}

export function unavailableCommand(id: string) {
  return `"${id}" is not available in this chat. Call search_commands to see the commands you can use here.`;
}

export function writeThroughRead(id: string) {
  return `"${id}" changes data, so find and get cannot run it. Call invoke with the same command and input.`;
}
