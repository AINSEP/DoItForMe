import type { Invoke, RendererCommandCall } from '@difm/contracts/renderer-command';

export function createCommandPort(transport: (call: RendererCommandCall) => Promise<unknown>): Invoke {
  return ((id, input) => transport({ id, input })) as Invoke;
}
