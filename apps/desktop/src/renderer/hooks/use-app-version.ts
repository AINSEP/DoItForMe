import { useEffect, useState } from 'react';
import type { DifmBridge } from '../../contracts/bridge.ts';

/** The app version from main, or null while loading, without a bridge, or on failure. */
export function useAppVersion({ bridge }: { bridge: DifmBridge | undefined }): string | null {
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    if (!bridge) return;
    let live = true;
    bridge.getAppVersion().then(
      (value) => { if (live) setVersion(value); },
      () => { if (live) setVersion(null); },
    );
    return () => { live = false; };
  }, [bridge]);
  return version;
}
