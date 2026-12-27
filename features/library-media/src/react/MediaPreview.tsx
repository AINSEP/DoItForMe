import { operationError } from '@difm/contracts';
import { RemixIcon as Glyph, useI18n, useT } from '@jini-ai/ui';
import { useEffect, useRef, useState } from 'react';
import type { LibraryItem } from '@difm/contracts';
import type { LibraryPreview } from '@difm/contracts';
import type { LibraryBridge, LibraryViewActions } from './library-state.js';
import { formatDuration } from './library-state.js';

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

// `version` changes when the file's content does, so the picture is asked for again.
export function useThumbnail({ library, id, version }: { library: LibraryBridge; id: string; version: string }) {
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
        .catch((error: unknown) => { if (mounted && error instanceof Error) setPreview({}); });
    }, { rootMargin: '140px' });
    observer.observe(element);
    return () => { mounted = false; observer.disconnect(); };
  }, [library, id, version]);
  return { ref, preview, url: useBlobUrl({ bytes: preview?.thumbnail }) };
}

export function MediaThumbnail({ item, library, useI18nHook = useI18n, useThumbnailHook = useThumbnail }: { item: LibraryItem; library: LibraryBridge } & { useI18nHook?: typeof useI18n; useThumbnailHook?: typeof useThumbnail }) {
  const { t, locale } = useI18nHook();
  const { ref, preview, url } = useThumbnailHook({ library, id: item.id, version: item.sha256 });
  const video = item.kind === 'video';
  return <div className="difm-library-thumbnail" ref={ref}>
    {url ? <img src={url} alt="" /> : <span className="difm-library-preview-note">
      <Glyph name={video ? 'film-line' : 'image-2-line'} />
      {preview ? t('No preview available') : t('Loading preview…')}
    </span>}
    {video && preview?.seconds !== undefined && <span className="difm-library-duration">{formatDuration({ seconds: preview.seconds }, locale)}</span>}
  </div>;
}

export function LibraryVideo({ id, actions, useTHook = useT }: { id: string; actions: Pick<LibraryViewActions, 'run'> } & { useTHook?: typeof useT }) {
  const t = useTHook();
  const [src, setSrc] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let mounted = true;
    void actions.run({ type: 'play', id }).then((url) => { if (mounted) setSrc(url); })
      .catch((error: unknown) => { if (mounted) setError(operationError({ error, fallback: 'The Library operation could not finish.' })); });
    return () => { mounted = false; };
  }, [actions, id]);
  if (error) return <p role="status">{t(error)}</p>;
  if (!src) return <p role="status">{t('Opening video…')}</p>;
  return <video className="difm-library-video" aria-label={t('Video player')} controls preload="metadata" src={src}
    onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') event.stopPropagation(); }}
    onError={() => setError('Playback is unavailable for this video format.')} />;
}
