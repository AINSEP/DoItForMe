type Schema = Record<string, unknown>;
type SchemaNode = Schema | boolean;

const uuid = '00000000-0000-4000-8000-000000000001';
const words = ['Example', 'example', 'example-id', 'openai', 'web-search', 'A1', 'A1:B2', 'run-1', '#/tasks', 'https://example.com'];
const stringExamples = [...words, uuid, `LIB:${uuid}`, `NOTE:${uuid}`, '2026-01-01', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00+00:00'];

function stringSamples(pattern: unknown, min: number, format: string | undefined) {
  const chars = ['a', '0', 'A', '1'];
  const samples = [...(format ? [format] : []), ...stringExamples, ...chars.map((char) => char.repeat(Math.min(min, 4096)))];
  // Fixed-length identifier patterns frequently encode their length in the pattern itself.
  const length = typeof pattern === 'string' ? Number(/\{(\d+)\}/u.exec(pattern)?.[1]) : NaN;
  if (length > 0 && length <= 4096) samples.push(...chars.map((char) => char.repeat(length)));
  return samples;
}

function stringBounds(schema: Schema) {
  return {
    min: Number(schema.minLength ?? (schema.pattern ? 1 : 0)),
    max: Number(schema.maxLength ?? 1000),
  };
}

function stringExample(schema: Schema, variant: number) {
  const { min, max } = stringBounds(schema);
  const format = { uuid, uri: 'https://example.com', 'uri-reference': '/', email: 'user@example.com', date: '2026-01-01',
    'date-time': '2026-01-01T00:00:00Z', time: '00:00:00Z' }[String(schema.format)];
  const pattern = typeof schema.pattern === 'string' ? new RegExp(schema.pattern, 'u') : undefined;
  if (format && !pattern) return format;
  const samples = stringSamples(schema.pattern, min, format);
  const matching = samples.filter((value) => value.length >= min && value.length <= max && (!pattern || pattern.test(value)));
  if (!pattern && min === 0 && variant === 0) return 'Example'.slice(0, max);
  return matching[variant % matching.length] ?? 'a'.repeat(Math.min(min, 4096));
}

function objectExample(schema: Schema, root: Schema, variant: number, depth: number) {
  const properties = schema.properties as Record<string, Schema> | undefined;
  const required = (schema.required as string[] | undefined) ?? [];
  const optional = Object.keys(properties ?? {}).filter((key) => !required.includes(key));
  const keys = variant && optional.length ? [...required, optional[(variant - 1) % optional.length]!] : required;
  return Object.fromEntries(keys.map((key) => [key, candidate(properties?.[key] ?? {}, root, variant, depth + 1)]));
}

function resolve(schema: Schema, root: Schema) {
  if (typeof schema.$ref !== 'string' || !schema.$ref.startsWith('#')) return schema;
  return schema.$ref.slice(2).split('/').reduce<unknown>((value, part) => (value as Schema | undefined)?.[part.replaceAll('~1', '/').replaceAll('~0', '~')], root) as Schema | undefined ?? root;
}

function numberExample(schema: Schema, step: number, variant: number) {
  const max = Number(schema.maximum ?? (typeof schema.exclusiveMaximum === 'number' ? schema.exclusiveMaximum - step : Infinity));
  const min = Number(schema.minimum ?? (typeof schema.exclusiveMinimum === 'number' ? schema.exclusiveMinimum + step : Math.min(max, 0)));
  return Math.min(max, min + step * variant);
}

function arrayExample(schema: Schema, root: Schema, variant: number, depth: number) {
  const positional = schema.prefixItems ?? (Array.isArray(schema.items) ? schema.items : []);
  const tuple = positional as SchemaNode[];
  const item = (Array.isArray(schema.items) ? schema.additionalItems : schema.items) as SchemaNode | undefined;
  const count = Math.min(Number(schema.minItems ?? 0), 64);
  return Array.from({ length: count }, (_, index) => candidate(tuple[index] ?? item ?? {}, root, variant, depth + 1));
}

function typedExample(schema: Schema, root: Schema, variant: number, depth: number) {
  switch (schema.type) {
    case 'object': return objectExample(schema, root, variant, depth);
    case 'array': return arrayExample(schema, root, variant, depth);
    case 'integer': return numberExample(schema, 1, variant);
    case 'number': return numberExample(schema, 0.01, variant);
    case 'boolean': return false;
    case 'null': return null;
    case 'string': return stringExample(schema, variant);
    default: return {};
  }
}

function candidate(raw: SchemaNode, root: Schema, variant: number, depth = 0): unknown {
  if (depth > 12 || typeof raw === 'boolean') return null;
  const schema = resolve(raw, root);
  if (!schema || typeof schema !== 'object') return null;
  return resolvedExample(schema, root, variant, depth);
}

function resolvedExample(schema: Schema, root: Schema, variant: number, depth: number): unknown {
  if ('const' in schema) return schema.const;
  if (Array.isArray(schema.enum)) return schema.enum[variant % schema.enum.length];
  if (Array.isArray(schema.examples) && variant < schema.examples.length) return schema.examples[variant];
  if (Array.isArray(schema.allOf)) return Object.assign({}, ...schema.allOf.map((branch: Schema) => candidate(branch, root, variant, depth + 1)));
  const union = schema.anyOf ?? schema.oneOf;
  if (Array.isArray(union)) return candidate(union[variant % union.length], root, variant, depth + 1);
  return typedExample(schema, root, variant, depth);
}

export function minimalExample(schema: Schema, accepts: (value: unknown) => boolean): unknown {
  if (accepts({})) return {};
  for (let variant = 0; variant < 32; variant++) {
    const value = candidate(schema, schema, variant);
    if (accepts(value)) return value;
  }
}
