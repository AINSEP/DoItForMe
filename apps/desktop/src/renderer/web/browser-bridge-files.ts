import { backupChannels, maxBackupBytes, type BackupBridge } from '../../contracts/workspace-backup.ts';
import type { DifmBridge } from '../../contracts/bridge.ts';
import { LIBRARY_CHANNELS, type LibraryCommand, type LibraryReplies } from '../../contracts/library.ts';
import { NOTES_CHANNELS } from '../../contracts/notes.ts';
import { PDF_SIGNING_CHANNELS } from '../../contracts/pdf-signing.ts';
import { PDF_CHANNELS } from '../../contracts/pdf.ts';
import type { BrowserTransport } from './browser-rpc.ts';
import { chooseFiles } from './browser-files.ts';

export function buildLibraryBridge({ call, subscribe }: BrowserTransport): DifmBridge['library'] {
  const drop: DifmBridge['library']['drop'] = ({ files, taskId }) => {
    if (!files.length || files.length > 20) return Promise.reject(new Error('Choose up to 20 local files at a time.'));
    return call({ channel: LIBRARY_CHANNELS.drop, input: { taskId }, files });
  };
  let video: string | undefined;
  const request = async <C extends LibraryCommand>(input: C): Promise<LibraryReplies[C['type']]> => {
    if (input.type === 'pick') {
      const files = await chooseFiles({ multiple: true });
      return (files.length ? await drop({ files, ...(input.taskId ? { taskId: input.taskId } : {}) }) : { imported: 0, failed: [] }) as LibraryReplies[C['type']];
    }
    if (input.type === 'play') {
      const blob = await call<Blob>({ channel: LIBRARY_CHANNELS.request, input, video: true });
      if (video) URL.revokeObjectURL(video);
      video = URL.createObjectURL(blob);
      return video as LibraryReplies[C['type']];
    }
    return call({ channel: LIBRARY_CHANNELS.request, input });
  };
  return { request, drop, onChanged: ({ listener }) => subscribe({ channel: LIBRARY_CHANNELS.changed, listener }) };
}

export function buildNotesBridge({ call, subscribe }: BrowserTransport): DifmBridge['notes'] {
  return {
    search: (input) => call({ channel: NOTES_CHANNELS.search, input }),
    get: (input) => call({ channel: NOTES_CHANNELS.get, input }),
    mutate: (input) => call({ channel: NOTES_CHANNELS.mutate, input }),
    links: (input) => call({ channel: NOTES_CHANNELS.links, input }),
    backlinks: (input) => call({ channel: NOTES_CHANNELS.backlinks, input }),
    listLibrary: (input) => call({ channel: NOTES_CHANNELS.library, input }),
    getDocument: (input) => call({ channel: NOTES_CHANNELS.getDocument, input }),
    deleteDocument: (input) => call({ channel: NOTES_CHANNELS.deleteDocument, input }),
    importFile: async () => {
      const files = await chooseFiles({ accept: '.txt,.md,.vtt,.srt,.doc,.docx,.png,.jpg,.jpeg,.webp,.gif' });
      return files.length ? call({ channel: NOTES_CHANNELS.import, files }) : null;
    },
    preview: (input) => call({ channel: NOTES_CHANNELS.preview, input }),
    image: (input) => call({ channel: NOTES_CHANNELS.image, input }),
    editTaskDraft: (input) => call({ channel: NOTES_CHANNELS.editTaskDraft, input }),
    inspectReview: (input) => call({ channel: NOTES_CHANNELS.inspect, input }),
    listReview: (input) => call({ channel: NOTES_CHANNELS.review, input }),
    decide: (input) => call({ channel: NOTES_CHANNELS.decide, input }),
    onChanged: ({ listener }) => subscribe({ channel: NOTES_CHANNELS.changed, listener }),
  };
}

export function buildPdfBridge({ call, subscribe }: BrowserTransport): DifmBridge['pdf'] {
  return {
    signing: {
      state: (input) => call({ channel: PDF_SIGNING_CHANNELS.state, input }),
      detect: (input) => call({ channel: PDF_SIGNING_CHANNELS.detect, input }),
      update: (input) => call({ channel: PDF_SIGNING_CHANNELS.update, input }),
      adopt: (input) => call({ channel: PDF_SIGNING_CHANNELS.adopt, input }),
      finish: (input) => call({ channel: PDF_SIGNING_CHANNELS.finish, input }),
    },
    list: (input) => call({ channel: PDF_CHANNELS.list, input }),
    onChanged: ({ listener }) => subscribe({ channel: PDF_CHANNELS.changed, listener }),
    import: async (input) => {
      const files = await chooseFiles({ accept: '.pdf,application/pdf', multiple: true });
      return files.length ? call({ channel: PDF_CHANNELS.import, input, files }) : [];
    },
    read: (input) => call({ channel: PDF_CHANNELS.read, input }),
    open: (input) => call({ channel: PDF_CHANNELS.open, input }),
    find: (input) => call({ channel: PDF_CHANNELS.find, input }),
    view: (input) => call({ channel: PDF_CHANNELS.view, input }),
    viewState: (input) => call({ channel: PDF_CHANNELS.viewState, input }),
    onViewChanged: ({ listener }) => subscribe({ channel: PDF_CHANNELS.viewChanged, listener }),
    startSigning: (input) => call({ channel: PDF_CHANNELS.startSigning, input }),
    share: (input) => call({ channel: PDF_CHANNELS.share, input }),
    rename: (input) => call({ channel: PDF_CHANNELS.rename, input }),
    preview: (input) => call({ channel: PDF_CHANNELS.preview, input }),
    save: (input) => call({ channel: PDF_CHANNELS.save, input }),
    loadAsset: (input) => call({ channel: PDF_CHANNELS.loadAsset, input }),
  };
}

export function buildBackupBridge({ call, subscribe }: BrowserTransport): BackupBridge {
  return {
    list: () => call({ channel: backupChannels.list }),
    create: (input) => call({ channel: backupChannels.create, input }),
    schedule: (input) => call({ channel: backupChannels.schedule, input }),
    download: (input) => call({ channel: backupChannels.download, input }),
    restore: async (input) => {
      if (input.id) return call({ channel: backupChannels.restore, input });
      const files = await chooseFiles({ accept: '.difmbackup' });
      if (!files.length) return false;
      if (files.some(({ size }) => size > maxBackupBytes)) throw new Error('Choose a workspace backup file up to 32 GiB.');
      return call({ channel: backupChannels.restore, input, files });
    },
    cancelRestore: () => call({ channel: backupChannels.cancelRestore }),
    onChanged: ({ listener }) => subscribe({ channel: backupChannels.changed, listener }),
  };
}
