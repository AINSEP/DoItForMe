import assert from 'node:assert/strict';
import { it } from 'node:test';
import { defineCommand } from '@difm/commands';
import { z } from 'zod';

function example(schema: Record<string, unknown>, input: z.ZodType) {
  return defineCommand()({
    id: 'fixture.example', description: 'Generate an example from a schema.', risk: 'read',
    input, inputSchema: schema, output: z.null(), apply: () => null,
  }).info.example;
}

it('uses a known format as the example for an unconstrained email field', () => {
  assert.equal(example({ type: 'string', format: 'email' }, z.email()), 'user@example.com');
});

it('checks the pattern and length before accepting an example from a format', () => {
  const schema = { type: 'string', format: 'date', pattern: '^[0-9]{4}$', minLength: 2, maxLength: 4 };
  assert.equal(example(schema, z.string().regex(/^[0-9]{4}$/u)), '0000');
});

it('shortens the initial example to fit an unpatterned maximum', () => {
  assert.equal(example({ type: 'string', maxLength: 3 }, z.string().max(3)), 'Exa');
});

it('chooses another matching string when the initial match is refused', () => {
  const schema = { type: 'string', pattern: 'example', minLength: 7, maxLength: 10 };
  assert.equal(example(schema, z.literal('example-id')), 'example-id');
});

it('falls back to a minimum-length string when none of the samples match', () => {
  const schema = { type: 'string', pattern: '^z+$', minLength: 3 };
  assert.equal(example(schema, z.literal('aaa')), 'aaa');
});

it('propagates an invalid regular expression instead of returning a misleading example', () => {
  assert.throws(() => example({ type: 'string', pattern: '[' }, z.string()), SyntaxError);
});

it('gives constants precedence over enums, examples and declared types', () => {
  const schema = { type: 'integer', const: 'fixed', enum: ['other'], examples: [5] };
  assert.equal(example(schema, z.union([z.string(), z.number()])), 'fixed');
});

it('tries successive enum values before authored schema examples', () => {
  const schema = { enum: ['first', 'second'], examples: ['authored'] };
  assert.equal(example(schema, z.literal('second')), 'second');
});

it('uses the declared type after exhausting explicit schema examples', () => {
  const schema = { examples: ['other'], type: 'integer', minimum: 4 };
  assert.equal(example(schema, z.literal(5)), 5);
});

it('merges intersection properties and resolves an escaped local reference', () => {
  const schema = {
    $defs: { 'size/unit': { const: 'cm' } },
    allOf: [
      { type: 'object', required: ['amount'], properties: { amount: { const: 5 } } },
      { type: 'object', required: ['unit'], properties: { unit: { $ref: '#/$defs/size~1unit' } } },
    ],
  };
  const input = z.object({ amount: z.literal(5), unit: z.literal('cm') });
  assert.deepEqual(example(schema, input), { amount: 5, unit: 'cm' });
});

it('tries another union option after a boolean schema produces null', () => {
  const input = z.literal(false);
  const branches = [true, { type: 'boolean' }];
  assert.equal(example({ anyOf: branches, oneOf: [{ const: 'other' }] }, input), false);
  assert.equal(example({ oneOf: branches }, input), false);
});

it('treats a reference to a non-schema value as null', () => {
  const schema = { $ref: '#/$defs/invalid', $defs: { invalid: 4 } };
  assert.equal(example(schema, z.null()), null);
});

it('bounds recursive object examples and terminates the deepest property with null', () => {
  let expected: unknown = null;
  for (let depth = 0; depth < 13; depth++) expected = { tail: expected };
  const schema = { type: 'object', properties: { tail: { $ref: '#/missing' } }, required: ['tail'] };
  assert.deepEqual(example(schema, z.object({ tail: z.object({}) })), expected);
});
