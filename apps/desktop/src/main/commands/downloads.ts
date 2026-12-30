import { CommandRefusal, jsonOutput } from '@difm/commands';
import { z } from 'zod';
import { command, type DesktopCommands } from './service.ts';
import type { Downloads } from '../downloads.ts';

export function bindDownloadCommands({ registry, setDownloadReader }: DesktopCommands, downloads?: Downloads) {
  setDownloadReader(downloads?.latest);
  registry.register({
    ...command({ id: 'files.open_download_folder', risk: 'local-reversible', input: z.strictObject({ id: z.uuid().optional() }), output: jsonOutput,
      description: 'Open the operating system folder containing a recent completed desktop download.\nUse when: the user asks to show or open the folder where a recently downloaded file was saved on their computer.\nDon\'t use when: browsing a Do It For Me workspace folder or opening a Library file — use files.open instead; importing a local file into Library — use files.import instead.\nArguments: optional id (UUID of a recent download from the last 30 completed downloads); omit id to open the folder of the most recent completed download.\nReturns: boolean true when the OS file manager opened the folder.\nSide effects: opens the containing directory in the OS file manager (Finder/Explorer); does NOT modify, move, or delete files.\nFails when: id is not a valid UUID (INPUT), downloads are unavailable in browser mode (UNAVAILABLE or INPUT), no matching completed download exists (INPUT), or the folder could not be opened on disk (INPUT).\nKeywords: open downloads folder, reveal downloaded file, show download location. Example requests: "Open the folder where my file just downloaded"; "Show me my latest download in Finder".',
      apply: (input) => {
        if (!downloads) throw new CommandRefusal('INPUT', 'Opening Downloads is available in the desktop app.');
        return downloads.openFolder(input);
      },
    }),
    available: () => Boolean(downloads),
  });
  registry.register({
    ...command({ id: 'files.list_downloads', risk: 'read', input: z.strictObject({ limit: z.number().int().min(1).max(50).optional() }), output: jsonOutput,
      description: 'List recent completed desktop downloads, newest first, including ones from before a restart.\nUse when: the user asks what was downloaded, or wants to use a file they downloaded or exported earlier.\nDon\'t use when: searching Library files — use library.search or files.search instead.\nArguments: optional limit (1 to 50, default 20).\nReturns: downloads, an array of receipts with id, name, type, size in bytes, downloadedAt, source (browser or export) and available (false when the file was moved, removed or changed size), plus note when a download is still being recorded. Add one to the Library with files.import and its receipt id.\nSide effects: none.\nFails when: downloads are unavailable in browser mode.\nKeywords: recent downloads, download history, downloaded file. Example requests: "What did I download today?"; "Add the PDF I just downloaded to my files".',
      apply: async ({ limit }) => {
        if (!downloads) throw new CommandRefusal('INPUT', 'Download history is available in the desktop app.');
        const complete = await downloads.receipts().recorded();
        const receipts = downloads.receipts().list(limit ?? 20);
        return complete ? { downloads: receipts }
          : { downloads: receipts, note: 'A download is still being recorded. List again shortly to include it.' };
      },
    }),
    available: () => Boolean(downloads),
  });
}
