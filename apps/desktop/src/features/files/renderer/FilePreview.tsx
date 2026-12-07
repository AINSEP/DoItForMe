import { Markdown } from '@jini-ai/chat/react';
import { useT } from '@jini-ai/ui';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { LibraryItem } from '@difm/library-media';
import type { PdfViewState } from '../../../contracts/pdf.ts';
import { legacyDocumentSource } from '../../../contracts/library.ts';
import { Glyph } from '../../../renderer/shared/IconButton.tsx';
import { useBlobUrl } from '@difm/library-media/react';
import { DocumentPane } from '../../../renderer/shared/LibraryDocumentPane.tsx';
import { useLibraryQuery } from '@difm/library-media/react';
import { copySource, useNotesRead } from '../../../renderer/shared/notes.ts';
import type { FileEntry } from '../contracts/index.ts';
import { kindIcon } from './files-model.ts';
import { errorText, type FilesPorts } from './use-files.ts';

type PreviewProps = { entry: FileEntry; ports: FilesPorts; item?: LibraryItem; download: () => void };
export type ViewerEditors = {
  pdf: (file: { id: string; title?: string; signRoute: boolean; onView: (view: PdfViewState) => void }) => ReactNode;
  deck: (id: string) => ReactNode;
  board: (id: string) => ReactNode;
  page: (id: string) => ReactNode;
  office: (file: { id: string; libraryId?: string; onOpen: (id: string) => void }) => ReactNode;
};

function Unavailable({ entry, download, detail }: Pick<PreviewProps, 'entry' | 'download'> & { detail?: string }) {
  const t = useT();
  return <div className="difm-file-viewer-unavailable">
    <Glyph name={kindIcon(entry.kind)} size={40} />
    <p>{t(detail ?? 'No preview available')}</p>
    <button type="button" className="difm-button is-primary" onClick={download}>
      <Glyph name="download-2-line" size={16} /> {t('Download file')}
    </button>
  </div>;
}

function ImagePreview({ entry, ports, item, download }: PreviewProps) {
  const t = useT();
  const [state, setState] = useState<{ bytes?: Uint8Array; error?: string }>();
  const { files } = ports;
  const revision = item?.sha256;
  useEffect(() => {
    let live = true;
    void files.request({ type: 'preview', key: entry.key }).then(
      (value) => { if (live) setState(value); },
      (error: unknown) => { if (live) setState({ error: errorText(error) }); },
    );
    return () => { live = false; };
  }, [files, entry.key, revision]);
  const url = useBlobUrl({ bytes: state?.bytes });
  if (state?.error) return <p role="alert">{t(state.error)}</p>;
  if (!state || (state.bytes && !url)) return <p role="status">{t('Loading preview…')}</p>;
  return url ? <img className="difm-file-viewer-image" alt={entry.name} src={url} /> : <Unavailable entry={entry} download={download} />;
}

function TextPreview({ entry, ports, download }: PreviewProps) {
  const t = useT();
  const { library } = ports;
  const read = useCallback(() => library.request({ type: 'text', id: entry.id }), [library, entry.id]);
  const result = useLibraryQuery({ bridge: library, read });
  if (result?.error) return <p role="alert">{t(result.error)}</p>;
  if (!result) return <p role="status">{t('Reading document…')}</p>;
  if (!result.data || result.data.detail) return <Unavailable entry={entry} download={download} detail={result.data?.detail} />;
  const markdown = entry.mime === 'text/markdown' || /\.(md|markdown)$/iu.test(entry.name);
  return <div className="difm-file-viewer-text">
    {markdown ? <Markdown>{result.data.text}</Markdown> : <pre>{result.data.text}</pre>}
    {result.data.truncated && <p role="status">{t('Showing an excerpt. Save a copy to read the full file.')}</p>}
  </div>;
}

function LinkedDocument({ id, notes }: { id: string; notes: NonNullable<FilesPorts['notes']> }) {
  const t = useT();
  const read = useCallback(() => notes.getDocument({ id }), [notes, id]);
  const entry = useNotesRead({ bridge: notes, read });
  if (entry?.error) return <p role="alert">{t(entry.error)}</p>;
  return entry?.value ? <DocumentPane bridge={notes} entry={entry.value} copy={copySource} /> : <p role="status">{t('Reading document…')}</p>;
}

function MediaPreview({ entry, ports }: PreviewProps) {
  const t = useT();
  const { library } = ports;
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    void library.request({ type: 'play', id: entry.id }).then((url) => { if (live) setSrc(url); },
      (error: unknown) => { if (live) setError(errorText(error)); });
    return () => { live = false; };
  }, [library, entry.id]);
  if (error) return <p role="alert">{t(error)}</p>;
  if (!src) return <p role="status">{t('Loading preview…')}</p>;
  const failed = () => setError('Playback is unavailable for this file format.');
  return entry.preview === 'audio'
    ? <audio aria-label={t('Audio player')} controls preload="metadata" src={src} onError={failed} />
    : <video aria-label={t('Video player')} controls preload="metadata" src={src} onError={failed} />;
}

export function FilePreview({ editors, onView, onOffice, signRoute, ...props }: PreviewProps & {
  editors: ViewerEditors; onView: (view: PdfViewState) => void; onOffice: (id: string) => void; signRoute: boolean;
}) {
  const { entry } = props;
  if (entry.preview === 'deck' || entry.preview === 'board' || entry.preview === 'page') return editors[entry.preview](entry.id);
  return renderPreview({ editors, onView, onOffice, signRoute, ...props });
}

function renderPreview({ editors, onView, onOffice, signRoute, ...props }: Parameters<typeof FilePreview>[0]) {
  const { entry } = props;
  switch (entry.preview) {
    case 'pdf': return editors.pdf({ id: entry.id, title: entry.name, signRoute, onView });
    case 'document':
    case 'sheet': return editors.office({ id: entry.id, libraryId: entry.libraryId, onOpen: onOffice });
    case 'image': return <ImagePreview {...props} />;
    case 'video':
    case 'audio': return <MediaPreview {...props} />;
    case 'text': return <DocumentText {...props} />;
    default: return <OtherPreview {...props} />;
  }
}

function DocumentText(props: PreviewProps) {
  const { entry, ports, item } = props;
  return item?.source === legacyDocumentSource && ports.notes
    ? <LinkedDocument id={entry.id} notes={ports.notes} /> : <TextPreview {...props} />;
}

function OtherPreview(props: PreviewProps) {
  return props.entry.mime === 'application/octet-stream' ? <TextPreview {...props} /> : <Unavailable {...props} />;
}
