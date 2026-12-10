import { describe, expect, it } from 'vitest';
import { withBlockedFieldExamples } from './schema-examples.ts';

describe('withBlockedFieldExamples', () => {
  it('adds a valid example for required URL and tab ID fields', () => {
    const open = withBlockedFieldExamples({ name: 'browser_open', inputSchema: { type: 'object', required: ['url'],
      properties: { url: { type: 'string', minLength: 1 }, background: { type: 'boolean' } } } });
    expect((open.inputSchema as { examples: unknown[] }).examples).toEqual([{ url: 'https://example.com/' }]);
    const snapshot = withBlockedFieldExamples({ name: 'browser_snapshot', inputSchema: { type: 'object', required: ['tabId'],
      properties: { tabId: { type: 'integer', minimum: 1 } } } });
    expect((snapshot.inputSchema as { examples: unknown[] }).examples).toEqual([{ tabId: 1 }]);
  });

  it('leaves tools without blocked fields, or with their own examples, unchanged', () => {
    const list = { name: 'list_connected_browsers', inputSchema: { type: 'object', properties: {} } };
    expect(withBlockedFieldExamples(list)).toBe(list);
    const own = { name: 'x', inputSchema: { type: 'object', required: ['url'], examples: [{ url: 'https://a.b/' }], properties: { url: { type: 'string' } } } };
    expect(withBlockedFieldExamples(own)).toBe(own);
  });

  it('gives up rather than guessing an unsupported required field', () => {
    const tool = { name: 'y', inputSchema: { type: 'object', required: ['tabId', 'points'], properties: { tabId: { type: 'integer' }, points: { type: 'array', minItems: 2 } } } };
    expect(withBlockedFieldExamples(tool)).toBe(tool);
  });
});
