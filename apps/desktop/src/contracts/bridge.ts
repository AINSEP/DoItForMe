/**
 * @file The renderer <-> main contract: the only things the preload exposes.
 *
 * Pure constants and types, with no Electron or Node import, so main, the preload, and the
 * renderer all name one shape. Grow this deliberately: every addition is new reachable surface.
 */

/** IPC channel answering with the app's version string. */
export const APP_VERSION_CHANNEL = 'difm:app:get-version';

/** Global the preload installs on `window` (via `contextBridge.exposeInMainWorld`). */
export const BRIDGE_GLOBAL = 'difm';

/** What the renderer may ask main for. */
export interface DifmBridge {
  readonly getAppVersion: () => Promise<string>;
}
