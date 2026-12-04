import { useSyncExternalStore } from 'react';

/** Below this width the sidebar drops to its rail and the past-chats panel becomes an overlay drawer. */
export const RAIL_BELOW = 900;
export const DRAWER_BELOW = 760;

/** True while the window is narrower than `below` CSS pixels. */
export function useNarrowWindow({ below }: { below: number }) {
  const query = `(max-width: ${below - 1}px)`;
  return useSyncExternalStore(
    (listener) => {
      const media = window.matchMedia(query);
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    },
    () => window.matchMedia(query).matches,
  );
}
