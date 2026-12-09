import { z } from 'zod';

/**
 * Errors the model can act on. Each names what was wrong and what to send instead, because the
 * model reads only this text when it repairs a call.
 */
const usage: Record<string, string> = {
  run_command: '{"command": "task.create", "input": {"title": "..."}}',
  undo: '{}',
};

const firstCalls = new Set(['navigation.open', 'task.open', 'deck.open', 'pdf.open', 'files.open', 'memory.search']);
export const supportsFirstCall = (command: string) => firstCalls.has(command);

function issueCorrections(issues: readonly z.core.$ZodIssue[], parent: readonly PropertyKey[] = []): string[] {
  return issues.flatMap((issue) => {
    const path = [...parent, ...issue.path];
    if (issue.code === 'invalid_union' && issue.errors.length) return issue.errors.flatMap((branch) => issueCorrections(branch, path));
    // Use structured keys, never the rejected argument values. "Unrecognized key: ..."
    // looks like a labeled credential to the output scrubber.
    if (issue.code === 'unrecognized_keys') {
      return issue.keys.map((key) => `Unknown field ${JSON.stringify([...path, key].map(String).join('.').slice(0, 80))}`);
    }
    return [issue.message + (path.length ? ` at ${JSON.stringify(path.map(String).join('.'))}` : '')];
  });
}

export function fieldCorrections(error: z.ZodError) {
  return [...new Set(issueCorrections(error.issues))];
}

/** The surface tool's own arguments did not parse. */
export function argumentError(tool: string, error: z.ZodError) {
  return `${tool} could not use these arguments: ${fieldCorrections(error).join('. ').slice(0, 600)}. Send ${usage[tool] ?? 'the documented arguments'}.`;
}

export function commandError(error: unknown) {
  return error instanceof Error && error.message ? error.message : 'The command failed.';
}

export function unknownCommand(command: string) {
  return `There is no command "${command}". Call search_tools with a few words about the action to find command IDs.`;
}

export function missingLocalCalendar(id: string) {
  if (!/^calendar\.(?:open|navigate|range|context|read|refresh|select|tab|create|update|delete|moveTask|today)$/u.test(id)) return;
  return { status: 'unavailable', started: false,
    message: 'The local Calendar plugin is not installed or did not load. No event was saved. Do not substitute a task, reminder, or external calendar.' } as const;
}

export function unavailableCommand(id: string) {
  return `"${id}" is not available in this chat. Call search_tools to see the commands you can use here.`;
}
