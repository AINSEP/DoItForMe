import type { Library, LibraryItem } from '../../core/index.js';
import { type ExtractCell, type ExtractReview, type ReviewSubmission, type ScanColumn } from '@difm/contracts';
import type { SaveReviewSheet } from '../../core/scan/ports.js';
import { readExtractValue } from '@difm/contracts';

function approvedValue({ decision, column, cell, index }: {
  decision: ReviewSubmission['decisions'][number][number]; column: ScanColumn; cell: ExtractCell; index: number;
}) {
  if (decision.action === 'reject') return null;
  if (decision.action === 'accept' && cell.truncated) throw new Error(`Edit or reject the long value for ${column.name}.`);
  const raw = decision.action === 'edit' ? decision.value : cell.raw;
  const value = readExtractValue({ raw, type: column.type });
  if (value === null) throw new Error(`Row ${index + 1} · ${column.name} needs a valid ${column.type} value. Edit or reject the field.`);
  return value;
}

function rowsForSheet({ review, decisions }: { review: ExtractReview; decisions: ReviewSubmission['decisions'] }) {
  if (decisions.length !== review.rows.length || decisions.some((row) => row.length !== review.columns.length)) {
    throw new Error('Review every field before saving the Sheet.');
  }
  const rows = review.rows.map((row, index) => row.map((cell, column) => approvedValue({
    decision: decisions[index]![column]!, column: review.columns[column]!, cell, index,
  }))).filter((row) => row.some((value) => value !== null));
  if (!rows.length) throw new Error('Accept or edit at least one field before saving a Sheet.');
  return rows;
}

export async function saveReviewSheet({ review, submission, item, library, saveSheet, validate }: {
  review: ExtractReview; submission: ReviewSubmission; item: LibraryItem; library: Library; saveSheet: SaveReviewSheet; validate: () => void;
}) {
  const { reviewId, name, decisions } = submission;
  if (reviewId !== review.id) throw new Error('This review was replaced. Reopen the latest review.');
  if (library.get({ id: reviewId })) throw new Error('This review already has a saved Sheet.');
  const columns = review.columns.map(({ name }) => name);
  return saveSheet({ id: reviewId, name: /\.xlsx$/iu.test(name) ? name : `${name}.xlsx`,
    columns, rows: rowsForSheet({ review, decisions }),
    tags: item.tags, source: 'extraction', validate });
}
