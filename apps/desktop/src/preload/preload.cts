/**
 * @file Sandboxed preload: exposes the narrow `window.difm` bridge and nothing else.
 *
 * Sandboxed preloads may only `require('electron')`, so the channel and global names are repeated
 * here as literals rather than imported. `src/contracts/bridge.test.ts` fails if they drift from
 * `src/contracts/bridge.ts`. The type import is erased at compile time.
 */
import type { DifmBridge } from '../contracts/bridge.ts';

const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron');

const bridge: DifmBridge = {
  getAppVersion: () => ipcRenderer.invoke('difm:app:get-version') as Promise<string>,
};

contextBridge.exposeInMainWorld('difm', bridge);
