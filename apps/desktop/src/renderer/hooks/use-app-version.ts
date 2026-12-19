import { createAppVersionLoader } from '@jini-ai/desktop-host/app-version';
import { useAppVersion as useJiniAppVersion } from '@jini-ai/ui/app-version';
import type { DifmBridge } from '../../contracts/bridge.ts';

/** The app version from main, or null while loading, without a bridge, or on failure. */
export function useAppVersion({ bridge }: { bridge: DifmBridge | undefined }): string | null {
  return useJiniAppVersion({ bridge, createLoader: createAppVersionLoader }).version;
}
