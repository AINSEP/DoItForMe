import { useT } from '@jini-ai/ui';
import { useCallback, useEffect, useState } from 'react';
import type { LibraryBridge } from '../library-state.js';
import type { Region } from '@difm/contracts';
import { useLibraryQuery } from '../library-state.js';

function usePreviewUrl(bytes?: Uint8Array) {
  const [url, setUrl] = useState<{ bytes: Uint8Array; url: string }>();
  useEffect(() => {
    if (!bytes) return;
    const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }));
    setUrl({ bytes, url });
    return () => { URL.revokeObjectURL(url); };
  }, [bytes]);
  return url && url.bytes === bytes ? url.url : undefined;
}

function Overlay({ region, useTHook = useT }: { region: Region } & { useTHook?: typeof useT }) {
  const t = useTHook();
  return <span className="difm-scan-highlight" role="img" aria-label={t('Highlighted source region')} style={{
    left: `${region.left * 100}%`, top: `${region.top * 100}%`,
    width: `${(region.right - region.left) * 100}%`, height: `${(region.bottom - region.top) * 100}%`,
  }} />;
}

function PageImage({ data, page, region, useTHook = useT, usePreviewUrlHook = usePreviewUrl }: {
  data: { bytes: Uint8Array; width: number; height: number }; page: number; region?: Region;
} & { useTHook?: typeof useT; usePreviewUrlHook?: typeof usePreviewUrl }) {
  const t = useTHook();
  const url = usePreviewUrlHook(data.bytes);
  if (!url) return null;
  return <div className="difm-scan-image" style={{ aspectRatio: `${data.width} / ${data.height}`, maxWidth: `${data.width / data.height * 33}rem` }}>
    <img src={url} alt={t('Source page {page}', { page })} />
    {region && <Overlay region={region} />}
  </div>;
}

export function ScanPreview({ library, id, pages, page, select, region, useTHook = useT, useLibraryQueryHook = useLibraryQuery }: {
  library: LibraryBridge; id: string; pages: number[]; page: number; select: (page: number) => void; region?: Region;
} & { useTHook?: typeof useT; useLibraryQueryHook?: typeof useLibraryQuery }) {
  const t = useTHook();
  const read = useCallback(() => library.request({ type: 'ocr-preview', id, page }), [library, id, page]);
  const result = useLibraryQueryHook({ bridge: library, read });
  const data = result?.data;
  return <section className="difm-scan-source" aria-label={t('Page source')}>
    <label>{t('Source page')} <select value={page} onChange={(event) => select(Number(event.target.value))}>
      {pages.map((number) => <option key={number} value={number}>{number}</option>)}
    </select></label>
    {result?.error && <p role="alert">{result.error}</p>}
    {!result && <p role="status">{t('Loading page…')}</p>}
    {data && <PageImage data={data} page={page} region={region} />}
    {data && <details key={page}><summary>{t('Recognized text')}</summary>
      {data.text ? <pre className="difm-library-text">{data.text}</pre> : <p>{t('No text recognized on this page.')}</p>}
    </details>}
  </section>;
}
