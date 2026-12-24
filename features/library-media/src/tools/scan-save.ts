import { z } from 'zod';
import { CommandRefusal, defineCommand, jsonOutput, revisionBinding, type Caller } from '@difm/commands';
import { chatFileReference, readExtractValue, reviewSubmission, type ExtractReview, type ReviewSubmission } from '@difm/contracts';
import type { ScanCommands } from '../core/scan/commands.js';

const maxCardText = 1_500;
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
    const fix = corrections.find((item) => item.row === row + 1 && item.column === name);
    if (fix) return fix.value === null ? { action: 'reject' } : { action: 'edit', value: fix.value };
    const readable = !cell.truncated && readExtractValue({ raw: cell.raw, type }) !== null;
    return { action: readable ? 'accept' : 'reject' };
  }));
}

/** One saved row. A value the assistant changed or blanked is marked with what the scan says. */
function rowLine(review: ExtractReview, decisions: Decision[][], row: number, corrections: Corrections) {
  let corrected = false;
  const values = review.rows[row]!.map((cell, index) => {
    const decision = decisions[row]![index]!;
    const value = decision.action === 'edit' ? decision.value : decision.action === 'accept' ? cell.raw : '(blank)';
    const { name } = review.columns[index]!;
    const fixed = value !== cell.raw && corrections.some((item) => item.row === row + 1 && item.column === name);
    corrected ||= fixed;
    return fixed ? `${name}: ${value} (scan says ${cell.raw || '(blank)'})` : `${name}: ${value}`;
  }).join(', ');
  return { corrected, text: review.rows.length > 1 ? `Row ${row + 1}: ${values}` : values };
}

/** The values as they will be saved, for the approval card. Corrected rows come first and are never cut. */
function preview(review: ExtractReview, decisions: Decision[][], corrections: Corrections) {
  const lines = review.rows.map((_, row) => rowLine(review, decisions, row, corrections))
    .sort((left, right) => Number(right.corrected) - Number(left.corrected));
  const text = lines.map((line) => line.text).join('\n');
  if (text.length <= maxCardText) return text;
  const kept = lines.filter((line) => line.corrected).map((line) => line.text).join('\n').length;
  return `${text.slice(0, Math.max(maxCardText, kept))}\n... ${lines.length} rows in total. All rows can be checked in Library → Scan & extract.`;
}

export function scanSaveCommand<C extends Caller>({ scan, resolveFile }: {
  scan: ScanCommands; resolveFile: (input: { id: string } | { reference: string }, caller: C) => string;
}) {
  const command = defineCommand<C>();
  const prepare = (input: AgentSave, caller: C) => {
    const file = resolveFile(input, caller);
    const { review } = scan.state({ id: file });
    if (!review || review.id !== input.reviewId) throw new CommandRefusal('INPUT', 'Prepare the extraction again and use its reviewId.');
    return { file, review, decisions: decide(review, input.corrections ?? []) };
  };
  const revision = (input: z.output<typeof saveInput>) =>
    scan.state({ id: 'id' in input ? input.id : input.reference.slice('LIB:'.length) }).review?.id ?? 'none';
  return command({ output: jsonOutput, id: 'file.saveExtraction', approvalCopy: { title: 'Save these values as a spreadsheet?', summary: 'Creates a new spreadsheet in Library.', actionVerb: 'Save' }, input: saveInput, risk: 'external',
    description: 'Save the values of an OCR extraction as a new Library spreadsheet, after the owner approves the values shown.\nUse when: the user asks to save a scan, receipt or form extracted with file.extract_fields or file.extract_table.\nDon\'t use when: nothing has been extracted yet.\nArguments: reference (LIB:<uuid>), reviewId from the extraction, name, and optional corrections [{row (from 1), column, value or null to leave blank}].\nReturns: the saved spreadsheet.\nSide effects: creates a new Library spreadsheet.\nKeywords: save extraction, scan to spreadsheet, receipt values, scanned form. Examples: "save the values you extracted from my scan as a spreadsheet"; "keep those scanned receipt fields as a new sheet".',
    riskFor: (_, caller) => caller.actor === 'agent' ? 'external' : 'local-reversible',
    approvalBinding: revisionBinding('1', 'file.saveExtraction', saveInput, revision),
    approval: (input, caller) => {
      if (!('reference' in input)) return { title: 'Save this spreadsheet?', confirmLabel: 'Save', detail: input.submission.name };
      const { review, decisions } = prepare(input, caller);
      return { title: `Save "${input.name}" to the Library?`, confirmLabel: 'Save spreadsheet', detail: preview(review, decisions, input.corrections ?? []) };
    },
    apply: (input, caller) => {
      if (!('reference' in input)) {
        if (caller.actor !== 'user') throw new CommandRefusal('INPUT', 'Supply a Library reference shared with this chat.');
        return scan.save(input);
      }
      const { file, decisions } = prepare(input, caller);
      return scan.save({ id: file, submission: { reviewId: input.reviewId, name: input.name, decisions } });
    } });
}
