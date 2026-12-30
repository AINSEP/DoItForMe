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
    id: 'phone.saveAttachment', description: 'Create and save a PDF, CSV, or PNG bar-chart attachment for the active phone task run.\nUse when: delivering a structured file result (text PDF, tabular CSV, or PNG bar chart) to attach to a paired phone run.\nDon\'t use when: editing existing desktop spreadsheets — use sheet.setRange instead; or working outside an active phone run (this tool only works during a phone run).\nArguments: Discriminated by format: {format: "pdf", name, text (1-20,000 chars)}, {format: "csv", name, rows (1-200 rows of 1-30 cells up to 1,000 chars)}, or {format: "png", name, title (<=70 chars), bars (1-12 {label, value})}; name must be 1-100 letters/digits/space/._-.\nReturns: Saved attachment metadata including {name}.\nSide effects: Generates and saves the attachment on the active phone task run; does not modify Library files.\nFails when: Called outside an active phone run (ToolInputError), input/format fails validation (INPUT), or undo is running (BUSY).\nKeywords: phone attachment, save PDF result, create chart attachment. Examples: "Attach a CSV summary to this phone task"; "Generate a PNG bar chart attachment for my phone reply."',
    input: phoneArtifactInput, inputSchema: z.toJSONSchema(phoneArtifactInput), risk: 'local-reversible', output: jsonOutput,
    apply: (input, caller) => {
      const { runId, signal } = chatRun(caller);
      const phone = runFor(runId);
      if (!phone) throw new ToolInputError({ message: 'This tool requires a phone run.' });
      return save({ id: phone.id, raw: input, signal: AbortSignal.any([signal, phone.signal]) });
    },
  });
}
