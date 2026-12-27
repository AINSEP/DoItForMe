import { setTimeout as delay } from 'node:timers/promises';
import type { ActiveChatApproval } from '@difm/contracts';
import { CommandRefusal } from '@difm/commands';
import type { ComputerElement, ComputerProviderApp, ComputerSnapshot, ComputerTarget, ComputerUseCapabilities, ComputerUseDriver } from '@difm/contracts';
import { computerThumbnail, validateComputerImage, type ComputerAction, type ComputerAuditPort } from '@jini-ai/computer-use';
import { requiresComputerHandoff, targetElement } from '../../core/computer-use/policy.ts';
import { computerTools, type ComputerTool } from '../../core/computer-use/tools.ts';

export type ComputerControls = {
  hotkey: string;
  show(input: { stop: () => void }): Promise<() => void>;
  approveClipboard(signal: AbortSignal, ask?: ActiveChatApproval): Promise<boolean>;
};

export type ComputerSession = {
  controller: AbortController; provider: ComputerUseDriver; apps: Map<string, ComputerProviderApp>;
  snapshots: Map<string, ComputerSnapshot>; closeBanner?: () => void;
};

type CallState = {
  session: ComputerSession; signal: AbortSignal; capture: (target: ComputerTarget) => Promise<void>;
  handoff: (reason: string) => never; dispatched: () => void; approveClipboard: ComputerControls['approveClipboard'];
};

const capabilityFor: Partial<Record<ComputerTool, keyof ComputerUseCapabilities>> = {
  list_apps: 'listApps', list_windows: 'listWindows', screenshot: 'screenshot', snapshot: 'accessibility',
  focus_app: 'focusApp', click: 'click', double_click: 'doubleClick', type: 'type', key: 'key',
  scroll: 'scroll', drag: 'drag', wait_for: 'waitFor', read_clipboard: 'readClipboard',
};

export const appSummary = ({ id, name }: ComputerProviderApp) => ({ id, name });
const windowKey = ({ app, window }: ComputerTarget) => app + '/' + window;

function remember(session: ComputerSession, target: ComputerTarget, snapshot: ComputerSnapshot) {
  const key = windowKey(target);
  session.snapshots.delete(key);
  session.snapshots.set(key, snapshot);
  if (session.snapshots.size > 12) session.snapshots.delete(session.snapshots.keys().next().value!);
  return { title: snapshot.title, complete: snapshot.complete, elements: snapshot.elements.slice(0, 300).map(({ id, parent, depth, role, label, description, value }) =>
    ({ ...(id ? { id } : {}), parent, depth, role, label, description, value })) };
}

async function inspect({ session, signal, handoff }: CallState, target: ComputerTarget) {
  const snapshot = await session.provider.snapshot(target, signal);
  signal.throwIfAborted();
  if (requiresComputerHandoff(snapshot)) handoff('A protected screen was detected.');
  return snapshot;
}

function sameElement(prior: ComputerElement | undefined, current: ComputerElement | undefined) {
  if (!prior || !current) return false;
  return Boolean(current.id) && prior.depth === current.depth && prior.role === current.role &&
    prior.label === current.label && prior.description === current.description;
}

async function guardedElement(state: CallState, operation: ComputerTool, target: ComputerTarget, element: string) {
  const { session, handoff } = state;
  const previous = session.snapshots.get(windowKey(target));
  session.snapshots.delete(windowKey(target));
  const index = previous?.elements.findIndex(({ id }) => id === element) ?? -1;
  const prior = previous?.elements[index];
  const current = await inspect(state, target);
  const node = current.elements[index];
  if (!node || !sameElement(prior, node) || previous?.title !== current.title) {
    throw new Error('The target changed. Read the window snapshot again.');
  }
  const app = session.apps.get(target.app)!;
  const verified = targetElement({ snapshot: current, id: node.id, operation, app });
  if (!verified) return handoff('The host could not establish that this control is safe.');
  await state.capture(target);
  state.signal.throwIfAborted();
  return verified.id;
}

// Jini's own wait ends control when a protected screen shows on any poll. This app checks the screen it returns.
async function waitForLabel(driver: ComputerUseDriver, target: ComputerTarget, label: string, timeoutMs: number, signal: AbortSignal) {
  const deadline = performance.now() + timeoutMs;
  const search = label.toLowerCase();
  do {
    const snapshot = await driver.snapshot(target, signal);
    if (snapshot.elements.some((item) => item.label.toLowerCase().includes(search))) return snapshot;
    await delay(200, undefined, { signal });
  } while (performance.now() < deadline);
  throw new Error('Timed out waiting for the accessibility label.');
}

type WindowRead = 'snapshot' | 'screenshot' | 'focus_app' | 'read_clipboard' | 'wait_for';

async function runWindowRead(state: CallState, operation: WindowRead, raw: unknown, target: ComputerTarget) {
  const { session, signal, capture, handoff } = state;
  const { provider } = session;
  const args = computerTools[operation].input.parse(raw);
  const snapshot = await inspect(state, target);
  if (operation === 'snapshot') {
    await capture(target);
    return remember(session, target, snapshot);
  }
  if (operation === 'wait_for') {
    const { label, timeoutMs } = computerTools.wait_for.input.parse(args);
    const result = await waitForLabel(provider, target, label, timeoutMs, signal);
    signal.throwIfAborted();
    if (requiresComputerHandoff(result)) return handoff('A protected screen was detected.');
    await capture(target);
    return remember(session, target, result);
  }
  if (!snapshot.complete) return handoff('The accessibility snapshot is incomplete. Continue in the app manually.');
  if (operation === 'read_clipboard') {
    if (!await state.approveClipboard(signal)) throw new Error('Clipboard access was declined.');
    await inspect(state, target);
  }
  await capture(target);
  signal.throwIfAborted();
  if (operation === 'focus_app') {
    state.dispatched();
    await provider.focusApp(target, signal);
    return { status: 'focused' };
  }
  if (operation === 'read_clipboard') return { text: await provider.readClipboard(signal) };
  const image = validateComputerImage(await provider.screenshot(target, 700, signal), 1_200_000);
  return { content: [{ type: 'image', ...image }] };
}

async function observeWindow(state: CallState, raw: unknown, target: ComputerTarget) {
  const { session, signal } = state;
  const login = await session.provider.loginView?.(target, session.apps.get(target.app)!.identity, signal);
  return login ?? runWindowRead(state, 'snapshot', raw, target);
}

type ElementAction = 'click' | 'double_click' | 'type' | 'key' | 'scroll';

function elementAction(operation: ElementAction, args: unknown, id: string): ComputerAction {
  const target = { kind: 'element' as const, id };
  switch (operation) {
    case 'click':
    case 'double_click': return { kind: operation, target };
    case 'type': return { kind: 'type', target, text: computerTools.type.input.parse(args).text };
    case 'key': return { kind: 'key', target, key: computerTools.key.input.parse(args).key };
    case 'scroll': {
      const { direction, amount } = computerTools.scroll.input.parse(args);
      return { kind: 'scroll', target, direction, amount };
    }
  }
}

async function runElementAction(state: CallState, operation: ElementAction, raw: unknown, target: ComputerTarget) {
  const { session: { provider }, signal } = state;
  const args = computerTools[operation].input.parse(raw);
  const element = await guardedElement(state, operation, target, args.element);
  state.dispatched();
  await provider.act(target, elementAction(operation, args, element), signal);
  return { status: 'performed' };
}

async function dispatchWindowTool(state: CallState, operation: Exclude<ComputerTool, 'capabilities' | 'list_apps' | 'list_windows'>, raw: unknown, target: ComputerTarget) {
  switch (operation) {
    case 'propose_handoff': {
      const { reason } = computerTools.propose_handoff.input.parse(raw);
      return state.handoff(`Finish this step manually (${reason}).`);
    }
    case 'drag':
      computerTools.drag.input.parse(raw);
      return state.handoff('Perform the drag manually. The host cannot verify what a coordinate drag will activate.');
    case 'snapshot': return observeWindow(state, raw, target);
    case 'screenshot':
    case 'focus_app':
    case 'read_clipboard':
    case 'wait_for': return runWindowRead(state, operation, raw, target);
    default: return runElementAction(state, operation, raw, target);
  }
}

async function dispatchComputerTool(state: CallState, operation: Exclude<ComputerTool, 'capabilities'>, raw: unknown) {
  const { session, signal } = state;
  const provider = session.provider;
  const capability = capabilityFor[operation];
  if (capability && !provider.capabilities[capability] && operation !== 'drag') {
    throw new Error('The selected provider does not support this operation.');
  }
  if (operation === 'list_apps') {
    computerTools.list_apps.input.parse(raw);
    const available = new Set((await provider.listApps(signal)).map(({ id }) => id));
    return { apps: [...session.apps.values()].filter(({ id }) => available.has(id)).map(appSummary) };
  }
  const { app } = computerTools.list_windows.input.parse({ app: (raw as { app?: unknown } | null)?.app });
  if (!session.apps.has(app)) throw new Error('This app has no grant in the current control session.');
  if (operation === 'list_windows') {
    computerTools.list_windows.input.parse(raw);
    const windows = await provider.listWindows(app, signal);
    return { windows: windows.map(({ id, title }) => ({ id, title: requiresComputerHandoff({ title, complete: false, elements: [] }) ? 'Protected window' : title })) };
  }
  const target = computerTools.snapshot.input.parse({ app, window: (raw as { window?: unknown } | null)?.window });
  return dispatchWindowTool(state, operation, raw, target);
}

function requestedAppName(session: ComputerSession | undefined, raw: unknown) {
  const app = (raw as { app?: unknown } | null)?.app;
  return typeof app === 'string' ? session?.apps.get(app)?.name ?? '' : '';
}

export function bindComputerCall({ sessionOf, assertEnabled, stop, audit, controls, changed }: {
  sessionOf: () => ComputerSession | undefined; assertEnabled: () => void; stop: (notice: string) => void;
  audit: ComputerAuditPort; controls?: ComputerControls; changed: () => void;
}) {
  let busy = false;
  return async (operation: Exclude<ComputerTool, 'capabilities'>, raw: unknown, callerSignal: AbortSignal, ask?: ActiveChatApproval) => {
    const session = sessionOf();
    const id = audit.start(operation, requestedAppName(session, raw));
    let thumbnail: string | null = null;
    let status = 'refused';
    let locked = false;
    try {
      assertEnabled();
      if (!session || !controls) throw new CommandRefusal('HUMAN_REQUIRED');
      if (busy) throw new Error('One computer operation is already in progress.');
      locked = busy = true;
      const signal = AbortSignal.any([callerSignal, session.controller.signal]);
      signal.throwIfAborted();
      const result = await dispatchComputerTool({
        session, signal, approveClipboard: (lifetime) => controls.approveClipboard(lifetime, ask),
        dispatched: () => { status = 'unverified'; audit.finish(id, status, thumbnail); },
        handoff: (reason) => {
          status = 'handoff';
          stop(reason);
          throw new Error(reason + ' Computer control has stopped.');
        },
        capture: async (target) => {
          try {
            thumbnail = computerThumbnail(await session.provider.screenshot(target, 200, signal));
            audit.finish(id, 'started', thumbnail);
          } catch (error) {
            if (!computerTools[operation].read || operation === 'read_clipboard' || operation === 'screenshot') throw error;
          }
        },
      }, operation, raw);
      signal.throwIfAborted();
      status = 'completed';
      return result;
    } catch (error) {
      if (status === 'unverified' && sessionOf() === session) stop('The last input could not be verified. Check the target app before starting again.');
      throw error;
    } finally {
      if (locked) busy = false;
      audit.finish(id, status, thumbnail);
      changed();
    }
  };
}
