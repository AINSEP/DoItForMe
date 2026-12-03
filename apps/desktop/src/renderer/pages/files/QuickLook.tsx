import { useT } from '@jini-ai/ui';
import { lazy, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import type { FileEntry } from '../../../contracts/files.ts';
import { WorkspaceDialog } from '../../components/WorkspaceDialog.tsx';
import { Glyph } from '../../components/ShellChrome.tsx';
import { useFormats } from '../../i18n/index.ts';
import { formatSize } from '../library/library-state.ts';
import { LibraryVideo, useBlobUrl } from '../library/MediaPreview.tsx';
import { kindIcon } from './files-model.ts';
import { errorText, type FilesPorts } from './use-files.ts';

const PdfFile = lazy(() => import('../pdf/PdfFile.tsx'));

/** The reader must be stable (useCallback) so each item is read once. */
function useRequest<T>(read: () => Promise<T>) {
  const [state, setState] = useState<{ value?: T; error?: string }>();
  useEffect(() => {
    let live = true;
    setState(undefined);
    read().then((value) => { if (live) setState({ value }); }, (error: unknown) => { if (live) setState({ error: errorText(error) }); });
    return () => { live = false; };
  }, [read]);
  return state;
}

function ImageLook({ entry, ports }: { entry: FileEntry; ports: FilesPorts }) {
  const t = useT();
  const { files } = ports;
  const state = useRequest(useCallback(() => files.request({ type: 'preview', key: entry.key }), [files, entry.key]));
  const url = useBlobUrl({ bytes: state?.value?.bytes });
  if (state?.error) return <p role="alert">{t(state.error)}</p>;
  if (!state) return <p role="status">{t('Loading preview…')}</p>;
  return url ? <img className="difm-files-look-image" src={url} alt={entry.name} /> : <p role="status">{t('No preview available')}</p>;
}

function TextLook({ entry, ports }: { entry: FileEntry; ports: FilesPorts }) {
  const t = useT();
  const { library } = ports;
  const id = entry.libraryId ?? '';
  const state = useRequest(useCallback(() => library.request({ type: 'text', id }), [library, id]));
  if (state?.error) return <p role="alert">{t(state.error)}</p>;
  if (!state) return <p role="status">{t('Reading document…')}</p>;
  if (!state.value) return <p role="status">{t('No preview available')}</p>;
  return <pre className="difm-files-look-text">{state.value.text}</pre>;
}

function CardLook({ entry }: { entry: FileEntry }) {
  const t = useT();
  return <div className="difm-files-look-card">
    {entry.cover ? <img src={entry.cover} alt="" /> : <Glyph name={kindIcon(entry.kind)} size={72} />}
    <p>{t(entry.kind)}</p>
  </div>;
}

type Look = (input: { id: string; entry: FileEntry; ports: FilesPorts; loading: string }) => ReactNode;
const media: Look = ({ id, ports }) => <LibraryVideo id={id} library={ports.library} />;
const text: Look = ({ entry, ports }) => <TextLook entry={entry} ports={ports} />;
const looks: Partial<Record<FileEntry['preview'], Look>> = {
  pdf: ({ id, ports, loading }) => <Suspense fallback={<p role="status">{loading}</p>}><PdfFile id={id} bridge={ports.pdf} /></Suspense>,
  image: ({ entry, ports }) => <ImageLook entry={entry} ports={ports} />,
  video: media, audio: media, text, document: text, sheet: text,
};

/** Library files preview in place; Docs, Sheets, decks, boards and pages show a card and open in their editor. */
function lookBody(entry: FileEntry, ports: FilesPorts, loading: string): ReactNode {
  const look = entry.libraryId ? looks[entry.preview] : undefined;
  return look ? look({ id: entry.libraryId!, entry, ports, loading }) : <CardLook entry={entry} />;
}

export function QuickLook({ entry, ports, onOpen, onClose }: { entry: FileEntry; ports: FilesPorts; onOpen: () => void; onClose: () => void }) {
  const { t, locale } = useFormats();
  const details = [t(entry.kind), entry.size === undefined ? '' : formatSize({ size: entry.size }, locale),
    entry.modified ? new Date(entry.modified).toLocaleString(locale) : ''].filter(Boolean).join(' · ');
  return <WorkspaceDialog title={entry.name} size="wide" onClose={onClose}>
    <div className="difm-files-look" data-preview={entry.preview}>
      <div className="difm-files-look-body">{lookBody(entry, ports, t('Loading PDF viewer…'))}</div>
      <footer className="difm-files-look-footer">
        <span>{details}</span>
        <button type="button" className="difm-button is-primary" onClick={onOpen}>{t('Open')}</button>
      </footer>
    </div>
  </WorkspaceDialog>;
}
