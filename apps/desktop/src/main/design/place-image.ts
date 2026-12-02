import type { z } from 'zod';
import type { designInputs, DesignScreen } from '../../contracts/design.ts';
import type { CommandCaller } from '../commands/service.ts';
import type { SlideAssets } from '../slides/assets.ts';
import { dataUrlBytes, downloadImage, prepareImage } from './images.ts';
import type { DesignStore } from './store.ts';

type Input = z.output<typeof designInputs.imagePlace>;

async function sourceBytes({ input, caller, store, assets }: { input: Input; caller: CommandCaller; store: DesignStore; assets: SlideAssets }) {
  const { source } = input;
  if ('reference' in source) {
    if (caller.actor === 'agent') {
      const chatId = caller.chatScope?.libraryChatId;
      if (!chatId) throw new Error('Library images can be placed from an active chat.');
      assets.authorize(chatId, source.reference, 'image', caller.chatScope?.approvedFileIds);
    }
    return assets.image(source.reference);
  }
  if ('url' in source) return downloadImage(source.url, caller.signal);
  if ('dataUrl' in source) return dataUrlBytes(source.dataUrl);
  const shot = store.media.thumbnail(input.boardId, source.screenId);
  if (!shot?.thumbnail) throw new Error('This screen has not been captured yet. Open the board, then try again.');
  return dataUrlBytes(shot.thumbnail);
}

function freeSpot(screens: readonly DesignScreen[]) {
  if (!screens.length) return { x: 0, y: 0 };
  return { x: Math.min(...screens.map(({ x }) => x)), y: Math.max(...screens.map(({ y, height }) => y + height)) + 200 };
}

function sourceLabel(input: Input) {
  const { source } = input;
  if (input.label) return input.label;
  if ('url' in source) return new URL(source.url).hostname;
  if ('screenId' in source) return 'Screen capture';
  return 'reference' in source ? 'Library image' : 'Uploaded image';
}

export async function placeImage({ store, assets, input, caller }: { store: DesignStore; assets: SlideAssets; input: Input; caller: CommandCaller }) {
  const image = await prepareImage(await sourceBytes({ input, caller, store, assets }));
  const assetId = store.media.addAsset(input.boardId, { label: sourceLabel(input), ...image });
  const width = input.width ?? Math.min(image.width, 480);
  const height = width * image.height / image.width;
  if (input.onBoard !== false) {
    const spot = input.position ?? freeSpot(store.listScreens(input.boardId));
    store.addMarks(input.boardId, [{ id: crypto.randomUUID(), type: 'image', assetId, ...spot, width, height }]);
  }
  return { assetId, token: `asset:${assetId}`, width: image.width, height: image.height };
}
