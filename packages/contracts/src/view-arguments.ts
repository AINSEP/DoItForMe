import { z } from 'zod';
import { viewKey } from './view-catalog.ts';
import type { ViewDraft, ViewJson } from './view-draft.ts';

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
