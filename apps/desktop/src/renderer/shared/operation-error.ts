import { operationError } from '@difm/contracts';

export function taskError({ error }: { error: unknown }) {
  return operationError({ error, fallback: 'The task operation could not finish.' });
}
