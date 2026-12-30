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
    const mime = (item.mime.split(';', 1)[0] ?? '').trim().toLowerCase();
    const csvFile = /\.csv$/iu.test(item.name) &&
      ['application/csv', 'application/vnd.ms-excel', 'application/octet-stream'].includes(mime);
    if (!item.size || item.size > maxTrackerBytes || (!csvFile && !/^text\/(?:markdown|plain|csv)$/u.test(mime))) {
      throw new Error('Choose a Markdown or CSV tracker up to 1 MiB.');
    }
    const bytes = await read({ ...item, limit: item.size });
    return trackerSource(item.name, mime, new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  };
}
