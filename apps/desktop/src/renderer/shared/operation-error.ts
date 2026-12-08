export function operationError({ error, fallback }: { error: unknown; fallback: string }) {
  return error instanceof Error ? error.message.replace(/^Error invoking remote method '[^']+': (?:\w*Error: )?/u, '') : fallback;
}

export function taskError({ error }: { error: unknown }) {
  return operationError({ error, fallback: 'The task operation could not finish.' });
}
