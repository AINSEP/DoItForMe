import { maxTrackerBytes, trackerSource } from '@difm/contracts';

type TrackerFile = { name: string; mime: string; size: number };
type TrackerAccess = { chatId?: string; approved?: readonly string[] };

export function bindTrackerFile<T extends TrackerFile>({ find, read }: {
  find: (input: { reference: string; chatId: string; approved?: readonly string[] }) => T;
  read: (file: T & { limit: number }) => Promise<Uint8Array>;
}) {
  return async (reference: string, { chatId, approved }: TrackerAccess) => {
    if (!chatId) throw new Error('Supply Markdown, CSV, or an authorized Library reference from desktop chat.');
    const item = find({ reference, chatId, approved });
    if (!item.size || item.size > maxTrackerBytes || !/^text\/(?:markdown|plain|csv)$/u.test(item.mime)) {
      throw new Error('Choose a Markdown or CSV tracker up to 1 MiB.');
    }
    const bytes = await read({ ...item, limit: item.size });
    return trackerSource(item.name, item.mime, new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  };
}
