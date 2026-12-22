import { readFile } from 'node:fs/promises';
import { maxPackageBytes, pluginFamily } from '@difm/contracts';
import { CommandRefusal, jsonOutput } from '@difm/commands';
import { visibleItem } from '@difm/library-media/tools';
import { z } from 'zod';
import { command, type DesktopRegistry } from '../../commands/service.ts';
import { workspaceFileGrants } from '../../workspace-files.ts';
import type { PluginPackages } from './extensions-adapters.ts';
import type { DesktopLibrary } from './library-resources.ts';

const input = z.strictObject({ family: pluginFamily, reference: z.string().regex(/^LIB:[0-9a-f-]{36}$/u) });

/** The assistant cannot pick a file from disk, so it previews a package the user already put in Library. */
export function registerPluginFilePreview({ registry, packages, library }: {
  registry: DesktopRegistry; packages: PluginPackages; library: Pick<DesktopLibrary, 'library' | 'files'>;
}) {
  registry.register(command({ output: jsonOutput, id: 'plugin.previewFile', input, risk: 'local-reversible',
    description: 'Preview a plugin ZIP that is in Library, without installing it.\nUse when: the user shared or attached a plugin package and asks what is in it.\nDon\'t use when: looking for plugins to install by name — use plugin.search.\nArguments: family ("agent" or "regular") and reference (LIB:<id> of the ZIP).\nReturns: the plugin id, name, version and file names. File contents are left for the user to review.\nSide effects: none; installing stays with the user in Plugins.\nFails when: the file is not shared with this chat, too large, or not a plugin package.\nKeywords: preview plugin file, inspect plugin zip, package contents. Examples: "What is in this plugin zip?".',
    apply: async (request, caller) => {
      const item = visibleItem({ library: library.library, reference: request.reference, chatId: caller.scope,
        approved: workspaceFileGrants(caller.chatScope) });
      if (item.size > maxPackageBytes) throw new CommandRefusal('INPUT', 'This file is too large to be a plugin package.');
      await packages.ready;
      const bytes = new Uint8Array(await readFile(library.files.blobPath(item)));
      const { token: _token, files = [], ...preview } = await packages.preview({ family: request.family, bytes });
      return { ...preview, files: files.slice(0, 100).map(({ relativePath }) => relativePath), fileCount: files.length };
    } }));
}
