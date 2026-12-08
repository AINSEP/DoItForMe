import { z } from 'zod';

const record = z.record(z.string(), z.unknown());
export const fields = (value: unknown) => record.safeParse(value).data ?? {};
export const maxText = 24_000;

function replacementText(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (!Array.isArray(value)) return [];
  return value.slice(0, 30).flatMap((edit) => {
    const { new_string, newText } = fields(edit);
    const replacement = new_string ?? newText;
    return typeof replacement === 'string' ? [replacement] : [];
  });
}

export function textFields(input: unknown, names: string[]) {
  const object = fields(input);
  return names.flatMap((name) => Object.hasOwn(object, name) ? replacementText(object[name]) : []).join('\n').slice(0, maxText);
}
