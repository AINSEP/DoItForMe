import type { LoginFill, LoginTarget } from './logins.js';

export const computerUseChannels = {
  request: 'difm:computer-use:request',
  changed: 'difm:computer-use:changed',
  stopBanner: 'difm:computer-use:stop-banner',
} as const;

export type ComputerApp = { id: string; name: string };
export type ComputerProviderApp = ComputerApp & { identity: string };
export type ComputerWindow = { id: string; title: string };
export type ComputerTarget = { app: string; window: string };
export type ComputerPoint = { x: number; y: number };
export type ComputerElement = {
  id: string; parent?: string; depth: number; role: string; label: string; description?: string; value?: string;
  protected?: boolean; enabled?: boolean; textEntry?: boolean; web?: boolean;
};
export type ComputerSnapshot = { title: string; elements: ComputerElement[]; complete: boolean };
export type ComputerImage = { mimeType: 'image/png' | 'image/jpeg'; data: string };
export type ComputerKey = 'left' | 'right' | 'up' | 'down' | 'home' | 'end' | 'pageup' | 'pagedown';
export type ComputerDirection = 'up' | 'down' | 'left' | 'right';

export type ComputerUseCapabilities = Readonly<{
  screenshot: boolean; accessibility: boolean; listApps: boolean; listWindows: boolean; focusApp: boolean;
  click: boolean; doubleClick: boolean; type: boolean; key: boolean; scroll: boolean; drag: boolean;
  waitFor: boolean; readClipboard: boolean;
}>;

/** Trusted adapters must bind input and captures to the supplied app and window, or refuse. */
export interface ComputerUseProvider {
  readonly capabilities: ComputerUseCapabilities;
  loginView?(target: ComputerTarget, identity: string, signal: AbortSignal): Promise<{
    status: 'login_required'; site: string; controls: { id: string; role: string }[]; computer: ComputerTarget;
  } | undefined>;
  loginTarget?(target: NonNullable<LoginFill['computer']>, signal: AbortSignal): Promise<LoginTarget | undefined>;
  listApps(signal: AbortSignal): Promise<ComputerProviderApp[]>;
  listWindows(app: string, signal: AbortSignal): Promise<ComputerWindow[]>;
  screenshot(target: ComputerTarget, maxDimension: number, signal: AbortSignal): Promise<ComputerImage>;
  snapshot(target: ComputerTarget, signal: AbortSignal): Promise<ComputerSnapshot>;
  focusApp(target: ComputerTarget, signal: AbortSignal): Promise<void>;
  click(target: ComputerTarget, element: string, signal: AbortSignal): Promise<void>;
  doubleClick(target: ComputerTarget, element: string, signal: AbortSignal): Promise<void>;
  type(target: ComputerTarget, element: string, text: string, signal: AbortSignal): Promise<void>;
  key(target: ComputerTarget, element: string, key: ComputerKey, signal: AbortSignal): Promise<void>;
  scroll(target: ComputerTarget, element: string, direction: ComputerDirection, amount: number, signal: AbortSignal): Promise<void>;
  drag(target: ComputerTarget, from: ComputerPoint, to: ComputerPoint, signal: AbortSignal): Promise<void>;
  waitFor(target: ComputerTarget, label: string, timeoutMs: number, signal: AbortSignal): Promise<ComputerSnapshot>;
  readClipboard(signal: AbortSignal): Promise<string>;
  close(): void;
}

export type ComputerUseProviderOption = { id: string; label: string; implemented: boolean };
export type ComputerUseAudit = {
  id: string; at: number; operation: string; app: string; status: string; thumbnail: string | null;
};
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
