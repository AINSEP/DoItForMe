import { createMediaRecorderVoiceSource } from '@jini-ai/voice/browser';
import type { EncodedAudioTranscriptionRequest } from '@jini-ai/voice';
import { audioMime, maxAudioBytes, type AudioData } from '../../contracts/audio.ts';

function encodeBytes(bytes: Uint8Array) {
  let binary = '';
  const chunkSize = 8192;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

export function createChatRecordingSource(transcribe: (audio: AudioData) => Promise<string | null>) {
  return createMediaRecorderVoiceSource({
    async transcribe({ bytes, mimeType }: EncodedAudioTranscriptionRequest) {
      const mime = audioMime.safeParse(mimeType.split(';', 1)[0]?.toLowerCase());
      if (!mime.success || !bytes.length || bytes.length > maxAudioBytes) {
        throw new Error('This recording format or size is unsupported. Record a shorter clip.');
      }
      const start = performance.now();
      const text = await transcribe({ mime: mime.data, base64: encodeBytes(bytes) });
      if (text !== null && !text.trim()) throw new Error('No speech was detected.');
      return { text: text?.trim() ?? '', elapsedMs: performance.now() - start };
    },
  }, { maxBytes: maxAudioBytes, maxDurationMs: 60_000 });
}
