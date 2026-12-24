import type { taskUpdateInput } from '@difm/contracts';
import type { z } from 'zod';

export function dependenciesOnly({ id: _id, dependencyIds, ...changes }: z.output<typeof taskUpdateInput>) {
  return dependencyIds !== undefined && Object.values(changes).every((value) => value === undefined);
}
