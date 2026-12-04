import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { useCallback, useState } from 'react';
import { WorkspaceDialog } from '../../../components/WorkspaceDialog.tsx';
import type { LibraryItem } from '@difm/library';
import type { LibraryBridge } from '../../../../contracts/library.ts';
import type { ExtractReview, ExtractState, ReviewSubmission, ScanEngine, ScanRange } from '../../../../contracts/ocr.ts';
import { useLibraryAction, useLibraryQuery } from '../library-state.ts';
import { ExtractForm, OcrForm, type Prepare } from './ScanSetup.tsx';
import { ScanPreview } from './ScanPreview.tsx';
import { ScanReview } from './ScanReview.tsx';
import './scan.css';

type View = { mode: 'setup' | 'text' } | { mode: 'review'; review: ExtractReview };
type Action = ReturnType<typeof useLibraryAction>;
type ItemPorts = { item: LibraryItem; library: LibraryBridge };
const supportedPdf = 'application/pdf';

function RecognizedPages({ item, library, pages }: ItemPorts & { pages: number[] }) {
  const [selected, select] = useState(pages[0]!);
  const page = pages.includes(selected) ? selected : pages[0]!;
  return <ScanPreview id={item.id} library={library} pages={pages} page={page} select={select} />;
}

function setupActions({ item, library, action, show }: ItemPorts & { action: Action; show: (view: View) => void }) {
  const id = item.id;
  const run = ({ engine, range }: { engine: ScanEngine; range?: ScanRange }) => action.run({ work: async () => {
    const result = await library.request({ type: 'ocr', id, engine, range });
    const count = result.pages.filter(({ hasText }) => hasText).length;
    return `OCR saved for ${result.pages.length} of ${result.pageCount} pages. Found text on ${count}.`;
  } });
  const prepare: Prepare = ({ mode, schema, range }) => action.run({ work: async () => {
    const review = mode === 'fields'
      ? await library.request({ type: 'extract-fields', id, schema, range })
      : await library.request({ type: 'extract-table', id, schema, range });
    show({ mode: 'review', review });
  } });
  return { run, prepare };
}

function ScanSetup({ item, library, action, show, state }: ItemPorts & { action: Action; show: (view: View) => void; state: ExtractState }) {
  const t = useT();
  const [tab, setTab] = useState<'ocr' | 'extract'>('ocr');
  const { run, prepare } = setupActions({ item, library, action, show });
  const isPdf = item.mime === supportedPdf;
  const { pageCount, pages, review, sheetId, visionEngine } = state;
  const hasText = pages.length > 0;
  const active = hasText ? tab : 'ocr';
  return <div className="difm-scan-setup">
    {hasText && <TabBar tabs={[{ id: 'ocr', label: t('Recognize text') }, { id: 'extract', label: t('Extract data') }]} activeId={active}
      ariaLabel={t('Scan & extract')} onChange={(id) => setTab(id as typeof tab)} />}
    {active === 'ocr' && <OcrForm isPdf={isPdf} pageCount={pageCount} visionEngine={visionEngine} run={run} busy={action.busy}>
      {hasText && <button type="button" className="difm-button" disabled={action.busy}
        onClick={() => show({ mode: 'text' })}>{t('View recognized pages (')}{pages.length})</button>}
    </OcrForm>}
    {active === 'extract' && <ExtractForm isPdf={isPdf} pageCount={pageCount} run={prepare} busy={action.busy}>
      {review && !sheetId && <button type="button" className="difm-button" onClick={() => show({ mode: 'review', review })}>{t('Open latest review')}</button>}
      {sheetId && <a href={`#/library/${sheetId}`}>{t('Open saved Sheet')}</a>}
    </ExtractForm>}
  </div>;
}

function ScanContent({ state, item, library, action, view, show }: ItemPorts & {
  state: ExtractState; action: Action; view: View; show: (view: View) => void;
}) {
  const [savedId, setSavedId] = useState<string>();
  if (view.mode === 'setup') return <ScanSetup state={state} item={item} library={library} action={action} show={show} />;
  if (view.mode === 'text') return <RecognizedPages item={item} library={library} pages={state.pages.map(({ page }) => page)} />;
  if (!('review' in view)) return null;
  const save = (submission: ReviewSubmission) => action.run({ work: async () => {
    const saved = await library.request({ type: 'extract-save', id: item.id, submission });
    setSavedId(saved.id);
    return `Saved ${saved.name}.`;
  } });
  const defaultName = `${item.name.replace(/\.[^.]+$/u, '').slice(0, 189)} (extracted)`;
  const sheetId = state.sheetId === view.review.id || savedId === view.review.id ? view.review.id : null;
  return <ScanReview key={view.review.id} id={item.id} library={library} review={view.review} defaultName={defaultName}
    save={save} busy={action.busy} sheetId={sheetId} />;
}

function ScanStatus({ action, view }: { action: Action; view: View }) {
  const t = useT();
  return <>
    {action.busy && <p role="status">{view.mode === 'review' ? t('Saving Sheet…') : t('Processing scan…')}</p>}
    {action.status && <p role="status">{action.status}</p>}
    {action.error && <p role="alert">{action.error}</p>}
  </>;
}

export function ScanDialog({ item, library, onClose }: ItemPorts & { onClose: () => void }) {
  const t = useT();
  const action = useLibraryAction();
  const [view, show] = useState<View>({ mode: 'setup' });
  const read = useCallback(() => library.request({ type: 'ocr-state', id: item.id }), [library, item.id]);
  const result = useLibraryQuery({ bridge: library, read });
  return <WorkspaceDialog title={t('Scan & extract')} size={view.mode === 'setup' ? 'medium' : 'large'} pending={action.busy} onClose={onClose}>
    <div className="difm-dialog-layout difm-scan-layout">
      <div className="difm-dialog-body difm-scan-body">
        <p className="difm-scan-file">{item.name}</p>
        {view.mode !== 'setup' && <button type="button" className="difm-button" disabled={action.busy} onClick={() => show({ mode: 'setup' })}>{t('Back to scan setup')}</button>}
        {result?.error && <p role="alert">{result.error}</p>}
        {!result && <p role="status">{t('Loading scan settings…')}</p>}
        {result?.data && <ScanContent item={item} library={library} state={result.data} action={action} view={view} show={show} />}
        <ScanStatus action={action} view={view} />
      </div>
    </div>
  </WorkspaceDialog>;
}
