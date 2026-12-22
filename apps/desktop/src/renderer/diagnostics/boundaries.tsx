import { Component, useState, type ReactNode } from 'react';
import { useT } from '@jini-ai/ui';
import { type RenderCrash, screenId, renderRecoveryEvent } from '../../contracts/diagnostics.ts';
import { IconButton } from '../shared/IconButton.tsx';

type Screen = RenderCrash['screen'];
export type RecoveryPort = {
  track: (info: RenderCrash) => Promise<unknown>;
  reload: () => Promise<unknown>;
};

type RecoveryProps = { screen: Screen; port: RecoveryPort; hidden?: boolean; children: ReactNode };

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

class RecoveryBoundary extends Component<RecoveryProps, { id?: string; report?: 'bridge' | 'unknown' }> {
  state: { id?: string; report?: 'bridge' | 'unknown' } = {};
  private retried = false;

  static getDerivedStateFromError() {
    return { id: newErrorId() };
  }

  componentDidMount() {
    if (this.props.screen !== 'shell') window.addEventListener(renderRecoveryEvent, this.recoverPage);
  }

  componentWillUnmount() {
    window.removeEventListener(renderRecoveryEvent, this.recoverPage);
  }

  componentDidCatch() {
    const { id } = this.state;
    if (!id) return;
    try {
      void this.props.port.track({ id, screen: this.props.screen, code: 'RENDER_CRASH' }).catch(this.reportUnavailable);
    } catch (error) {
      // Track accepts only the closed event payload. Even a synchronously broken port leaves the UI usable.
      this.reportUnavailable(error);
    }
  }

  reportUnavailable = (error: unknown) => {
    if (this.state.id) this.setState({ report: error instanceof Error ? 'bridge' : 'unknown' });
  };

  recoverPage = () => {
    if (!this.state.id) return;
    // A rejected lazy module can stay cached. If remounting fails too, retry in a fresh renderer.
    if (this.retried) window.location.reload();
    else {
      this.retried = true;
      this.setState({ id: undefined, report: undefined });
    }
  };

  reload = () => {
    // Recovery still works when the local host or the command bridge cannot answer.
    try { void this.props.port.reload().catch(this.reportUnavailable); }
    catch (error) { this.reportUnavailable(error); }
    if (this.props.screen === 'shell') window.location.reload();
    else this.recoverPage();
  };

  render() {
    const { id } = this.state;
    if (id) return this.props.hidden ? null : <RecoveryView id={id} screen={this.props.screen} reload={this.reload} notRecorded={Boolean(this.state.report)} />;
    return this.props.children;
  }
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
  return <div className="difm-page-content" data-agent-page={route} data-agent-publication={publication} data-file-workspace={viewer} key={key}>
    <PageErrorBoundary screen={screenForRoute(route)} port={port}><RoutedPage render={render} /></PageErrorBoundary>
  </div>;
}
