import type { FilesUi } from './ui.js';
import { Markdown } from '@jini-ai/chat/react';
import { useT } from '@jini-ai/ui';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { LibraryItem } from '@difm/contracts';
import type { PdfViewState, ViewerFileSheet } from '@difm/contracts';
import { legacyDocumentSource } from '@difm/contracts';
import { RemixIcon as Glyph } from '@jini-ai/ui';
import { useBlobUrl } from '../MediaPreview.js';
import { useLibraryQuery } from '../library-state.js';
import type { FileEntry } from '@difm/contracts/files';
import { kindIcon } from './files-model.js';
import { errorText, type FilesPorts } from './use-files.js';
import { AudioWaveform } from './AudioWaveform.js';

type PreviewProps = { ui: FilesUi; entry: FileEntry; ports: FilesPorts; item?: LibraryItem; download: () => void };
export type ViewerEditors = {
  pdf: (file: { id: string; title?: string; signRoute: boolean; onView: (view: PdfViewState) => void; fileSheet?: ViewerFileSheet<ReactNode> }) => ReactNode;
  deck: (id: string) => ReactNode;
  page: (id: string) => ReactNode;
  office: (file: { id: string; libraryId?: string; onOpen: (id: string) => void }) => ReactNode;
};

function Unavailable({ useTHook = useT, entry, download, detail }: Pick<PreviewProps, 'entry' | 'download'> & { detail?: string } & { useTHook?: typeof useT }) {
  const t = useTHook();
  return <div className="difm-file-viewer-unavailable">
    <Glyph name={kindIcon(entry.kind)} size={40} />
    <p>{t(detail ?? 'No preview available')}</p>
    <button type="button" className="difm-button is-primary" onClick={download}>
      <Glyph name="download-2-line" size={16} /> {t('Download file')}
    </button>
  </div>;
}

function ImagePreview({ useTHook, useBlobUrlHook, entry, ports, item, download }: PreviewProps & { useTHook: typeof useT; useBlobUrlHook: typeof useBlobUrl }) {
  const t = useTHook();
  const [state, setState] = useState<{ bytes?: Uint8Array; error?: string }>();
  const { files } = ports;
  const revision = item?.sha256;
  useEffect(() => {
    let live = true;
    void files.run({ type: 'preview', key: entry.key }).then(
      (value) => { if (live) setState(value); },
      (error: unknown) => { if (live) setState({ error: errorText(error) }); },
    );
    return () => { live = false; };
  }, [files, entry.key, revision]);
  const url = useBlobUrlHook({ bytes: state?.bytes });
  if (state?.error) return <p role="alert">{t(state.error)}</p>;
  if (!state || (state.bytes && !url)) return <p role="status">{t('Loading preview…')}</p>;
  return url ? <img className="difm-file-viewer-image" alt={entry.name} src={url} /> : <Unavailable entry={entry} download={download} />;
}

function TextPreview({ useTHook, useLibraryQueryHook, entry, ports, download }: PreviewProps & { useTHook: typeof useT; useLibraryQueryHook: typeof useLibraryQuery }) {
  const t = useTHook();
  const { library, libraryActions } = ports;
  const read = useCallback(() => libraryActions.run({ type: 'text', id: entry.id }), [libraryActions, entry.id]);
  const result = useLibraryQueryHook({ bridge: library, read });
  if (result?.error) return <p role="alert">{t(result.error)}</p>;
  if (!result) return <p role="status">{t('Reading document…')}</p>;
  if (!result.data || result.data.detail) return <Unavailable entry={entry} download={download} detail={result.data?.detail} />;
  const markdown = entry.mime === 'text/markdown' || /\.(md|markdown)$/iu.test(entry.name);
  return <div className="difm-file-viewer-text">
    {markdown ? <Markdown>{result.data.text}</Markdown> : <pre>{result.data.text}</pre>}
    {result.data.truncated && <p role="status">{t('Showing an excerpt. Save a copy to read the full file.')}</p>}
  </div>;
}

function MediaPreview({ useTHook = useT, entry, ports }: PreviewProps & { useTHook?: typeof useT }) {
  const t = useTHook();
  const { libraryActions } = ports;
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  const audio = useRef<HTMLAudioElement>(null);
  const { files } = ports;
  const readAudio = useCallback(() => files.run({ type: 'preview', key: entry.key }).then((value) => value.bytes), [files, entry.key]);
  useEffect(() => {
    let live = true;
    void libraryActions.run({ type: 'play', id: entry.id }).then((url) => { if (live) setSrc(url); },
      (error: unknown) => { if (live) setError(errorText(error)); });
    return () => { live = false; };
  }, [libraryActions, entry.id]);
  if (error) return <p role="alert">{t(error)}</p>;
  if (!src) return <p role="status">{t('Loading preview…')}</p>;
  const failed = () => setError('Playback is unavailable for this file format.');
  return entry.preview === 'audio'
    ? <div className="difm-audio-preview">
      <audio ref={audio} aria-label={t('Audio player')} controls preload="metadata" src={src} onError={failed} />
      <AudioWaveform key={src} audio={audio} read={readAudio} size={entry.size} />
    </div>
    : <video aria-label={t('Video player')} controls preload="metadata" src={src} onError={failed} />;
}

export function FilePreview({ editors, onView, onOffice, signRoute, fileSheet, ...props }: PreviewProps & {
  editors: ViewerEditors; onView: (view: PdfViewState) => void; onOffice: (id: string) => void; signRoute: boolean; fileSheet?: ViewerFileSheet<ReactNode>;
}) {
  const { entry } = props;
  if (entry.preview === 'deck' || entry.preview === 'page') return editors[entry.preview](entry.id);
  return renderPreview({ editors, onView, onOffice, signRoute, fileSheet, ...props });
}

function renderPreview({ editors, onView, onOffice, signRoute, fileSheet, ...props }: Parameters<typeof FilePreview>[0]) {
  const { entry } = props;
  switch (entry.preview) {
    case 'pdf': return editors.pdf({ id: entry.id, title: entry.name, signRoute, onView, fileSheet });
    case 'document':
    case 'sheet': return editors.office({ id: entry.id, libraryId: entry.libraryId, onOpen: onOffice });
    case 'image': return <ImagePreview useTHook={useT} useBlobUrlHook={useBlobUrl} {...props} />;
    case 'video':
    case 'audio': return <MediaPreview {...props} />;
    case 'text': return <DocumentText {...props} />;
    default: return <OtherPreview {...props} />;
  }
}

function DocumentText(props: PreviewProps) {
  const { entry, ui, item } = props;
  return item?.source === legacyDocumentSource && ui.LinkedDocument
    ? <ui.LinkedDocument id={entry.id} /> : <TextPreview useTHook={useT} useLibraryQueryHook={useLibraryQuery} {...props} />;
}

function OtherPreview(props: PreviewProps) {
  return props.entry.mime === 'application/octet-stream' ? <TextPreview useTHook={useT} useLibraryQueryHook={useLibraryQuery} {...props} /> : <Unavailable {...props} />;
}
