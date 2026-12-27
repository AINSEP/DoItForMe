import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { KitErrorBoundary, useT } from '@jini-ai/ui';
import { isStaleChunkError } from '@jini-ai/core/stale-chunk';
import { type RenderCrash, screenId, renderRecoveryEvent } from '../../contracts/diagnostics.ts';
import { IconButton } from '../shared/IconButton.tsx';

type Screen = RenderCrash['screen'];
export type RecoveryPort = {
  track: (info: RenderCrash) => Promise<unknown>;
  reload: () => Promise<unknown>;
};

type RecoveryProps = { screen: Screen; port: RecoveryPort; hidden?: boolean; resetKey?: unknown; children: ReactNode };

function newErrorId() {
  const words = crypto.getRandomValues(new Uint16Array(4));
  return 'ERR-' + Array.from(words, (word) => word.toString(16).toUpperCase().padStart(4, '0')).join('-');
}

export function screenForRoute(route: string): Screen {
  const match = screenId.safeParse(route.split(/[/?]/u, 1)[0]);
  if (match.success) return match.data;
  if (route.startsWith('tasks-')) return 'tasks';
  if (route.startsWith('view-') || route.startsWith('plugin-')) return 'views';
  return 'workspace';
}

/** Only the kind of fault leaves the screen. A failed screen file also reads as a TypeError, so test it first. */
function crashCause(error: unknown): NonNullable<RenderCrash['cause']> {
  if (isStaleChunkError(error)) return 'ScreenFileNotLoaded';
  if (error instanceof TypeError) return 'TypeError';
  if (error instanceof RangeError) return 'RangeError';
  if (error instanceof ReferenceError) return 'ReferenceError';
  return error instanceof SyntaxError ? 'SyntaxError' : 'other';
}

function catalogClipboardRecovery(error: unknown, t: ReturnType<typeof useT>) {
  return error instanceof DOMException && error.name === 'NotAllowedError'
    ? t('Clipboard permission was denied. Select the error ID to copy it.')
    : t('Select the error ID to copy it.');
}

function RecoveryView({ screen, id, reload, notRecorded, useT: useTranslate = useT }: {
  screen: Screen; id: string; reload: () => void; notRecorded: boolean; useT?: typeof useT;
}) {
  const t = useTranslate();
  const [status, setStatus] = useState('');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      setStatus(t('Error ID copied.'));
    } catch (error) {
      setStatus(catalogClipboardRecovery(error, t));
    }
  };
  return <section className="difm-render-recovery" aria-label={t('Page recovery')}>
    <p role="alert">{screen === 'shell'
      ? t('Do It For Me could not open the workspace. Reload to try again.')
      : t('This page stopped rendering. Reload the page to try again.')}</p>
    <p>{t('Error ID')} <code>{id}</code></p>
    <div className="difm-render-recovery-actions">
      <IconButton label={t('Reload page')} icon="refresh-line" onClick={reload} />
      <IconButton label={t('Copy details')} icon="file-copy-line" onClick={() => { void copy(); }} />
    </div>
    {notRecorded && <p>{t('Keep this ID. Do It For Me could not save it to the local error log.')}</p>}
    {status && <p role="status">{status}</p>}
  </section>;
}

type FailedRecoveryProps = Pick<RecoveryProps, 'screen' | 'port' | 'hidden'> &
  { recover: () => void; cause: RefObject<RenderCrash['cause']> };

function FailedRecovery({ screen, port, hidden, recover, cause }: FailedRecoveryProps) {
  const [id] = useState(newErrorId);
  const [report, setReport] = useState<'bridge' | 'unknown'>();
  const recorded = useRef(false);
  const reportUnavailable = (error: unknown) => setReport(error instanceof Error ? 'bridge' : 'unknown');
  useEffect(() => {
    if (recorded.current) return;
    recorded.current = true;
    try {
      void port.track({ id, screen, code: 'RENDER_CRASH', cause: cause.current }).catch(reportUnavailable);
    } catch (error) {
      // Track accepts only the closed event payload. Even a synchronously broken port leaves the UI usable.
      reportUnavailable(error);
    }
  }, [id, port, screen, cause]);
  useEffect(() => {
    if (screen === 'shell') return;
    window.addEventListener(renderRecoveryEvent, recover);
    return () => window.removeEventListener(renderRecoveryEvent, recover);
  }, [screen, recover]);

  const reload = () => {
    // Recovery still works when the local host or the command bridge cannot answer.
    try { void port.reload().catch(reportUnavailable); }
    catch (error) { reportUnavailable(error); }
    recover();
  };
  return hidden ? null : <RecoveryView id={id} screen={screen} reload={reload} notRecorded={Boolean(report)} />;
}

function RecoveryBoundary({ resetKey, children, ...screen }: RecoveryProps) {
  const retried = useRef<{ key: unknown } | undefined>(undefined);
  // The kit hands the error only to this observer, which runs before the recovery view's effects.
  const cause = useRef<RenderCrash['cause']>(undefined);
  const recover = (reset: () => void) => {
    // A rejected lazy module can stay cached. If remounting fails too, retry in a fresh renderer.
    if (screen.screen === 'shell' || (retried.current && Object.is(retried.current.key, resetKey))) {
      window.location.reload();
      return;
    }
    retried.current = { key: resetKey };
    reset();
  };
  return <KitErrorBoundary resetKey={resetKey} onError={(error) => { cause.current = crashCause(error); }} fallback={(_reference, reset) => (
    <FailedRecovery {...screen} cause={cause} recover={() => recover(reset)} />
  )}>{children}</KitErrorBoundary>;
}

export function ShellErrorBoundary(props: Omit<RecoveryProps, 'screen'>) {
  return <RecoveryBoundary {...props} screen="shell" />;
}

export function PageErrorBoundary(props: RecoveryProps) {
  return <RecoveryBoundary {...props} />;
}

function RoutedPage({ render }: { render: () => ReactNode }) {
  return render();
}

export function PageContentRecovery({ route, port, resetKey, viewer, publication, render }: {
  route: string; port: RecoveryPort; resetKey: number; viewer: boolean; publication: string; render: () => ReactNode;
}) {
  const key = route === 'secrets' ? `${route}-${resetKey}` : route;
  return <div className="difm-page-content" data-agent-page={route} data-agent-publication={publication} data-file-workspace={viewer}>
    <PageErrorBoundary screen={screenForRoute(route)} port={port} resetKey={key}><RoutedPage key={key} render={render} /></PageErrorBoundary>
  </div>;
}
