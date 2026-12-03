import { useFormats } from '../../i18n/index.ts';
import { useT } from '@jini-ai/ui';
import { useEffect, useRef, useState } from 'react';
import type { LibraryItem } from '@difm/library';
import type { LibraryBridge, LibraryPreview } from '../../../contracts/library.ts';
import { Glyph } from '../../components/ShellChrome.tsx';
import { formatDuration, libraryError } from './library-state.ts';

export function useBlobUrl({ bytes }: { bytes?: Uint8Array }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!bytes) return;
    const value = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
    setUrl(value);
    return () => { URL.revokeObjectURL(value); setUrl(undefined); };
  }, [bytes]);
  return url;
}

export function useThumbnail({ library, id, sha256 }: { library: LibraryBridge; id: string; sha256: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [preview, setPreview] = useState<LibraryPreview>();
  useEffect(() => {
    let mounted = true;
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      void library.request({ type: 'preview', id }).then((value) => { if (mounted) setPreview(value); })
        .catch(() => { if (mounted) setPreview({}); });
    }, { rootMargin: '140px' });
    observer.observe(element);
    return () => { mounted = false; observer.disconnect(); };
  }, [library, id, sha256]);
  return { ref, preview, url: useBlobUrl({ bytes: preview?.thumbnail }) };
}

export function MediaThumbnail({ item, library }: { item: LibraryItem; library: LibraryBridge }) {
  const { t, locale } = useFormats();
  const { ref, preview, url } = useThumbnail({ library, id: item.id, sha256: item.sha256 });
  const video = item.kind === 'video';
  return <div className="difm-library-thumbnail" ref={ref}>
    {url ? <img src={url} alt="" /> : <span className="difm-library-preview-note">
      <Glyph name={video ? 'film-line' : 'image-2-line'} />
      {preview ? t('No preview available') : t('Loading preview…')}
    </span>}
    {video && preview?.seconds !== undefined && <span className="difm-library-duration">{formatDuration({ seconds: preview.seconds }, locale)}</span>}
  </div>;
}

export function LibraryVideo({ id, library }: { id: string; library: LibraryBridge }) {
  const t = useT();
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let mounted = true;
    void library.request({ type: 'play', id }).then((url) => { if (mounted) setSrc(url); })
      .catch((error: unknown) => { if (mounted) setError(libraryError({ error })); });
    return () => { mounted = false; };
  }, [library, id]);
  if (error) return <p role="status">{t(error)}</p>;
  if (!src) return <p role="status">{t('Opening video…')}</p>;
  return <video className="difm-library-video" aria-label={t('Video player')} controls preload="metadata" src={src}
    onError={() => setError('Playback is unavailable for this video format.')} />;
}
