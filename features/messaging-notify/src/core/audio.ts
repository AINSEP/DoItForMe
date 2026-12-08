import { z } from 'zod';
import { MAX_CHAT_PROMPT_LENGTH } from '@difm/contracts';
import { pluginAudioData, type AudioRequest, type AudioData, type AudioPreferences, type AudioSettings } from '@difm/contracts/audio';

const transcript = z.object({ text: z.string().trim().min(1).max(MAX_CHAT_PROMPT_LENGTH) });

export function validateAudioPreferences({ next, previous, available }: {
  next: AudioPreferences; previous: AudioPreferences; available: AudioSettings['providers'];
}) {
  const fields = [['microphone', 'transcribe'], ['voiceNotes', 'transcribe'], ['replies', 'synthesize']] as const;
  for (const [field, capability] of fields) {
    const id = next[field];
    if (id !== null && id !== previous[field] && !available.some((provider) =>
      provider.id === id && provider.enabled && provider[capability] && (field !== 'voiceNotes' || provider.kind === 'server'))) {
      throw new Error('Choose an enabled voice provider.');
    }
  }
}

export function bindAudioOperations({ settings, invoke }: {
  settings: {
    preferences: () => AudioPreferences; read: () => AudioSettings;
    save: (request: Extract<AudioRequest, { action: 'save' }>, signal: AbortSignal) => Promise<AudioSettings>;
  };
  invoke: (request: { id: string; capability: 'transcribe' | 'synthesize'; args: Record<string, unknown>; signal: AbortSignal }) => Promise<unknown>;
}) {
  const transcribe = async ({ provider, audio, signal }: { provider: string; audio: AudioData; signal: AbortSignal }) => {
    const result = await invoke({ id: provider, capability: 'transcribe', args: { audio }, signal });
    const parsed = transcript.safeParse(result);
    if (!parsed.success) throw new Error('The provider returned no usable transcript.');
    return parsed.data.text;
  };
  return {
    noteProvider: () => settings.preferences().voiceNotes,
    transcribeNote: async ({ provider, audio, signal }: { provider: string; audio: AudioData; signal: AbortSignal }) => {
      if (settings.preferences().voiceNotes !== provider) throw new Error('The voice-note provider changed.');
      const text = await transcribe({ provider, audio, signal });
      if (settings.preferences().voiceNotes !== provider) throw new Error('The voice-note provider changed.');
      return text;
    },
    request: async ({ request, signal }: { request: AudioRequest; signal: AbortSignal }) => {
      if (request.action === 'read') return settings.read();
      if (request.action === 'save') return settings.save(request, signal);
      const { microphone, replies, voice, speed } = settings.preferences();
      if (request.action === 'transcribe' && microphone === request.provider) return transcribe({ ...request, signal });
      if (request.action === 'synthesize' && replies === request.provider) {
        const result = await invoke({ id: request.provider, capability: 'synthesize', args: { text: request.text, voice, speed }, signal });
        const parsed = pluginAudioData.safeParse(result);
        if (!parsed.success) throw new Error('The provider returned no playable audio.');
        return parsed.data;
      }
      throw new Error('The selected voice provider changed.');
    },
  };
}
