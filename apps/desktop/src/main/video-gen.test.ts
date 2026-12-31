import assert from 'node:assert/strict';
import { it } from 'node:test';
import { VIDEO_MODELS } from '@jini-ai/integrations/media-providers/catalog';
import { deepInfraVideoRequest, videoModel } from '../../../../plugins/agent/video-gen/request.mts';

const input = {
  prompt: 'A paper boat',
  seconds: 1,
  resolution: '720p',
  aspectRatio: '16:9',
  seed: undefined,
  imageUrl: undefined,
};

it('keeps the DeepInfra endpoint, JSON fields, and one-second duration', () => {
  assert.ok(VIDEO_MODELS.some(({ id, provider }) => id === videoModel && provider === 'deepinfra'));
  const { endpoint, contentType, body } = deepInfraVideoRequest(input);
  assert.equal(endpoint, 'https://api.deepinfra.com/v1/openai/videos');
  assert.equal(contentType, 'application/json');
  assert.deepEqual(body, {
    model: 'PrunaAI/p-video', prompt: input.prompt, seconds: '1', size: '720p', aspect_ratio: '16:9',
  });
});

it('keeps the DeepInfra reference field, zero seed, custom ratio, and ten-second duration', () => {
  const imageUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const { body } = deepInfraVideoRequest({
    ...input, imageUrl, seed: 0, seconds: 10, resolution: '1080p', aspectRatio: '2:3',
  });
  assert.deepEqual(body, {
    model: 'PrunaAI/p-video', prompt: input.prompt, seconds: '10', size: '1080p', aspect_ratio: '2:3',
    seed: 0, image_url: imageUrl,
  });
});
