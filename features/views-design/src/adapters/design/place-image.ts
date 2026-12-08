import type { z } from 'zod';
import type { designInputs } from '@difm/contracts';
import type { Caller } from '@difm/commands';
import type { ImageProcessor } from '../../core/ports.ts';
import { dataUrlBytes, downloadImage, prepareImage } from './images.ts';
import { placeItem } from '../../core/design/layout.ts';
import type { DesignStore } from './store.ts';

type Input = z.output<typeof designInputs.imagePlace>;

export type DesignImage<C extends Caller> = (caller: C, reference: string) => Promise<Uint8Array>;

async function sourceBytes<C extends Caller>({ input, caller, store, image }: {
  input: Input; caller: C; store: DesignStore; image: DesignImage<C>;
}) {
  const { source } = input;
  if ('reference' in source) return image(caller, source.reference);
  if ('url' in source) return downloadImage(source.url, caller.signal);
  if ('dataUrl' in source) return dataUrlBytes(source.dataUrl);
  const shot = store.media.thumbnail(input.boardId, source.screenId);
  if (!shot?.thumbnail) throw new Error('This screen has not been captured yet. Open the board, then try again.');
  return dataUrlBytes(shot.thumbnail);
}

function sourceLabel(input: Input) {
  const { source } = input;
  if (input.label) return input.label;
  if ('url' in source) return new URL(source.url).hostname;
  if ('screenId' in source) return 'Screen capture';
  return 'reference' in source ? 'Library image' : 'Uploaded image';
}

export async function placeImage<C extends Caller>({ store, image: read, images, input, caller }: { store: DesignStore; image: DesignImage<C>; images: ImageProcessor; input: Input; caller: C }) {
  const image = await prepareImage(images, await sourceBytes({ input, caller, store, image: read }));
  const assetId = store.media.addAsset(input.boardId, { label: sourceLabel(input), ...image });
  const width = input.width ?? Math.min(image.width, 480);
  const height = width * image.height / image.width;
  if (input.onBoard !== false) {
    const spot = input.position ?? placeItem(store.get(input.boardId), { width, height });
    store.addMarks(input.boardId, [{ id: crypto.randomUUID(), type: 'image', assetId, ...spot, width, height }]);
  }
  return { assetId, token: `asset:${assetId}`, width: image.width, height: image.height };
}
