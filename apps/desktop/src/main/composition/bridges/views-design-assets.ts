import { compileScreenCss } from '@difm/views-design/adapters';
import type { DesignPorts } from '@difm/views-design/tools';
import type { CommandCaller, DesktopCommands } from '../../commands/service.ts';
import { bindSlideAssets } from '../../slides/assets.ts';
import { workspaceFileGrants } from '../../workspace-files.ts';
import { imageProcessor } from './library-io.ts';
import type { DesktopLibrary } from './library-resources.ts';
import type { ServicePorts } from '../ports.ts';

export { compileScreenCss };

export function bindDesignAssets({ library, commands, diagnostics }: {
  library: DesktopLibrary; commands: DesktopCommands; diagnostics?: ServicePorts['diagnostics'];
}): Omit<DesignPorts<CommandCaller>, 'registry' | 'store' | 'waits'> {
  const assets = bindSlideAssets(library);
  return {
    images: imageProcessor,
    compileCss: (html, style) => compileScreenCss(html, style, diagnostics?.record),
    navigate: (caller, page) => {
      if (caller.chatScope) caller.chatScope.openPage?.(page);
      else commands.navigate({ page });
    },
    image: (caller, reference) => {
      if (caller.actor === 'agent') {
        const chatId = caller.chatScope?.libraryChatId;
        if (!chatId) throw new Error('Library images can be placed from an active chat.');
        assets.authorize(chatId, reference, 'image', workspaceFileGrants(caller.chatScope));
      }
      return assets.image(reference, 'thumbnail');
    },
    saveExport: ({ name, bytes }) => library.library.save({
      name, source: 'design-export', stage: ({ name: file }) => library.files.stageBytes({ name: file, bytes }),
    }),
  };
}
