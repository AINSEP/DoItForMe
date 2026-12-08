import { z } from 'zod';
import { pluginId } from './plugin-id.ts';
import { secretId } from './secrets.ts';

export const audioChannels = { request: 'difm:audio:request', changed: 'difm:audio:changed' } as const;
export const maxAudioBytes = 2 * 1024 * 1024;
export const maxEncodedAudio = Math.ceil(maxAudioBytes / 3) * 4;
export const maxSpeechText = 3000;
const pluginChunkSize = 32 * 1024;
export { audioMime } from './audio-mime.ts';
import { audioMime } from './audio-mime.ts';
export const audioData = z.strictObject({
  mime: audioMime,
  base64: z.string().min(4).max(maxEncodedAudio).regex(/^[A-Za-z0-9+/]+={0,2}$/u)
    .refine((value) => value.length % 4 === 0 && value.length * 3 / 4 - (value.endsWith('==') ? 2 : Number(value.endsWith('='))) <= maxAudioBytes),
});

// Keep individual MCP result strings small for credential scrubbing in the stdio transport.
export const pluginAudioData = z.strictObject({
  mime: audioMime,
  chunks: z.array(z.string().min(4).max(pluginChunkSize)).min(1).max(Math.ceil(maxEncodedAudio / pluginChunkSize)),
}).transform(({ mime, chunks }) => ({ mime, base64: chunks.join('') })).pipe(audioData);

const voiceId = z.string().trim().max(160);
export { audioVoice } from './audio-voice.ts';
import { audioVoice } from './audio-voice.ts';
export const audioPreferences = z.strictObject({
  microphone: pluginId.nullable(),
  replies: pluginId.nullable(),
  voiceNotes: pluginId.nullable(),
  voice: voiceId,
  speed: z.number().min(0.5).max(2),
});
const providerRequest = { provider: pluginId };

export const audioRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('read') }),
  z.strictObject({
    action: z.literal('save'), preferences: audioPreferences,
    credentials: z.record(pluginId, secretId.nullable()).refine((entries) => Object.keys(entries).length <= 32),
  }),
  z.strictObject({ action: z.literal('transcribe'), ...providerRequest, audio: audioData }),
  z.strictObject({ action: z.literal('synthesize'), ...providerRequest, text: z.string().trim().min(1).max(maxSpeechText) }),
]);

export type AudioData = z.infer<typeof audioData>;
export type AudioVoice = z.infer<typeof audioVoice>;
export type AudioPreferences = z.infer<typeof audioPreferences>;
export type AudioRequest = z.infer<typeof audioRequest>;
type Request<Action extends AudioRequest['action']> = Omit<Extract<AudioRequest, { action: Action }>, 'action'>;

export type AudioProvider = {
  id: string;
  name: string;
  kind: 'browser' | 'server';
  enabled: boolean;
  transcribe: boolean;
  synthesize: boolean;
  voices?: AudioVoice[];
  credentialLabel?: string;
  credentialId?: string;
};

export type AudioSettings = { preferences: AudioPreferences; providers: AudioProvider[] };

/** The tagged reply makes the old shutdown convention explicit. The previous contract read as follows. */

// A null reply means the host cancelled the request because the window or app is closing.

export const audioCancelled = { status: 'cancelled', code: 'DIFM_CANCELLED' } as const;
type AudioReply<T> = T | typeof audioCancelled;
export function isAudioCancelled(reply: AudioReply<AudioSettings | AudioData | string>): reply is typeof audioCancelled {
  return typeof reply === 'object' && 'status' in reply && reply.status === audioCancelled.status && reply.code === audioCancelled.code;
}

export interface AudioBridge {
  read(): Promise<AudioReply<AudioSettings>>;
  save(input: Request<'save'>): Promise<AudioReply<AudioSettings>>;
  transcribe(input: Request<'transcribe'>): Promise<AudioReply<string>>;
  synthesize(input: Request<'synthesize'>): Promise<AudioReply<AudioData>>;
  onChanged(input: { listener: () => void }): () => void;
}
