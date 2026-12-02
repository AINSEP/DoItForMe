import { useT } from '@jini-ai/ui';
import { useCallback, useEffect, useState } from 'react';
import type { LibraryBridge } from '../../../../contracts/library.ts';
import type { Region } from '../../../../contracts/ocr.ts';
import { useLibraryQuery } from '../library-state.ts';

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

function Overlay({ region }: { region: Region }) {
  const t = useT();
  return <span className="difm-scan-highlight" role="img" aria-label={t('Highlighted source region')} style={{
    left: `${region.left * 100}%`, top: `${region.top * 100}%`,
    width: `${(region.right - region.left) * 100}%`, height: `${(region.bottom - region.top) * 100}%`,
  }} />;
}

function PageImage({ data, page, region }: {
  data: { bytes: Uint8Array; width: number; height: number }; page: number; region?: Region;
}) {
  const t = useT();
  const url = usePreviewUrl(data.bytes);
  if (!url) return null;
  return <div className="difm-scan-image" style={{ aspectRatio: `${data.width} / ${data.height}`, maxWidth: `${data.width / data.height * 33}rem` }}>
    <img src={url} alt={t('Source page {page}', { page })} />
    {region && <Overlay region={region} />}
  </div>;
}

export function ScanPreview({ library, id, pages, page, select, region }: {
  library: LibraryBridge; id: string; pages: number[]; page: number; select: (page: number) => void; region?: Region;
}) {
  const t = useT();
  const read = useCallback(() => library.request({ type: 'ocr-preview', id, page }), [library, id, page]);
  const result = useLibraryQuery({ bridge: library, read });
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
