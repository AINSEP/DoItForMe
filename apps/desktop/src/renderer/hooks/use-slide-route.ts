import { useEffect } from 'react';
import { deckIdFromHash, type DecksBridge } from '@difm/contracts';

let record: { address: string; id: string; slug?: string } | undefined;

export function readSlideRoute(hash: string) {
  const address = deckIdFromHash(hash);
  return record && address && (record.address === address || record.slug === address) ? record : undefined;
}

export function replaceSlideAddress(slug: string, win: Pick<Window, 'location' | 'history' | 'dispatchEvent'> = window) {
  const hash = win.location.hash.replace(/^#\/?slides\/[^/?]+/u, '#/slides/' + slug);
  if (hash === win.location.hash) return;
  const oldURL = win.location.href;
  win.history.replaceState(win.history.state, '', hash);
  win.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: win.location.href }));
}

function reportSlideRouteFailure(error: unknown) {
  console.warn('Could not resolve the slide deck address.', error instanceof Error ? error.name : typeof error);
}

export function useSlideRoute(hash: string, bridge: DecksBridge | undefined) {
  const address = deckIdFromHash(hash);
  useEffect(() => {
    if (!address || !bridge) return;
    let live = true;
    let generation = 0;
    const refresh = () => {
      const current = ++generation;
      void bridge.request({ type: 'get', id: address }).then(({ id, slug }) => {
        if (!live || generation !== current || deckIdFromHash(location.hash) !== address) return;
        record = { address, id, slug };
        if (slug && slug !== address) replaceSlideAddress(slug);
      }).catch((error: unknown) => {
        if (live && generation === current) reportSlideRouteFailure(error);
      });
    };
    const stop = bridge.onChanged({ listener: refresh });
    refresh();
    return () => { live = false; stop(); };
  }, [bridge, address]);
}
