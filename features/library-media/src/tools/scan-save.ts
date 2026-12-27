import { z } from 'zod';
import { CommandRefusal, defineCommand, jsonOutput, type Caller } from '@difm/commands';
import { chatFileReference, readExtractValue, reviewSubmission, type ExtractReview, type ReviewSubmission } from '@difm/contracts';
import type { ScanCommands } from '../core/scan/commands.js';

const correction = z.strictObject({
  row: z.number().int().positive(), column: z.string().min(1), value: z.string().trim().min(1).max(500).nullable(),
});
const agentSave = z.strictObject({
  reference: z.string().regex(chatFileReference), reviewId: z.uuid(), name: reviewSubmission.shape.name,
  corrections: z.array(correction).max(200).optional(),
});
const userSave = z.strictObject({ id: z.uuid(), submission: reviewSubmission });
const saveInput = z.union([agentSave, userSave]);
type AgentSave = z.output<typeof agentSave>;
type Decision = ReviewSubmission['decisions'][number][number];
type Corrections = NonNullable<AgentSave['corrections']>;

/** Keeps every readable value; blank, cut-off or unreadable cells stay empty unless corrected. */
function decide(review: ExtractReview, corrections: Corrections) {
  const unknown = corrections.find(({ row, column }) => row > review.rows.length || !review.columns.some(({ name }) => name === column));
  if (unknown) throw new CommandRefusal('INPUT', `There is no row ${unknown.row} column "${unknown.column}" in this review.`);
  return review.rows.map((cells, row) => cells.map((cell, index): Decision => {
    const { name, type } = review.columns[index]!;
    // Explicit edits take precedence over the OCR value.
    const fix = corrections.find((item) => item.row === row + 1 && item.column === name);
    if (fix) return fix.value === null ? { action: 'reject' } : { action: 'edit', value: fix.value };
    const readable = !cell.truncated && readExtractValue({ raw: cell.raw, type }) !== null;
    return { action: readable ? 'accept' : 'reject' };
  }));
}

export function scanSaveCommand<C extends Caller>({ scan, resolveFile }: {
  scan: ScanCommands; resolveFile: (input: { id: string } | { reference: string }, caller: C) => string;
}) {
  const command = defineCommand<C>();
  const prepare = (input: AgentSave, caller: C) => {
    const file = resolveFile(input, caller);
    const { review } = scan.state({ id: file });
    if (!review || review.id !== input.reviewId) throw new CommandRefusal('INPUT', 'Prepare the extraction again and use its reviewId.');
    return { file, decisions: decide(review, input.corrections ?? []) };
  };
  return command({ output: jsonOutput, id: 'file.saveExtraction', input: saveInput, risk: 'local-reversible',
    description: 'Save the values of an OCR extraction as a new Library spreadsheet.\nUse when: the user asks to save a scan, receipt or form extracted with file.extract_fields or file.extract_table.\nDon\'t use when: nothing has been extracted yet.\nArguments: reference (LIB:<uuid>), reviewId from the extraction, name, and optional corrections [{row (from 1), column, value or null to leave blank}].\nReturns: the saved spreadsheet.\nSide effects: creates a new Library spreadsheet.\nKeywords: save extraction, scan to spreadsheet, receipt values, scanned form. Examples: "save the values you extracted from my scan as a spreadsheet"; "keep those scanned receipt fields as a new sheet".',
    apply: (input, caller) => {
      if (!('reference' in input)) {
        if (caller.actor !== 'user') throw new CommandRefusal('INPUT', 'Supply a Library reference shared with this chat.');
        return scan.save(input);
      }
      // Resolve the current review when saving so the submitted revision and values agree.
      const { file, decisions } = prepare(input, caller);
      return scan.save({ id: file, submission: { reviewId: input.reviewId, name: input.name, decisions } });
    } });
}
