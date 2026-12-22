import { useT } from '@jini-ai/ui';
import { useState } from 'react';
import type { LibraryBridge } from '../library-state.js';
import { maxExtractValue, type CellDecision, type ExtractCell, type ExtractReview, type ReviewSubmission, type ScanColumn } from '@difm/contracts';
import { readExtractValue } from '@difm/contracts';
import { ScanPreview } from './ScanPreview.js';

type Source = NonNullable<ExtractCell['source']>;
type Decision = CellDecision | undefined;
const valueHints = { text: 'Enter text', number: 'Enter a number', boolean: 'Enter true or false', date: 'YYYY-MM-DD' };

function isReviewValueValid(cell: ExtractCell, column: ScanColumn) {
  return !cell.truncated && readExtractValue({ raw: cell.raw, type: column.type }) !== null;
}

function ReviewCell({ cell, column, decision, onChange, focus, onFocus, useTHook = useT }: {
  cell: ExtractCell; column: ScanColumn; decision: Decision; onChange: (decision: CellDecision) => void;
  focus: boolean; onFocus: (source: Source) => void;
} & { useTHook?: typeof useT }) {
  const t = useTHook();
  const valid = isReviewValueValid(cell, column);
  const source = cell.source;
  return <div className="difm-scan-cell" role="group" aria-label={column.name}>
    <strong>{column.name} <small>{t(column.type)}</small></strong>
    <p className="difm-scan-value">{cell.raw || t('No value found')}{cell.truncated && t('… (edit or reject this long value)')}</p>
    <div className="difm-scan-buttons">
      {source && <button type="button" className="difm-button" aria-pressed={focus} onClick={() => onFocus(source)}>
        {t('Show source · page')} {source.page}
      </button>}
      <button type="button" className="difm-button" aria-pressed={decision?.action === 'accept'} disabled={!valid}
        onClick={() => onChange({ action: 'accept' })}>{t('Accept')}</button>
      <button type="button" className="difm-button" aria-pressed={decision?.action === 'edit'}
        onClick={() => onChange({ action: 'edit', value: cell.raw })}>{t('Edit')}</button>
      <button type="button" className="difm-button" aria-pressed={decision?.action === 'reject'}
        onClick={() => onChange({ action: 'reject' })}>{t('Reject')}</button>
    </div>
    {decision?.action === 'edit' && <label>{t('Edited value for')} {column.name}
      <input maxLength={maxExtractValue} value={decision.value} placeholder={t(valueHints[column.type])}
        aria-invalid={readExtractValue({ raw: decision.value, type: column.type }) === null}
        onChange={(event) => onChange({ action: 'edit', value: event.target.value })} />
    </label>}
  </div>;
}

function useReview({ review }: { review: ExtractReview }) {
  const [row, setRow] = useState(0);
  const [page, setPage] = useState(review.pages[0]!);
  const [region, setRegion] = useState<{ column: number; source: Source }>();
  const [decisions, setDecisions] = useState<Decision[][]>(() => review.rows.map((row) => row.map(() => undefined)));
  const selectPage = (page: number) => { setPage(page); setRegion(undefined); };
  const selectRow = (row: number) => {
    setRow(row);
    selectPage(review.rows[row]?.find(({ source }) => source)?.source?.page ?? page);
  };
  const setDecision = (column: number, decision: CellDecision) => setDecisions((list) => list.map(
    (cells, index) => index === row ? cells.map((value, col) => col === column ? decision : value) : cells,
  ));
  const focus = (column: number, source: Source) => { setPage(source.page); setRegion({ column, source }); };
  return { row, page, region, decisions, selectRow, selectPage, setDecision, focus };
}

function isReviewed({ decision, column }: { decision: Decision; column: ScanColumn }) {
  if (!decision) return false;
  return decision.action !== 'edit' || readExtractValue({ raw: decision.value, type: column.type }) !== null;
}

function RowChoice({ rows, row, select, useTHook = useT }: { rows: number; row: number; select: (row: number) => void } & { useTHook?: typeof useT }) {
  const t = useTHook();
  return rows > 1 && <label>{t('Row')} <select value={row} onChange={(event) => select(Number(event.target.value))}>
    {Array.from({ length: rows }, (_, index) => <option key={index} value={index}>{index + 1} {t('of')} {rows}</option>)}
  </select></label>;
}

function canSaveReview({ name, reviewed, count, decisions }: { name: string; reviewed: number; count: number; decisions: Decision[][] }) {
  return Boolean(name.trim()) && reviewed === count && decisions.flat().some((cell) => cell?.action !== 'reject');
}

export function ScanReview({ library, id, review, defaultName, save, busy, sheetId, useTHook = useT, useReviewHook = useReview }: {
  library: LibraryBridge; id: string; review: ExtractReview; defaultName: string;
  save: (input: ReviewSubmission) => Promise<void>; busy: boolean; sheetId: string | null;
} & { useTHook?: typeof useT; useReviewHook?: typeof useReview }) {
  const t = useTHook();
  const state = useReviewHook({ review });
  const [name, setName] = useState(defaultName);
  const reviewed = state.decisions.flatMap((row) => row.filter((decision, index) => isReviewed({ decision, column: review.columns[index]! }))).length;
  const count = review.rows.length * review.columns.length;
  const canSave = canSaveReview({ name, reviewed, count, decisions: state.decisions });
  const submit = () => {
    if (!canSave) return;
    // A reviewed cell always has a decision.
    void save({ reviewId: review.id, name, decisions: state.decisions.map((row) => row.map((decision) => decision!)) });
  };
  return <div className="difm-scan-split">
    <ScanPreview library={library} id={id} pages={review.pages} page={state.page} select={state.selectPage} region={state.region?.source} />
    <form className="difm-scan-form" onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <fieldset className="difm-scan-plain" disabled={busy || Boolean(sheetId)}>
        <h3 className="difm-scan-heading">{t('Review extracted data')}</h3>
        <RowChoice rows={review.rows.length} row={state.row} select={state.selectRow} />
        {review.rows[state.row]?.map((cell, index) => <ReviewCell key={review.columns[index]!.name} cell={cell} column={review.columns[index]!}
          decision={state.decisions[state.row]![index]} onChange={(decision) => state.setDecision(index, decision)}
          focus={state.region?.column === index} onFocus={(source) => state.focus(index, source)} />)}
        <label>{t('Sheet name')} <input required maxLength={210} value={name} onChange={(event) => setName(event.target.value)} /></label>
      </fieldset>
      {!sheetId && <footer className="difm-scan-actions">
        <span role="status" className="difm-scan-progress">{reviewed} {t('of')} {count} {t('fields reviewed')}</span>
        <button className="difm-button is-primary" disabled={!canSave || busy}>{t('Save as Sheet')}</button>
      </footer>}
      {sheetId && <a href={`#/library/${sheetId}`}>{t('Open saved Sheet')}</a>}
    </form>
  </div>;
}
