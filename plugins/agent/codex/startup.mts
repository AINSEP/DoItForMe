import { timeBridgeConfig, timeExecutor } from './executor.mjs';
import { CodexStartupTimings } from './timings.mjs';
import { bindCodexCatalogCache } from './catalog-cache.mjs';

export function bindCodexStartup(ports: ConstructorParameters<typeof CodexStartupTimings>[0]) {
  const timings = new CodexStartupTimings(ports);
  const cacheCatalog = bindCodexCatalogCache();
  return {
    turn: timings.turn, execute: timings.execute, observe: timings.observe, forget: timings.forget,
    bridgeDescribe: timings.enabled ? timings.bridgeDescribe : undefined,
    ports: (input: Parameters<typeof timeExecutor>[0]) => timeExecutor(input, timings, cacheCatalog),
    bridge: (input: Parameters<typeof timeBridgeConfig>[0]) => timeBridgeConfig(input, timings),
  };
}
