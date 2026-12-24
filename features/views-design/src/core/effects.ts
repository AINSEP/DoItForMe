import type { EffectReceipt } from '@difm/contracts';

export type EffectRecord = Pick<EffectReceipt, 'id' | 'digest' | 'created' | 'expires' | 'status'> & {
  payload: string; origin: string;
};
export interface PageEffectRepository {
  get(id: string): EffectRecord | undefined;
  findUnknown(fingerprint: string): EffectRecord | undefined;
  put(row: EffectRecord & { fingerprint: string }): void;
  decide(status: 'unknown' | 'declined', id: string, digest: string): boolean;
  finish(id: string): void;
  expire(now: number): void;
}

export const simulation = 'effect.simulate';
