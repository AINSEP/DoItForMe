import { z } from 'zod';
import { a1Range, editorAddress, sheetName } from './editor-address.ts';

export const assistantCorner = z.enum(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
export const assistantAction = z.discriminatedUnion('type', [
  // byAgent: the assistant asked, not the person, so this close must not stop the answer it is part of.
  z.strictObject({ type: z.enum(['open', 'close', 'toggle']), byAgent: z.boolean().optional() }),
  z.strictObject({ type: z.literal('move'), corner: assistantCorner }),
]);
export type AssistantAction = z.infer<typeof assistantAction>;

const id = z.uuid();
const component = editorAddress.shape.node.unwrap();
const label = z.string().trim().min(1).max(160);
const editor = editorAddress.extend({ title: label });
const object = z.discriminatedUnion('kind', [
  editor.extend({ kind: z.literal('doc'), text: z.string().max(4000).optional() }),
  editor.extend({ kind: z.literal('sheet'), sheet: sheetName.optional(), range: a1Range.optional() }),
  z.strictObject({ kind: z.literal('media'), id, title: label }),
  z.strictObject({ kind: z.literal('file'), id, title: label }),
  z.strictObject({ kind: z.literal('pdf'), id, title: label, page: z.number().int().positive(), fieldId: id.optional() }),
  z.strictObject({ kind: z.literal('component'), id, node: component, title: label }),
  z.strictObject({ kind: z.literal('deck'), id, title: label }),
]);

export const assistantContext = z.strictObject({
  page: z.string().max(180).regex(/^[a-zA-Z0-9/_-]*$/u),
  object: object.optional(),
});
export type AssistantContext = z.infer<typeof assistantContext>;
export type AssistantObject = z.infer<typeof object>;
