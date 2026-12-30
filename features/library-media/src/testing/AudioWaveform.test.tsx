import assert from 'node:assert/strict';
import { test } from 'node:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import type { useT } from '@jini-ai/ui';
import { AudioWaveform } from '../react/files/AudioWaveform.js';
import { decodePeaks } from '../react/files/audio-peaks.js';

const useFakeT = (() => (key: string) => key) as unknown as typeof useT;

test('the waveform draws from supplied bytes and never asks the player to fetch the media address', async () => {
  const dom = new JSDOM('<main></main>');
  const container = dom.window.document.querySelector('main')!;
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true,
    getComputedStyle: dom.window.getComputedStyle.bind(dom.window) });
  const audio: { current: HTMLAudioElement | null } = { current: dom.window.document.createElement('audio') };
  const created: Record<string, unknown>[] = [];
  const decoded: Uint8Array[] = [];
  const wave = { on: () => () => undefined, destroy: () => undefined };
  const loadWaveSurfer = async () => ({ default: { create: (options: Record<string, unknown>) => { created.push(options); return wave; } } }) as never;
  const loadPeaks = async (bytes: Uint8Array) => { decoded.push(bytes); return [[0.5]]; };
  const read = async () => new Uint8Array([7]);
  const root = createRoot(container);
  try {
    await act(async () => root.render(<AudioWaveform audio={audio} read={read} useTHook={useFakeT} loadWaveSurfer={loadWaveSurfer} loadPeaks={loadPeaks} />));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve)); });
    assert.deepEqual(decoded, [new Uint8Array([7])]);
    assert.deepEqual(created[0]?.peaks, [[0.5]]);
    assert.equal(created[0]?.media, audio.current);
    assert.equal('url' in created[0]!, false);
  } finally { await act(async () => root.unmount()); }
});

test('decoded audio is reduced to the loudest sample of each column and the decoder is closed', async () => {
  const samples = new Float32Array(4000);
  samples[1] = -0.75;
  samples[2] = 0.25;
  let closed = false;
  const peaks = await decodePeaks(new Uint8Array([1]), () => ({
    decodeAudioData: async () => ({ numberOfChannels: 1, getChannelData: () => samples }), close: async () => { closed = true; },
  }) as unknown as AudioContext);
  assert.equal(peaks[0]!.length, 2000);
  assert.equal(peaks[0]![0], -0.75);
  assert.equal(peaks[0]![1], 0.25);
  assert.equal(closed, true);
});
