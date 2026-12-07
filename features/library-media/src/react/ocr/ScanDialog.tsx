import { useT } from '@jini-ai/ui';
import { TabBar } from '@jini-ai/ui/tab-strip';
import { useCallback, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import type { LibraryItem } from '@difm/contracts';
import type { LibraryBridge, LibraryViewActions } from '../library-state.js';
import type { ExtractReview, ExtractState, ReviewSubmission, ScanEngine, ScanRange } from '@difm/contracts';
import { useLibraryAction, useLibraryQuery } from '../library-state.js';
import { ExtractForm, OcrForm, type Prepare } from './ScanSetup.js';
import { ScanPreview } from './ScanPreview.js';
import { ScanReview } from './ScanReview.js';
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

function setupActions({ item, actions, action, show }: { item: LibraryItem; actions: LibraryViewActions; action: Action; show: (view: View) => void }) {
  const id = item.id;
  const run = ({ engine, range }: { engine: ScanEngine; range?: ScanRange }) => action.run({ work: async () => {
    const result = await actions.run({ type: 'ocr', id, engine, range });
    const count = result.pages.filter(({ hasText }) => hasText).length;
    return `OCR saved for ${result.pages.length} of ${result.pageCount} pages. Found text on ${count}.`;
  } });
  const prepare: Prepare = ({ mode, schema, range }) => action.run({ work: async () => {
    const review = mode === 'fields'
      ? await actions.run({ type: 'extract-fields', id, schema, range })
      : await actions.run({ type: 'extract-table', id, schema, range });
    show({ mode: 'review', review });
  } });
  return { run, prepare };
}

function ScanSetup({ item, actions, action, show, state, useTHook = useT }: { item: LibraryItem; actions: LibraryViewActions; action: Action; show: (view: View) => void; state: ExtractState } & { useTHook?: typeof useT }) {
  const t = useTHook();
  const [tab, setTab] = useState<'ocr' | 'extract'>('ocr');
  const { run, prepare } = setupActions({ item, actions, action, show });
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

function ScanContent({ state, item, library, actions, action, view, show }: ItemPorts & {
  state: ExtractState; actions: LibraryViewActions; action: Action; view: View; show: (view: View) => void;
}) {
  const [savedId, setSavedId] = useState<string>();
  if (view.mode === 'setup') return <ScanSetup state={state} item={item} actions={actions} action={action} show={show} />;
  if (view.mode === 'text') return <RecognizedPages item={item} library={library} pages={state.pages.map(({ page }) => page)} />;
  if (!('review' in view)) return null;
  const save = (submission: ReviewSubmission) => action.run({ work: async () => {
    const saved = await actions.run({ type: 'extract-save', id: item.id, submission });
    setSavedId(saved.id);
    return `Saved ${saved.name}.`;
  } });
  const defaultName = `${item.name.replace(/\.[^.]+$/u, '').slice(0, 189)} (extracted)`;
  const sheetId = state.sheetId === view.review.id || savedId === view.review.id ? view.review.id : null;
  return <ScanReview key={view.review.id} id={item.id} library={library} review={view.review} defaultName={defaultName}
    save={save} busy={action.busy} sheetId={sheetId} />;
}

function ScanStatus({ action, view, useTHook = useT }: { action: Action; view: View } & { useTHook?: typeof useT }) {
  const t = useTHook();
  return <>
    {action.busy && <p role="status">{view.mode === 'review' ? t('Saving Sheet…') : t('Processing scan…')}</p>}
    {action.status && <p role="status">{action.status}</p>}
    {action.error && <p role="alert">{action.error}</p>}
  </>;
}

function ScanDialogBody({ item, library, actions, action, result, view, show }: ItemPorts & {
  actions: LibraryViewActions; action: Action; result: { data?: ExtractState; error?: string } | undefined;
  view: View; show: (view: View) => void;
}) {
  return <>
    {result?.error && <p role="alert">{result.error}</p>}
    {!result && <p role="status"><ScanLoading /></p>}
    {result?.data && <ScanContent item={item} library={library} actions={actions} state={result.data} action={action} view={view} show={show} />}
    <ScanStatus action={action} view={view} />
  </>;
}

function ScanLoading({ useTHook = useT }: { useTHook?: typeof useT }) {
  return useTHook()('Loading scan settings…');
}

export function ScanDialog({ item, library, actions, onClose, Dialog, useTHook = useT, useLibraryActionHook = useLibraryAction, useLibraryQueryHook = useLibraryQuery }: ItemPorts & {
  onClose: () => void; actions: LibraryViewActions;
  Dialog: ComponentType<{ title: string; size: 'medium' | 'large'; pending: boolean; onClose: () => void; children: ReactNode }>;
} & { useTHook?: typeof useT; useLibraryActionHook?: typeof useLibraryAction; useLibraryQueryHook?: typeof useLibraryQuery }) {
  const t = useTHook();
  const action = useLibraryActionHook();
  const [view, show] = useState<View>({ mode: 'setup' });
  const read = useCallback(() => library.request({ type: 'ocr-state', id: item.id }), [library, item.id]);
  const result = useLibraryQueryHook({ bridge: library, read });
  return <Dialog title={t('Scan & extract')} size={view.mode === 'setup' ? 'medium' : 'large'} pending={action.busy} onClose={onClose}>
    <div className="difm-dialog-layout difm-scan-layout">
      <div className="difm-dialog-body difm-scan-body">
        <p className="difm-scan-file">{item.name}</p>
        {view.mode !== 'setup' && <button type="button" className="difm-button" disabled={action.busy} onClick={() => show({ mode: 'setup' })}>{t('Back to scan setup')}</button>}
        <ScanDialogBody item={item} library={library} actions={actions} action={action} result={result} view={view} show={show} />
      </div>
    </div>
  </Dialog>;
}
