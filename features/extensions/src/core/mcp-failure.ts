import { McpCatalogBudgetError, type McpFailure } from '@difm/contracts';

/** One saved row that no longer parses. The list reports it by name instead of hiding the server. */
export class McpSourceUnreadableError extends Error {
  constructor(id: string, cause: unknown) {
    super(`Saved MCP server ${id} could not be read.`, { cause });
    this.name = 'McpSourceUnreadableError';
  }
}

function messages(error: unknown) {
  const found: string[] = [];
  let current = error;
  for (let depth = 0; depth < 4 && current instanceof Error; depth += 1) {
    found.push(current.message, String((current as { code?: unknown }).code ?? ''));
    current = current.cause;
  }
  return found.join('\n');
}

const patterns: readonly [RegExp, (match: RegExpMatchArray) => McpFailure][] = [
  [/connect timed out after (\d+)ms|timed out after (\d+)ms/, (match) => ({ reason: 'timeout', seconds: Math.round(Number(match[1] ?? match[2]) / 1000) })],
  [/ENOENT|not found on PATH|could not find|is not installed|launch.*unavailable/i, () => ({ reason: 'not-found' })],
  [/with HTTP (\d{3})/, (match) => ({ reason: 'http', status: Number(match[1]) })],
  [/session (?:is )?closed|exited|EPIPE/, () => ({ reason: 'stopped' })],
  [/not valid JSON|carried no JSON-RPC|exceeded \d+ bytes|JSON-RPC error/, () => ({ reason: 'unreadable' })],
  [/ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET|fetch failed/, () => ({ reason: 'unreachable' })],
];

/** Map a connection error to a fixed, person-readable reason. The raw text stays out of the view. */
export function mcpFailure(error: unknown, { launchUnavailable = false } = {}): McpFailure {
  if (error instanceof McpCatalogBudgetError) return { reason: 'catalog-budget', code: error.code, message: error.message };
  if (launchUnavailable) return { reason: 'not-found' };
  const text = messages(error);
  for (const [pattern, build] of patterns) {
    const match = text.match(pattern);
    if (match) return build(match);
  }
  return { reason: 'unknown' };
}
