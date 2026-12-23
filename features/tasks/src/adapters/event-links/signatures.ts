import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { timingSafeTokenMatch } from '@jini-ai/core';
import type { EventProof, EventReceiverPorts } from '../../core/event-links/types.ts';

function matches(presented: string, expected: string) {
  return timingSafeTokenMatch({ presented, expected, timingSafeEqual: ({ left, right }) => timingSafeEqual(left, right) });
}

type VerifyInput = { body: Uint8Array; keys: readonly Uint8Array[] };
const windowMs = 5 * 60 * 1000;

function standardDelivery({ body, keys, proof, now }: VerifyInput & { proof: EventProof['standard']; now: number }) {
  const { id, timestamp, signature } = proof ?? {};
  if (!id || !/^[A-Za-z0-9_+-]{1,256}$/.test(id) || !timestamp || !/^[0-9]{1,16}$/.test(timestamp) || !signature) return;
  const seconds = Number(timestamp);
  if (!Number.isSafeInteger(seconds) || Math.abs(now - seconds * 1000) > windowMs) return;
  const candidates = signature.split(' ');
  const valid = keys.some((key) => {
    const digest = createHmac('sha256', key).update(id + '.' + timestamp + '.').update(body).digest('base64');
    return candidates.some((candidate) => matches(candidate, 'v1,' + digest));
  });
  if (valid) return id;
}

function githubVerified({ body, keys, proof }: VerifyInput & { proof: EventProof['github'] }) {
  const signature = proof?.signature;
  if (!signature || !/^sha256=[0-9a-f]{64}$/.test(signature)) return false;
  return keys.some((key) => matches(signature, 'sha256=' + createHmac('sha256', key).update(body).digest('hex')));
}

export const verifyEventSignature: EventReceiverPorts['verify'] = ({ profile, body, proof, keys, now }) => {
  if (profile !== 'standard' && profile !== 'github') return;
  const delivery = profile === 'standard'
    ? standardDelivery({ body, keys, now, proof: proof.standard })
    : githubVerified({ body, keys, proof: proof.github });
  if (!delivery) return;
  const bodyHash = createHash('sha256').update(body).digest('hex');
  return { bodyHash, duplicateKey: delivery === true ? bodyHash : delivery };
};
