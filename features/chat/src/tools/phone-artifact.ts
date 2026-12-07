import { z } from 'zod';
import { ToolInputError } from '@jini-ai/core';
import type { Command } from '@difm/commands';
import type { ChatRunCaller } from '@difm/contracts';
import { chatRun, command, jsonOutput } from './scoped.js';

const fileName = z.string().trim().regex(/^[\p{L}\p{N} ._-]{1,100}$/u);
export const phoneArtifactInput = z.discriminatedUnion('format', [
  z.strictObject({ format: z.literal('pdf'), name: fileName, text: z.string().trim().min(1).max(20_000) }),
  z.strictObject({ format: z.literal('csv'), name: fileName, rows: z.array(z.array(z.string().max(1000)).min(1).max(30)).min(1).max(200) }),
  z.strictObject({ format: z.literal('png'), name: fileName, title: z.string().max(70),
    bars: z.array(z.strictObject({ label: z.string().min(1).max(32), value: z.number().min(0).max(1e12) })).min(1).max(12) }),
]);

export function phoneArtifactCommand({ save, runFor }: {
  save: (input: { id: string; raw: unknown; signal: AbortSignal }) => Promise<{ name: string }>;
  runFor: (id: string) => { id: string; signal: AbortSignal } | undefined;
}): Command<ChatRunCaller> {
  return command({
    id: 'phone.saveAttachment', description: 'Create a result attachment for this phone task. Formats: PDF text, CSV rows, or PNG bar chart.',
    input: phoneArtifactInput, inputSchema: z.toJSONSchema(phoneArtifactInput), risk: 'local-reversible', output: jsonOutput,
    apply: (input, caller) => {
      const { runId, signal } = chatRun(caller);
      const phone = runFor(runId);
      if (!phone) throw new ToolInputError({ message: 'This tool requires a phone run.' });
      return save({ id: phone.id, raw: input, signal: AbortSignal.any([signal, phone.signal]) });
    },
  });
}
