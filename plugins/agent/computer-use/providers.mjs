import { createCuaDriver, cuaProviderEntry } from '@jini-ai/computer-use/cua';

export { driver, driverEnv, install, supported } from '@jini-ai/computer-use/cua';

const createCua = ({ env, command }) => createCuaDriver({ env, command, clientName: 'Do It For Me Computer Use',
  unavailableMessage: 'Cua Driver is unavailable. Install it and add it to the app’s PATH.' });

const stubCapabilities = Object.fromEntries(Object.keys(cuaProviderEntry.capabilities).map((feature) => [feature, false]));

function createUiTarsStub() {
  const unavailable = async () => { throw new Error('UI-TARS Desktop adapter is a placeholder. Select an installed provider.'); };
  return { capabilities: stubCapabilities, listApps: unavailable, listWindows: unavailable, screenshot: unavailable,
    snapshot: unavailable, focusApp: unavailable, act: unavailable, readClipboard: unavailable, close() {} };
}

export const providers = [
  { ...cuaProviderEntry, create: createCua },
  { id: 'ui-tars', label: 'UI-TARS Desktop (stub)', implemented: false, capabilities: stubCapabilities, create: createUiTarsStub },
];

export function chooseProvider(entries, saved) {
  return entries.find(({ id }) => id === saved) ?? entries[0];
}
