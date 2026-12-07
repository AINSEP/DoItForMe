import type { CommandCatalog, CommandContribution } from '@difm/contracts';
import type { CommandCaller } from '../commands/service.ts';

export function commandContribution(id: string, catalog: CommandCatalog<CommandCaller>): CommandContribution<CommandCaller> {
  return { id, bind: (registrar) => {
    for (const definition of catalog) registrar.register(definition);
  } };
}
