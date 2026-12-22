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

/** Keeps every readable value; blank, cut-off or unreadable cells stay empty unless corrected. */
function decide(review: ExtractReview, corrections: NonNullable<AgentSave['corrections']>) {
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

/** The values exactly as they will be saved, for the approval card. */
function preview(review: ExtractReview, decisions: Decision[][]) {
  const lines = review.rows.map((cells, row) => cells.map((cell, index) => {
    const decision = decisions[row]![index]!;
    const value = decision.action === 'edit' ? decision.value : decision.action === 'accept' ? cell.raw : '(blank)';
    return `${review.columns[index]!.name}: ${value}`;
  }).join(', '));
  const text = lines.join('\n');
  return text.length <= maxCardText ? text : `${text.slice(0, maxCardText)}\n... ${lines.length} rows in total.`;
}

export function scanSaveCommand<C extends Caller>({ id, scan, resolveFile }: {
  id: string; scan: ScanCommands; resolveFile: (input: { id: string } | { reference: string }, caller: C) => string;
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
  return command({ output: jsonOutput, id, input: saveInput, risk: 'external',
    description: 'Save the values of an OCR extraction as a new Library spreadsheet, after the owner approves the values shown.\nUse when: the user asks to save a scan, receipt or form extracted with file.extract_fields or file.extract_table.\nDon\'t use when: nothing has been extracted yet.\nArguments: reference (LIB:<uuid>), reviewId from the extraction, name, and optional corrections [{row (from 1), column, value or null to leave blank}].\nReturns: the saved spreadsheet.\nSide effects: creates a new Library spreadsheet.',
    riskFor: (_, caller) => caller.actor === 'agent' ? 'external' : 'local-reversible',
    approvalBinding: revisionBinding('1', id, saveInput, revision),
    approval: (input, caller) => {
      if (!('reference' in input)) return { title: 'Save this spreadsheet?', confirmLabel: 'Save', detail: input.submission.name };
      const { review, decisions } = prepare(input, caller);
      return { title: `Save "${input.name}" to the Library?`, confirmLabel: 'Save spreadsheet', detail: preview(review, decisions) };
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
