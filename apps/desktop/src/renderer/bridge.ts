import type { ObservabilityFetch } from '@jini-ai/observability/client';
import type { StickyWindowBridge } from '@difm/contracts';
/** @file Typed access to the preload bridge. Missing (e.g. opened in a plain browser) is not an error. */
import { BRIDGE_GLOBAL, type DifmBridge } from '../contracts/bridge.ts';

import { viewRevisionChanged } from '@difm/contracts';
import { isAudioCancelled } from '@difm/contracts/audio';
import type { LibraryBridge } from '../contracts/library.ts';
import type { NotesBridge } from '../contracts/notes.ts';
import { passwordExportName } from '../contracts/downloads.ts';
import { createCommandPort } from './composition/typed-invoke.ts';

export function readBridge({ win }: { win: Window }): DifmBridge | undefined {
  return (win as Window & Partial<Record<typeof BRIDGE_GLOBAL, DifmBridge>>)[BRIDGE_GLOBAL];
}

export const observabilityFetch: ObservabilityFetch = async (path, init) => {
  const route = readBridge({ win: window })?.observability;
  if (!route) return fetch(path, init);
  const { status, body } = await route({ path, method: init.method, body: init.body });
  return new Response(body, { status, headers: { 'content-type': 'application/json' } });
};

export function browserObservabilityFetch(): typeof fetch {
  if (!readBridge({ win: window })?.observability) return fetch.bind(window);
  return (resource, init) => observabilityFetch(String(resource), {
    method: init?.method ?? 'POST', headers: Object.fromEntries(new Headers(init?.headers)),
    ...(typeof init?.body === 'string' ? { body: init.body } : {}),
  });
}

export const invoke = createCommandPort(async (call) => {
  const commands = readBridge({ win: window })?.commands;
  if (!commands) throw new Error('Workspace commands are unavailable.');
  return commands.invoke(call);
});

/** Browser File objects use the upload transport before the native import command runs. */
export function dropLibraryFiles(library: LibraryBridge, files: File[]) {
  return library.drop({ files });
}

/** Read legacy notes images that have no Library thumbnail. */
export function readLegacyNoteImage({ bridge, id }: { bridge: Pick<NotesBridge, 'image'>; id: string }) {
  return bridge.image({ id });
}

export function libraryViewActions(library: LibraryBridge) {
  return {
    run: library.request.bind(library) as LibraryBridge['request'],
    upload: (files: File[]) => dropLibraryFiles(library, files),
  };
}

export function vaultSecretActions(bridge: NonNullable<DifmBridge['secrets']>) {
  return { list: bridge.list, runCreate: bridge.create, runRotate: bridge.rotate, runDelete: bridge.delete,
    runSetRedact: async (input: { id: string; expectedRevision: number; on: boolean }) => { await invoke('secrets.set_redact_in_chat', input); } };
}

export function vaultKeyActions(bridge: DifmBridge | undefined) {
  const apiKeys = bridge?.apiKeys;
  return { apiKeys, openLink: bridge?.chat.openPublicLink, runOpen: apiKeys?.open };
}

export function vaultLoginActions(bridge: NonNullable<DifmBridge['logins']>) {
  return {
    run: bridge.request,
    onChanged: bridge.subscribe,
    copyText: (value: string) => navigator.clipboard.writeText(value),
    saveCsv: async () => {
      const { csv } = await bridge.request({ action: 'export' });
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = passwordExportName;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  };
}

/** Renderer adapter for Chat's non-command event and stream channels. */
export function bindChatDelivery(bridge: DifmBridge['chat']) {
  return {
    ipc: bridge.agUiIpc && {
      open: bridge.agUiIpc.start,
      close: bridge.agUiIpc.detach,
      listen: bridge.agUiIpc.onEvent,
    },
    readHttp: bridge.agUiHttp,
    cancel: bridge.stop,
    viewChanged: (revision: unknown) => window.dispatchEvent(new CustomEvent(viewRevisionChanged, { detail: revision })),
  };
}

/** The answer to a close or reload the page held to save. A browser tab has no host to answer. */
export function heldUnloadAnswer(win: Window) {
  const unload = readBridge({ win })?.unload;
  return unload && ((saved: boolean) => unload.settled({ saved }));
}

/** Memory's checked mutation channel projects onto the Memory command catalog in both hosts. */
export const bindMemoryMutation = (bridge: NonNullable<DifmBridge['memory']>) => (input: import('@difm/contracts').MemoryMutation) => bridge.mutate(input);

/** Keep legacy channel aliases at the host boundary. Each operation already reaches a checked command. */
export function bindExtensionActions(app: DifmBridge | undefined): import('@difm/extensions/react').ExtensionBridge | undefined {
  if (!app) return;
  const existing = extensionActions.get(app);
  if (existing) return existing;
  const { actionModes, computerUse, mcp, plugins, secrets, skills } = app;
  const bound: import('@difm/extensions/react').ExtensionBridge = {
    actionModes: actionModes && { run: actionModes.request, onChanged: actionModes.onChanged },
    computerUse: computerUse && { run: computerUse.request, onChanged: computerUse.onChanged },
    skills: skills && bindSkillReviewActions(skills),
    secrets: secrets && { list: secrets.list },
    mcp: mcp && { list: mcp.list, runAdd: mcp.add, runCheck: mcp.check, runCredential: mcp.credential,
      runGrant: mcp.grant, runRemove: mcp.remove,
      runSignIn: async (input: { id: string }) => { await invoke('integration.signIn', input); },
      runSearch: (input) => invoke('connector.search', input) },
    plugins: plugins && bindPackageActions(plugins),
  };
  extensionActions.set(app, bound);
  return bound;
}

const extensionActions = new WeakMap<DifmBridge, import('@difm/extensions/react').ExtensionBridge>();
function bindPackageActions(port: DifmBridge['plugins']): import('@difm/extensions/react').PackageActions {
  return {
    list: port.list, onChanged: port.onChanged, searchCatalog: port.searchCatalog, preview: port.preview, previewBundled: port.previewBundled,
    runSkillCatalog: port.skillCatalog, runImportSkill: port.importSkill, runEnableSkill: port.enableSkill,
    runLayers: port.layers, runSaveNotes: port.saveNotes, runSaveImprovement: port.saveImprovement, runRemoveImprovement: port.removeImprovement,
    runRemove: port.remove, runPurge: port.purge, runInstall: port.install, runToggle: port.toggle, runConnect: port.connect,
    runFile: port.file, runControlSettings: port.controlSettings,
  };
}

const skillActions = new WeakMap<NonNullable<DifmBridge['skills']>, import('@difm/extensions/react').SkillReviewActions>();
export function bindSkillReviewActions(port: NonNullable<DifmBridge['skills']>) {
  const existing = skillActions.get(port);
  if (existing) return existing;
  const bound = { run: port.request, onChanged: port.onChanged };
  skillActions.set(port, bound);
  return bound;
}

/** Schedule aliases use their checked action envelope and the shared registry in both hosts. */
export function requestSchedule<T>(bridge: import('@difm/contracts').SchedulesBridge, input: import('zod').input<typeof import('@difm/contracts').scheduleAction>) {
  return bridge.request<T>(input);
}

export function bindEventLinks(bridge: import('../contracts/event-links.ts').EventLinkDesktopBridge): import('@difm/tasks').EventLinksUiBridge {
  return {
    overview: () => bridge.request({ action: 'overview' }),
    create: (input) => bridge.request({ action: 'create', input }),
    change: (input) => bridge.request({ action: 'change', input }),
    event: (input) => bridge.request({ action: 'event', input }),
    reveal: bridge.reveal,
  };
}

/** The legacy picker uses a browser file input or the native dialog before dispatching pdf.pick. */
export function pickPdfFiles(pdf: DifmBridge['pdf']) {
  return pdf.import({});
}

export function deliverDownload(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

const trashActions = new WeakMap<NonNullable<DifmBridge['trash']>, import('@difm/admin/react').TrashControls>();

/** Legacy checked Trash aliases already reach the same registry as the assistant. */
export function trashControls(bridge: DifmBridge['trash']) {
  if (!bridge) return;
  const existing = trashActions.get(bridge);
  if (existing) return existing;
  const bound = { readItems: bridge.list, readRetention: bridge.retention, readAudit: bridge.audit,
    runRestore: bridge.restore, runPurge: bridge.purge, runEmpty: bridge.empty, runRetention: bridge.setRetention, onChanged: bridge.onChanged };
  trashActions.set(bridge, bound);
  return bound;
}

type BackupBridge = import('@difm/contracts').BackupBridge;
const backupsByBridge = new WeakMap<BackupBridge, import('@difm/admin/react').BackupControls>();

/** Keep picker/download aliases at the shared desktop and browser transport boundary. */
export function backupControls(bridge?: BackupBridge) {
  if (!bridge) return;
  const existing = backupsByBridge.get(bridge);
  if (existing) return existing;
  const bound = { readIndex: bridge.list, onChanged: bridge.onChanged, runCreate: bridge.create,
    runRestore: bridge.restore, runCancelRestore: bridge.cancelRestore, runDownload: bridge.download, runSchedule: bridge.schedule };
  backupsByBridge.set(bridge, bound);
  return bound;
}

const scans = new WeakMap<NonNullable<DifmBridge['setup']>, import('@difm/admin/react').SetupControls['setup']>();
const setupPlugins = new WeakMap<DifmBridge['plugins'], import('@difm/admin/react').SetupControls['plugins']>();

export function setupControls({ setup, plugins, openLink, apiKeys }: Pick<DifmBridge, 'plugins' | 'apiKeys'> &
  { setup: NonNullable<DifmBridge['setup']>; openLink: DifmBridge['chat']['openPublicLink'] }): import('@difm/admin/react').SetupControls {
  const engineActions = scans.get(setup) ?? { scanEngines: setup.engines, finishSetup: setup.complete };
  const packageActions = setupPlugins.get(plugins) ?? { list: plugins.list, runToggle: plugins.toggle };
  scans.set(setup, engineActions);
  setupPlugins.set(plugins, packageActions);
  return { plugins: packageActions, setup: engineActions, openLink, apiKeys };
}

/** Scoped transport for an auxiliary window with no access to the main shell bridge. */
export function readStickyWindow() {
  const bridge = (window as Window & { difmStickyWindow?: StickyWindowBridge }).difmStickyWindow;
  if (!bridge) return;
  return {
    read: bridge.read,
    onChanged: bridge.onChanged,
    save: (input: Parameters<StickyWindowBridge['edit']>[0]) => bridge.edit(input),
    unpin: () => bridge.close(),
  };
}

type FilesWire = NonNullable<DifmBridge['files']>;
function filesActions(port: FilesWire) {
  return { run: port.request, upload: port.drop, onChanged: port.onChanged };
}
const filesActionsByWire = new WeakMap<FilesWire, ReturnType<typeof filesActions>>();

/** Supply Files actions without giving a moved renderer slice the app transport. */
export function bindFilesActions(port: FilesWire) {
  const existing = filesActionsByWire.get(port);
  if (existing) return existing;
  const actions = filesActions(port);
  filesActionsByWire.set(port, actions);
  return actions;
}

type RecordingWire = NonNullable<DifmBridge['recording']>;
function meetingActions(port: RecordingWire) {
  return { run: port.request, capture: {
    request: port.request, renderer: port.renderer, onCapture: port.onCapture,
    onChanged: port.onChanged, onDisconnect: port.onDisconnect,
  } };
}
const meetingActionsByWire = new WeakMap<RecordingWire, ReturnType<typeof meetingActions>>();

/** Keep the capture attachment stable across shell renders and independent of chat controls. */
export function bindMeetingActions(port?: RecordingWire) {
  if (!port) return;
  const existing = meetingActionsByWire.get(port);
  if (existing) return existing;
  const actions = meetingActions(port);
  meetingActionsByWire.set(port, actions);
  return actions;
}

/** The preload and browser aliases already delegate to the same scoped chat commands. */
export function bindChatSelection(chat: DifmBridge['chat']): import('@difm/chat/react').SelectionActions {
  return { read: chat.readSelection, save: chat.saveSelection, onChanged: chat.onSelectionChanged };
}

export function bindSessionHistory(history: NonNullable<DifmBridge['chat']['history']>): import('@difm/chat/react').SessionHistory {
  return { list: history.list, load: history.load, onChanged: history.onChanged,
    start: history.create, changeTitle: history.rename, moveToTrash: history.remove };
}

export function bindVoicePreferences(audio: NonNullable<DifmBridge['audio']>) {
  return audio.save;
}

export const bindChatPluginExclusion = (chat?: DifmBridge['chat']) => chat?.excludeAgentPlugins;

export function openChatPublicLink(url: string) {
  const open = readBridge({ win: window })?.chat.openPublicLink;
  if (!open) return Promise.reject(new Error('Could not open this link.'));
  return open({ url });
}

export const bindApprovalDecision = (approvals: DifmBridge['chat']['approvals']) => approvals?.recordDecision;

export function bindSecretCardActions() {
  const bridge = readBridge({ win: window });
  return { answer: bridge?.secrets?.answer, status: bridge?.secrets?.cardStatus, openKeys: bridge?.apiKeys?.open };
}

export function bindChatAttachmentActions(files: import('@difm/contracts').ChatFilesBridge) {
  return { submitFiles: files.upload, resolve: files.resolve };
}

export function bindAudioTranscription(bridge: import('@difm/contracts/audio').AudioBridge, provider: string) {
  return async (audio: import('@difm/contracts/audio').AudioData) => {
    const reply = await bridge.transcribe({ provider, audio });
    return isAudioCancelled(reply) ? null : reply;
  };
}
