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

const record = '00000000-0000-4000-8000-000000000001';
const firstCalls = new Map<string, { shape: string; input: Record<string, unknown> }>([
  ['navigation.open', { shape: '{page: string, item?: string, tab?: string}', input: { page: 'memory' } }],
  ['task.open', { shape: '{id: task UUID}', input: { id: record } }],
  ['deck.open', { shape: '{id: deck UUID}', input: { id: record } }],
  ['pdf.open', { shape: '{id: PDF Library UUID}', input: { id: record } }],
  ['files.open', { shape: '{key: file item key}', input: { key: 'library:' + record } }],
  ['memory.search', { shape: '{query: string}', input: { query: 'packing checklist preference' } }],
]);

export const supportsFirstCall = (command: string) => firstCalls.has(command);

export function firstCallRecovery(command: string, error?: z.ZodError) {
  const guide = firstCalls.get(command);
  if (!guide) return;
  const example = { command, input: guide.input };
  return { status: 'invalid', started: false, shape: guide.shape, example,
    message: `${error ? issues(error) : 'The arguments did not match the command'}. Send ${guide.shape}. Worked example: ${JSON.stringify(example)}. Replace example values with the requested target.` };
}

function issues(error: z.ZodError) {
  return error.issues.flatMap((issue) => {
    // Use structured keys, never the rejected argument values. "Unrecognized key: ..."
    // looks like a labeled credential to the output scrubber.
    if (issue.code === 'unrecognized_keys') return issue.keys.map((key) => `Unknown field ${JSON.stringify(key.slice(0, 80))}`);
    const path = issue.path.length ? ` at ${JSON.stringify(issue.path.map(String).join('.'))}` : '';
    return [issue.message + path];
  }).join('. ').slice(0, 600);
}

/** The surface tool's own arguments did not parse. */
export function argumentError(tool: string, error: z.ZodError) {
  return `${tool} could not use these arguments: ${issues(error)}. Send ${usage[tool] ?? 'the documented arguments'}.`;
}

/** A command failed; a command-input error points at describe_command so the next call can be right. */
function schemaFields(schema: Record<string, unknown> | undefined) {
  const fields = schema?.properties;
  if (!fields || typeof fields !== 'object') return '';
  const allowed = Object.keys(fields).slice(0, 30).join(', ');
  const required = Array.isArray(schema?.required) ? schema.required.filter((name) => typeof name === 'string').join(', ') : '';
  return (allowed ? ` Allowed fields are ${allowed}.` : '') + (required ? ` Required fields are ${required}.` : '');
}

export function commandError(error: unknown, command: unknown, schema?: Record<string, unknown>) {
  if (error instanceof z.ZodError) {
    const id = typeof command === 'string' ? command : 'the command';
    return `${id} rejected its input: ${issues(error)}.${schemaFields(schema)} Call describe_command with {"command": "${id}"} for its input schema, then retry.`;
  }
  return error instanceof Error && error.message ? error.message : 'The command failed.';
}

export function unknownCommand(command: string, suggestions: string[]) {
  const hint = suggestions.length ? ` Closest matches: ${suggestions.join(', ')}.` : '';
  return `There is no command "${command}".${hint} Call search_commands with a few words about the action to find command IDs.`;
}

export function missingLocalCalendar(id: string) {
  if (!/^calendar\.(?:open|navigate|range|context|read|refresh|select|tab|create|update|delete|moveTask|today)$/u.test(id)) return;
  return { status: 'unavailable', started: false,
    message: 'The local Calendar plugin is not installed or did not load. No event was saved. Do not substitute a task, reminder, or external calendar.' } as const;
}

export function unavailableCommand(id: string) {
  return `"${id}" is not available in this chat. Call search_commands to see the commands you can use here.`;
}

export function writeThroughRead(id: string) {
  return `"${id}" changes data, so find and get cannot run it. Call invoke with the same command and input.`;
}
