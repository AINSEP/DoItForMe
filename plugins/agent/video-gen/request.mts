import { buildVideoRequest } from '@jini-ai/integrations/media-providers';

import { VIDEO_MODELS } from '@jini-ai/integrations/media-providers/catalog';

const listed = VIDEO_MODELS.find(({ provider, caps, videoLengthRange }) =>
  provider === 'deepinfra' && caps.includes('t2v') && caps.includes('i2v')
  && videoLengthRange?.[0] === 1 && videoLengthRange[1] === 10);
if (!listed) throw new Error('No compatible video model is listed.');
export const videoModel = listed.id;
const capability = {
  id: videoModel, apiModel: videoModel, mediaType: 'video', caps: listed.caps,
  supportedDurations: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
  allowedPassthroughParameters: ['aspect_ratio', 'image_url'],
} as const;

export function deepInfraVideoRequest({ prompt, seconds, resolution, aspectRatio, seed, imageUrl }: {
  prompt: string;
  seconds: number;
  resolution: string;
  aspectRatio: string;
  seed: number | undefined;
  imageUrl: string | undefined;
}) {
  const { body, contentType, pathSuffix } = buildVideoRequest({ cap: capability, input: {
    prompt, durationSeconds: seconds, size: resolution, seed,
    passthrough: { aspect_ratio: aspectRatio, image_url: imageUrl },
  } });
  return { body, contentType, endpoint: 'https://api.deepinfra.com/v1/openai' + pathSuffix };
}
