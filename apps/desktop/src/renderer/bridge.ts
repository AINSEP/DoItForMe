/** @file Typed access to the preload bridge. Missing (e.g. opened in a plain browser) is not an error. */
import { BRIDGE_GLOBAL, type DifmBridge } from '../contracts/bridge.ts';

export function readBridge({ win }: { win: Window }): DifmBridge | undefined {
  return (win as Window & Partial<Record<typeof BRIDGE_GLOBAL, DifmBridge>>)[BRIDGE_GLOBAL];
}
