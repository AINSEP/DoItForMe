import { z } from 'zod';
import { viewKey } from '../../contracts/view-catalog.ts';
import type { ViewDraft, ViewJson } from '../../contracts/views.ts';

const reference = z.strictObject({ $param: viewKey });
const entered = z.strictObject({ $value: viewKey });

export function viewArguments(args: ViewDraft['params'] = {}, params: ViewDraft['params'], values: ViewDraft['params'] = {}) {
  return Object.fromEntries(Object.entries(args).map(([key, input]) => [key, resolveArgument(input, params, values)]));
}

function resolveArgument(input: ViewJson, params: ViewDraft['params'], values: ViewDraft['params']): ViewJson {
  const param = reference.safeParse(input);
  if (param.success) return getValue(params, param.data.$param);
  const value = entered.safeParse(input);
  return value.success ? getValue(values, value.data.$value) : input;
}

function getValue(record: ViewDraft['params'], name: string): ViewJson {
  if (!Object.hasOwn(record, name)) throw new Error(`No value is available for ${name}.`);
  return record[name]!;
}

export function selectViewData(data: unknown, path: (string | number)[] = []): unknown {
  let value = data;
  for (const key of path) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) throw new Error('The binding path is missing in the source response.');
    value = (value as Record<string | number, unknown>)[key];
  }
  return value;
}
