import { type CSSProperties, useCallback, useState } from 'react';
import { Lightbox } from '@jini-ai/ui/admin-widgets';
import { RemixIcon, useT } from '@jini-ai/ui';
import type { LibraryItem } from '@difm/contracts';
import { LibraryVideo, useBlobUrl } from './MediaPreview.js';
import { type LibraryBridge, type LibraryViewActions, useLibraryQuery } from './library-state.js';

type ReadImage = (id: string) => Promise<Uint8Array | undefined>;

function GalleryImage({ item, library, readImage, useTHook = useT, useLibraryQueryHook = useLibraryQuery, useBlobUrlHook = useBlobUrl }: {
  item: LibraryItem; library: LibraryBridge; readImage?: ReadImage;
  useTHook?: typeof useT; useLibraryQueryHook?: typeof useLibraryQuery; useBlobUrlHook?: typeof useBlobUrl;
}) {
  const t = useTHook();
  const read = useCallback(() => readImage ? readImage(item.id)
    : library.request({ type: 'preview', id: item.id }).then(({ thumbnail }) => thumbnail), [item.id, library, readImage]);
  const result = useLibraryQueryHook({ bridge: library, read });
  const url = useBlobUrlHook({ bytes: result?.data });
  if (url) return <img src={url} alt={item.name} />;
  if (result?.error) return <p role="alert">{t(result.error)}</p>;
  return <p role="status">{t(result && !result.data ? 'No preview available' : 'Loading preview…')}</p>;
}

function GalleryButton({ icon, label, disabled, click }: { icon: string; label: string; disabled?: boolean; click: () => void }) {
  return <button type="button" className="jini-lightbox-button" title={label} aria-label={label} disabled={disabled} onClick={click}>
    <RemixIcon name={icon} size={18} />
  </button>;
}

export default function LibraryLightbox({ item, library, actions, readImage, open, close, edit, index, count, navigate, useTHook = useT }: {
  item: LibraryItem; library: LibraryBridge; actions: LibraryViewActions; readImage?: ReadImage; open: boolean;
  close: () => void; edit: (id: string) => void; index: number; count: number; navigate: (index: number) => void;
  useTHook?: typeof useT;
}) {
  const t = useTHook();
  const [zoom, setZoom] = useState(1);
  const go = (next: number) => { setZoom(1); navigate(next); };
  return <Lightbox open={open} onClose={() => { setZoom(1); close(); }} title={item.name} index={index} count={count} onNavigate={go}
    className="difm-library-lightbox" labels={{ close: t('Close preview'), previous: t('Previous'), next: t('Next') }}
    actions={<>
      <GalleryButton icon="zoom-out-line" label={t('Zoom out')} disabled={zoom === 1} click={() => setZoom(zoom - 0.5)} />
      <GalleryButton icon="zoom-in-line" label={t('Zoom in')} disabled={zoom >= 3} click={() => setZoom(zoom + 0.5)} />
      <GalleryButton icon="external-link-line" label={t('Open file')} click={() => { close(); edit(item.id); }} />
    </>}>
    <div key={item.id} className="difm-library-lightbox-media" style={{ zoom } as CSSProperties}>
      {item.kind === 'image' ? <GalleryImage item={item} library={library} readImage={readImage} />
        : <LibraryVideo actions={actions} id={item.id} />}
    </div>
  </Lightbox>;
}
