import type { McpSessionPort, RemoteToolDescriptor } from '@jini-ai/mcp/federation';

/**
 * Stopgap until Jini 0.7.12: Jini 0.7.11 makes a tool uncallable when it cannot generate an input
 * example, and it never invents URLs or IDs. AINSEP publishes no examples, so every tool that needs
 * a URL or tab ID (browser_open, browser_snapshot, …) is shut off. Here DIFM adds a schema `examples`
 * entry for exactly those tools. A tool that is already callable is left untouched, so this can only
 * turn an unavailable tool into a callable one. Remove after upgrading to 0.7.12 (7235d0092).
 */
type Schema = { type?: unknown; format?: unknown; enum?: unknown; minimum?: unknown; exclusiveMinimum?: unknown;
  minLength?: unknown; properties?: Record<string, Schema>; required?: unknown; examples?: unknown };

const blocked = /url|uri|href|link|id$|ids$/iu;
const record = (value: unknown): value is Schema => Boolean(value) && typeof value === 'object' && !Array.isArray(value);

function integerExample(schema: Schema) {
  const min = typeof schema.minimum === 'number' ? schema.minimum : typeof schema.exclusiveMinimum === 'number' ? schema.exclusiveMinimum + 1 : 1;
  return Math.max(1, Math.ceil(min));
}

function stringExample(key: string, schema: Schema) {
  if (schema.format === 'uri' || schema.format === 'url' || /url|uri|href|link/iu.test(key)) return 'https://example.com/';
  const min = typeof schema.minLength === 'number' ? schema.minLength : 1;
  return 'example'.padEnd(Math.max(min, 7), 'x');
}

function valueFor(key: string, schema: Schema): unknown {
  if (Array.isArray(schema.enum) && schema.enum.length) return schema.enum[0];
  if (schema.type === 'integer' || schema.type === 'number') return integerExample(schema);
  if (schema.type === 'string') return stringExample(key, schema);
  if (schema.type === 'boolean') return false;
  if (schema.type === 'object') return objectExample(schema);
  return undefined;
}

function objectExample(schema: Schema): Record<string, unknown> | undefined {
  const required = Array.isArray(schema.required) ? schema.required.filter((key): key is string => typeof key === 'string') : [];
  const entries = required.map((key) => [key, record(schema.properties?.[key]) ? valueFor(key, schema.properties[key]) : undefined] as const);
  return entries.every(([, value]) => value !== undefined) ? Object.fromEntries(entries) : undefined;
}

export function withBlockedFieldExamples(tool: RemoteToolDescriptor): RemoteToolDescriptor {
  const schema = tool.inputSchema;
  if (!record(schema) || schema.examples !== undefined || !Array.isArray(schema.required)) return tool;
  if (!schema.required.some((key) => typeof key === 'string' && blocked.test(key))) return tool;
  const example = objectExample(schema);
  return example ? { ...tool, inputSchema: { ...schema, examples: [example] } } : tool;
}

export function withToolExamples(session: McpSessionPort): McpSessionPort {
  return {
    listTools: async () => (await session.listTools()).map(withBlockedFieldExamples),
    callTool: (request, options) => session.callTool(request, options),
    close: (required) => session.close(required),
  };
}
