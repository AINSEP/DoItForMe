import { operationError, redactSecrets } from '@difm/contracts';

/** A cancelled renderer request leaves the previous status intact. */
export function actionableFailure(error: unknown) {
  return !(error instanceof Error && error.name === 'AbortError');
}

export function reportSettingsFailure(error: unknown, operation: string) {
  if (error instanceof Error && error.name === 'AbortError') return;
  // Status failures don't need provider errors or values in the renderer console.
  console.warn('[difm]', operation, error instanceof Error ? 'error' : 'rejection');
}

const catalogLoadFailure = 'Could not load MCP servers.';

/** Drops the transport's own prefixes so the person reads the message, not the error class. */
export function failureText(error: unknown) {
  if (!(error instanceof Error)) return catalogLoadFailure;
  const message = operationError({ error, fallback: 'The MCP server operation could not finish.' });
  // The browser host sends the code beside the message; the desktop host already writes it into the message.
  const { code } = error as { code?: unknown };
  const detail = typeof code === 'string' && !message.startsWith('[') ? `[${code}] ${message}` : message;
  return redactSecrets({ input: detail }, { redactPii: true });
}
