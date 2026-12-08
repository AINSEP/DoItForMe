import type { DesktopRegistry } from '../../commands/service.ts';
import { userCall } from '../../commands/service.ts';
import type { CheckedIpc } from './handle-ipc.ts';

/** Wire aliases and envelope translations only. The registry owns command schemas and execution. */
export type CommandRoute = readonly [
  channel: string,
  command: string,
  input?: (raw: unknown) => unknown,
  output?: (value: unknown, raw: unknown) => unknown,
];

export type CommandDispatch = Pick<DesktopRegistry, 'invoke' | 'describe'>;

export const emptyArgs = () => ({});
export const discardResult = () => undefined;

export function mountCommandRoutes({ handleIpc, registry, routes }: Pick<CheckedIpc, 'handleIpc'> & {
  registry: CommandDispatch; routes: readonly CommandRoute[];
}) {
  for (const [channel, id, input, output] of routes) {
    if (!registry.describe(id)) throw new Error('Cannot mount missing command ' + id);
    handleIpc(channel, async (raw) => {
      const value = await registry.invoke(id, input ? input(raw) : raw, userCall());
      return output ? output(value, raw) : value;
    });
  }
}
