import { Ajv } from 'ajv';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { z } from 'zod';

const options = {
  allErrors: true, strict: false, addUsedSchema: false,
  // Zod includes the actual prefix constraint as a standard JSON Schema pattern.
  formats: { starts_with: true },
} as const;
const formats = addFormats.default;
const draft7 = formats(new Ajv(options), { keywords: true });
const draft2020 = formats(new Ajv2020(options), { keywords: true });

export function legacyInput(schema: Record<string, unknown>) {
  const compiler = schema.$schema === 'https://json-schema.org/draft/2020-12/schema' ? draft2020 : draft7;
  const validate = compiler.compile(schema);
  return z.json().superRefine((input, ctx) => {
    if (validate(input)) return;
    for (const issue of validate.errors ?? []) {
      const path = issue.instancePath.split('/').slice(1).map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'));
      if (issue.keyword === 'additionalProperties') {
        ctx.addIssue({ code: 'unrecognized_keys', keys: [issue.params.additionalProperty], path });
        continue;
      }
      ctx.addIssue({ code: 'custom', path, message: issue.message ?? 'Invalid value' });
    }
  });
}
