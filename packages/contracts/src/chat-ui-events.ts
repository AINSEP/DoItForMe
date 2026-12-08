import type { ChatMessage } from '@jini-ai/chat';
import { parseAgentToRendererMessage } from '@jini-ai/protocol/a2ui';

type Event = NonNullable<ChatMessage['events']>[number];

export function readChatSurface({ event }: { event: Event }) {
  if (event.kind !== 'ext' || event.name !== 'a2ui') return;
  const parsed = parseAgentToRendererMessage({ raw: event.data });
  if (parsed.ok) return parsed.message;
}

function recordSurface({ event, surfaces }: { event: Event; surfaces: Map<string, unknown> }) {
  const data = readChatSurface({ event });
  if (!data) return;
  if ('createSurface' in data) surfaces.set(data.createSurface.surfaceId, []);
  if ('updateComponents' in data && surfaces.has(data.updateComponents.surfaceId)) {
    const { surfaceId, components } = data.updateComponents;
    surfaces.delete(surfaceId);
    surfaces.set(surfaceId, components);
  }
  if ('deleteSurface' in data) surfaces.delete(data.deleteSurface.surfaceId);
}

export function surfaceSnapshots({ messages }: { messages: readonly ChatMessage[] }) {
  const surfaces = new Map<string, unknown>();
  for (const message of messages) {
    for (const event of message.events ?? []) recordSurface({ event, surfaces });
  }
  return Array.from(surfaces, ([surfaceId, components]) => ({ surfaceId, components }));
}

export function groupSurfaceUpdates({ messages }: { messages: ChatMessage[] }) {
  const owners = new Map<string, number>();
  const added = new Map<number, Event[]>();
  const visible = messages.map((message, index) => {
    const events = message.events?.filter((event) => {
      const data = readChatSurface({ event });
      if (!data) return true;
      if ('createSurface' in data) owners.set(data.createSurface.surfaceId, index);
      if (!('updateComponents' in data)) return true;
      const owner = owners.get(data.updateComponents.surfaceId);
      if (owner === undefined) return false;
      if (owner === index) return true;
      const additions = added.get(owner) ?? [];
      additions.push(event);
      added.set(owner, additions);
      return false;
    });
    return events?.length === message.events?.length ? message : { ...message, events };
  });
  return visible.map((message, index) => {
    const additions = added.get(index);
    return additions ? { ...message, events: [...message.events ?? [], ...additions] } : message;
  });
}

export type SurfaceSnapshot = ReturnType<typeof surfaceSnapshots>[number];
