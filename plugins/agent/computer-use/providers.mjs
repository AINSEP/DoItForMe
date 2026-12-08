import { createHash, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { openDriver } from './driver.mjs';
import { bindWebsiteLogin } from './website-login.mjs';

const features = ['screenshot', 'accessibility', 'listApps', 'listWindows', 'focusApp', 'click', 'doubleClick',
  'type', 'key', 'scroll', 'drag', 'waitFor', 'readClipboard'];
const capabilities = (enabled) => Object.fromEntries(features.map((feature) => [feature, enabled]));
const supportedDesktop = process.platform === 'darwin' || process.platform === 'win32';
const cuaCapabilities = { ...capabilities(supportedDesktop), key: process.platform === 'darwin', scroll: process.platform === 'darwin' };
const stubCapabilities = capabilities(false);
const short = (value, max = 220) => typeof value === 'string' ? value.slice(0, max) : '';
const opaqueId = (value) => createHash('sha256').update(value).digest('hex');
const validWindowId = (value) => (Number.isSafeInteger(value) && value > 0) || (typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value));
const sameWindow = (data, scope) => data.pid === scope.pid && String(data.window_id) === String(scope.window_id);

function createCua({ env, command }) {
  const mac = process.platform === 'darwin';
  const driver = openDriver({ env, command });
  const session = randomUUID();
  const call = (name, args, signal) => driver.call(name, { ...args, session }, signal);
  async function applications(signal) {
    const { data } = await call('list_apps', {}, signal);
    if (!Array.isArray(data.apps)) throw new Error('Cua Driver returned an invalid app inventory.');
    return data.apps.flatMap((app) => {
      if (!app || app.running !== true || !Number.isSafeInteger(app.pid) || app.pid < 1 ||
          app.pid === process.pid || typeof app.name !== 'string') return [];
      const identity = [app.bundle_id, app.launch_path].filter((value) => typeof value === 'string' && value.length);
      if (!identity.length) return [];
      const key = opaqueId(JSON.stringify([app.pid, ...identity]));
      return [{ id: key, name: short(app.name), identity: identity.join(' '), pid: app.pid }];
    });
  }
  async function windows(app, signal) {
    const record = (await applications(signal)).find(({ id }) => id === app);
    if (!record) throw new Error('The granted desktop app is unavailable. Refresh the app list and start a new session.');
    const { data } = await call('list_windows', { pid: record.pid, on_screen_only: true }, signal);
    if (!Array.isArray(data.windows)) throw new Error('Cua Driver returned an invalid window inventory.');
    return data.windows.filter((window) => window?.pid === record.pid && window.is_on_screen === true &&
      window.layer === 0 && !window.minimized && window.on_current_space !== false &&
      window.kind !== 'window_sharing_indicator' && validWindowId(window.window_id));
  }
  async function scope(target, signal) {
    const row = (await windows(target.app, signal)).find(({ window_id }) => String(window_id) === target.window);
    if (!row) throw new Error('The granted window is unavailable.');
    return { pid: row.pid, window_id: row.window_id };
  }
  async function windowState(target, options, signal) {
    const requested = await scope(target, signal);
    const result = await call('get_window_state', { ...requested, ...options }, signal);
    if (!sameWindow(result.data, requested)) throw new Error('The driver could not confirm the requested window.');
    return result;
  }
  async function snapshot(target, signal) {
    const { data } = await windowState(target, { include_screenshot: false, tree_format: 'elements', max_elements: 300,
      max_depth: 40, timeout_ms: 1800 }, signal);
    const rows = Array.isArray(data.elements) ? data.elements : [];
    const handles = new Map(rows.map((row) => [row?.element_index, row?.element_token]));
    const observations = Array.isArray(data.observations) ? data.observations : [];
    const elements = [...rows, ...observations].flatMap((row) => {
      if (!row || typeof row.role !== 'string') return [];
      const protectedField = row.is_password === true || /secure|password/i.test(short(row.subrole) + ' ' + row.role);
      const id = short(row.element_token, 128);
      return [{ id, parent: handles.get(row.parent_index), depth: Number.isSafeInteger(row.depth) ? row.depth : 0,
        role: short(row.role), label: short(row.title || row.label),
        description: [row.description, row.placeholder, row.subrole].map((value) => short(value, 110)).filter(Boolean).join(' '),
        value: protectedField ? undefined : short(row.value, 400), protected: protectedField,
        enabled: row.enabled === true, web: row.in_web_content === true || /^AXWebArea$/i.test(row.role),
        textEntry: !protectedField && (mac ? /^AXText(?:Field|Area)$/.test(row.role) : row.role === 'Edit' && row.is_password === false),
      }];
    });
    const walked = data.truncated === false && data.nodes_pending === 0 && data.observations_truncated !== true;
    return { title: short(data.window_title), elements,
      complete: !!data.snapshot_id && rows.length > 0 && !data.degraded_reason && (mac ? walked : data.elements_complete === true && walked) };
  }
  async function input(name, target, args, signal) {
    const requested = await scope(target, signal);
    await call(name, { ...requested, delivery_mode: 'background', ...args }, signal);
  }
  const element = (id) => ({ element_token: id });
  return {
    capabilities: cuaCapabilities,
    ...bindWebsiteLogin({ call, scope, snapshot, input }),
    async listApps(signal) {
      if (mac) {
        const { data } = await call('check_permissions', { prompt: false }, signal);
        if (data.accessibility !== true || data.screen_recording !== true) {
          throw new Error('Allow Cua Driver in Accessibility and Screen Recording in System Settings.');
        }
      }
      return applications(signal);
    },
    listWindows: async (app, signal) => (await windows(app, signal)).map((row) => ({ id: String(row.window_id), title: short(row.title) })),
    async screenshot(target, maxDimension, signal) {
      const { content } = await windowState(target, { include_accessibility_tree: false, include_screenshot: true,
        max_dimension: maxDimension, max_image_dimension: maxDimension, display_only: true }, signal);
      const image = content.find(({ type, mimeType }) => type === 'image' && (mimeType === 'image/png' || mimeType === 'image/jpeg'));
      if (!image || typeof image.data !== 'string') throw new Error('Window capture is unavailable. Check Screen Recording permissions.');
      return { mimeType: image.mimeType, data: image.data };
    },
    snapshot,
    async focusApp(target, signal) {
      await call('bring_to_front', await scope(target, signal), signal);
    },
    click: (target, id, signal) => input('click', target, element(id), signal),
    doubleClick: (target, id, signal) => input('double_click', target, element(id), signal),
    type: (target, id, text, signal) => input('type_text', target, { ...element(id), text }, signal),
    key: (target, id, key, signal) => input('press_key', target, { ...element(id), key }, signal),
    scroll: (target, id, direction, amount, signal) => input('scroll', target, { ...element(id), direction, amount }, signal),
    drag: (target, from, to, signal) => input('drag', target, { from_x: from.x, from_y: from.y, to_x: to.x, to_y: to.y }, signal),
    async waitFor(target, label, timeoutMs, signal) {
      const deadline = performance.now() + timeoutMs;
      const search = label.toLowerCase();
      do {
        const state = await snapshot(target, signal);
        if (state.elements.some((item) => item.label.toLowerCase().includes(search))) return state;
        await delay(200, undefined, { signal });
      } while (performance.now() < deadline);
      throw new Error('Timed out waiting for the accessibility label.');
    },
    async readClipboard(signal) {
      const { data } = await call('clipboard_read', { include_text: true }, signal);
      return short(data.text, 4000);
    },
    close: driver.close,
  };
}

function createUiTarsStub() {
  const unavailable = async () => { throw new Error('UI-TARS Desktop adapter is a placeholder. Select an installed provider.'); };
  return { capabilities: stubCapabilities, listApps: unavailable, listWindows: unavailable, screenshot: unavailable,
    snapshot: unavailable, focusApp: unavailable, click: unavailable, doubleClick: unavailable, type: unavailable,
    key: unavailable, scroll: unavailable, drag: unavailable, waitFor: unavailable, readClipboard: unavailable, close() {} };
}

export const providers = [
  { id: 'cua', label: 'Cua Driver', implemented: true, capabilities: cuaCapabilities, create: createCua },
  { id: 'ui-tars', label: 'UI-TARS Desktop (stub)', implemented: false, capabilities: stubCapabilities, create: createUiTarsStub },
];

export function driverEnv(env, driverPath) {
  const keys = new Set(['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LC_ALL', 'SYSTEMROOT', 'WINDIR',
    'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'TEMP', 'TMP', 'TMPDIR', 'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMDATA']);
  return { ...Object.fromEntries(Object.entries(env).filter(([key]) => keys.has(key.toUpperCase()) && key.toUpperCase() !== 'PATH')),
    PATH: driverPath ?? Object.entries(env).find(([key]) => key.toUpperCase() === 'PATH')?.[1] };
}

export function chooseProvider(entries, saved) {
  return entries.find(({ id }) => id === saved) ?? entries[0];
}
