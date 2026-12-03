import { timeBridgeConfig, timeExecutor } from './executor.ts';
import { CodexStartupTimings } from './timings.ts';

export function bindCodexStartup(ports: ConstructorParameters<typeof CodexStartupTimings>[0]) {
  const timings = new CodexStartupTimings(ports);
  return {
    turn: timings.turn, execute: timings.execute, observe: timings.observe, forget: timings.forget,
    bridgeDescribe: timings.enabled ? timings.bridgeDescribe : undefined,
    ports: (input: Parameters<typeof timeExecutor>[0]) => timeExecutor(input, timings),
    bridge: (input: Parameters<typeof timeBridgeConfig>[0]) => timeBridgeConfig(input, timings),
  };
}
