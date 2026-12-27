import type { ComputerApp, ComputerUseAudit, ComputerUseProviderOption } from '@jini-ai/computer-use';

export const computerUseChannels = {
  request: 'difm:computer-use:request',
  changed: 'difm:computer-use:changed',
  stopBanner: 'difm:computer-use:stop-banner',
} as const;

// Desktop data shapes and the driver port are Jini's. Only the app's channels and IPC types are declared here.
/** Trusted adapters must bind input and captures to the supplied app and window, or refuse. */
export type {
  ComputerApp, ComputerProviderApp, ComputerWindow, ComputerTarget, ComputerPoint, ComputerElement, ComputerSnapshot,
  ComputerImage, ComputerKey, ComputerDirection, ComputerUseCapabilities, ComputerUseDriver, ComputerUseProviderOption,
  ComputerUseAudit,
} from '@jini-ai/computer-use';
export type ComputerUseState = {
  enabled: boolean; native: boolean; active: boolean; provider: string; providers: ComputerUseProviderOption[];
  grants: ComputerApp[]; notice: string | null; mcpConfig: string | null; hotkey: string | null;
};
export type ComputerUseRequest =
  | { type: 'state' | 'apps' | 'stop' | 'audit' }
  | { type: 'provider'; provider: string }
  | { type: 'start'; apps: string[] };
export interface ComputerUseBridge {
  request<T extends ComputerUseRequest>(input: T): Promise<
    T extends { type: 'apps' } ? ComputerApp[] : T extends { type: 'audit' } ? ComputerUseAudit[] : ComputerUseState
  >;
  onChanged(input: { listener: () => void }): () => void;
}
