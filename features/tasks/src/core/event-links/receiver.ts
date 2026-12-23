import type { EventLink, EventProof, EventReceiverPorts, MappedEvent } from './types.ts';

type Delivery = { linkId: string; body: Uint8Array; proof: EventProof };
type Outcome = 'accepted' | 'missing' | 'unauthenticated' | 'unavailable';

function readField(payload: object, key: string, limit: number) {
  const value: unknown = Object.hasOwn(payload, key) && Reflect.get(payload, key);
  return typeof value === 'string' ? value.trim().slice(0, limit) || undefined : undefined;
}

function decodePayload(body: Uint8Array): object | null {
  try {
    const payload: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body));
    return payload !== null && typeof payload === 'object' && !Array.isArray(payload) ? payload : null;
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) return null;
    throw error;
  }
}

function mapFields(body: Uint8Array, map: EventLink['fields']): MappedEvent['fields'] {
  const payload = decodePayload(body);
  if (!payload) return null;
  const title = readField(payload, map.title, 120) ?? map.fallbackTitle.trim().slice(0, 120);
  const details = map.details && readField(payload, map.details, 4_000);
  return title ? { title, ...(details && { details }) } : null;
}

export function bindEventReceiver(ports: EventReceiverPorts) {
  return async ({ linkId, body, proof }: Delivery): Promise<Outcome> => {
    try {
      const link = ports.findLink(linkId);
      if (!link || link.paused) return 'missing';
      const now = ports.now();
      const keys = await ports.secrets(link, now);
      const verified = ports.verify({ profile: link.profile, body, proof, keys, now });
      if (!verified) return 'unauthenticated';
      const accepted = ports.record(link, { ...verified, id: ports.newId(), receivedAt: now,
        fields: mapFields(body, link.fields) });
      return accepted ? 'accepted' : 'missing';
    } catch (error) {
      // Only a fixed outcome crosses the transport boundary.
      if (error instanceof Error) return 'unavailable';
      throw error;
    }
  };
}
