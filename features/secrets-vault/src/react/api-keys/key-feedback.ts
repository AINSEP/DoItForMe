import { operationError } from '@difm/contracts';
import { keyText } from '../../core/api-keys-i18n.ts';
import { describeFailure } from '../failure.ts';

/** Every typed word must appear in the label, in any order and case. */
export function targetMatches({ label, query }: { label: string; query: string }) {
  const text = label.toLocaleLowerCase();
  return query.toLocaleLowerCase().split(/\s+/u).filter(Boolean).every((word) => text.includes(word));
}

/** The host already turns failures into person-facing sentences; only raw exceptions and internal prefixes are replaced. */
export function connectProblem(error: unknown): string | undefined {
  if (!describeFailure(error, keyText.connectError)) return undefined;
  if (!(error instanceof Error) || !error.message.trim()) return keyText.connectError;
  return operationError({ error, fallback: keyText.connectError });
}
