import { buildVideoRequest } from '@jini-ai/integrations/media-providers';

export const videoModel = 'PrunaAI/p-video';
const capability = {
  id: videoModel, apiModel: videoModel, mediaType: 'video', caps: [],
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
