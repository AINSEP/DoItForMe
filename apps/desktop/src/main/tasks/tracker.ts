import { maxTrackerBytes, trackerSource } from '@difm/contracts';
import { visibleItem } from '@difm/library-media/tools';
import type { CommandCaller } from '../commands/service.ts';
import type { DesktopLibrary } from '../composition/bridges/library-resources.ts';
import { workspaceFileGrants } from '../workspace-files.ts';

export { bindTrackerImport } from '../composition/bridges/tasks-persistence.ts';

export async function readTrackerFile({ library, files }: Pick<DesktopLibrary, 'library' | 'files'>, reference: string, caller: CommandCaller) {
  const chatId = caller.chatScope?.libraryChatId;
  if (!chatId) throw new Error('Supply Markdown, CSV, or an authorized Library reference from desktop chat.');
  const item = visibleItem({ library, reference, chatId, approved: workspaceFileGrants(caller.chatScope) });
  if (!item.size || item.size > maxTrackerBytes || !/^text\/(?:markdown|plain|csv)$/u.test(item.mime)) {
    throw new Error('Choose a Markdown or CSV tracker up to 1 MiB.');
  }
  const bytes = await files.read({ ...item, limit: item.size });
  return trackerSource(item.name, item.mime, new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}
