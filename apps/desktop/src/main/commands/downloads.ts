import { CommandRefusal, jsonOutput } from '@difm/commands';
import { z } from 'zod';
import { command, type DesktopCommands } from './service.ts';
import type { Downloads } from '../downloads.ts';

export function bindDownloadCommands({ registry, setDownloadReader }: DesktopCommands, downloads?: Downloads) {
  setDownloadReader(downloads?.latest);
  registry.register({
    ...command({ id: 'files.open_download_folder', risk: 'local-reversible', input: z.strictObject({ id: z.uuid().optional() }), output: jsonOutput,
      description: 'Open the folder of the latest completed desktop download. Pass no arguments for the most recent download.',
      apply: (input) => {
        if (!downloads) throw new CommandRefusal('INPUT', 'Opening Downloads is available in the desktop app.');
        return downloads.openFolder(input);
      },
    }),
    available: () => Boolean(downloads),
  });
}
