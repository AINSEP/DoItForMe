import { CommandRefusal, jsonOutput } from '@difm/commands';
import { z } from 'zod';
import { command, type DesktopCommands } from './service.ts';
import type { Downloads } from '../downloads.ts';

export function bindDownloadCommands({ registry, setDownloadReader }: DesktopCommands, downloads?: Downloads) {
  setDownloadReader(downloads?.latest);
  registry.register({
    ...command({ id: 'files.open_download_folder', risk: 'local-reversible', input: z.strictObject({ id: z.uuid().optional() }), output: jsonOutput,
      description: 'Open the operating system folder containing a recent completed desktop download.\nUse when: the user asks to show or open the folder where a recently downloaded file was saved on their computer.\nDon\'t use when: browsing a DIFM workspace folder or opening a Library file — use files.open instead; importing a local file into Library — use files.import instead.\nArguments: optional id (UUID of a recent download from the last 30 completed downloads); omit id to open the folder of the most recent completed download.\nReturns: boolean true when the OS file manager opened the folder.\nSide effects: opens the containing directory in the OS file manager (Finder/Explorer); does NOT modify, move, or delete files.\nFails when: id is not a valid UUID (INPUT), downloads are unavailable in browser mode (UNAVAILABLE or INPUT), no matching completed download exists (INPUT), or the folder could not be opened on disk (INPUT).\nKeywords: open downloads folder, reveal downloaded file, show download location. Example requests: "Open the folder where my file just downloaded"; "Show me my latest download in Finder".',
      apply: (input) => {
        if (!downloads) throw new CommandRefusal('INPUT', 'Opening Downloads is available in the desktop app.');
        return downloads.openFolder(input);
      },
    }),
    available: () => Boolean(downloads),
  });
}
