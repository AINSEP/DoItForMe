import { isAudioCancelled, maxSpeechText, type AudioBridge, type AudioData } from '../../contracts/audio.ts';

function clipUrl({ mime, base64 }: AudioData) {
  const data = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
  return URL.createObjectURL(new Blob([data], { type: mime }));
}

function playClip({ player, clip, signal, onBlocked }: {
  player: HTMLAudioElement; clip: AudioData; signal: AbortSignal; onBlocked: (resume: () => void) => void;
}) {
  signal.throwIfAborted();
  const url = clipUrl(clip);
  return new Promise<void>((resolve, reject) => {
    const settle = (error?: unknown) => {
      player.onended = player.onerror = null;
      signal.removeEventListener('abort', abort);
      player.pause();
      player.removeAttribute('src');
      player.load();
      URL.revokeObjectURL(url);
      if (error) reject(error);
      else resolve();
    };
    const abort = () => settle(signal.reason);
    const play = () => {
      if (signal.aborted) return;
      void player.play().catch((error: unknown) => {
        if (signal.aborted || player.src !== url) return;
        if (error instanceof DOMException && error.name === 'NotAllowedError') onBlocked(play);
        else settle(new Error('Could not play the generated audio.'));
      });
    };
    player.onended = () => settle();
    player.onerror = () => settle(new Error('Could not decode the generated audio.'));
    signal.addEventListener('abort', abort, { once: true });
    player.src = url;
    play();
  });
}

function* phrases(text: string) {
  let left = text.trim();
  while (left.length > maxSpeechText) {
    const boundary = left.lastIndexOf(' ', maxSpeechText);
    let end = boundary > maxSpeechText / 2 ? boundary : maxSpeechText;
    if (/[\uD800-\uDBFF]/u.test(left[end - 1] ?? '')) end--;
    yield left.slice(0, end);
    left = left.slice(end).trimStart();
  }
  if (left) yield left;
}

export async function speakViaServer({ bridge, provider, text, signal, onBlocked }: {
  bridge: AudioBridge; provider: string; text: string; signal: AbortSignal; onBlocked: (resume: () => void) => void;
}) {
  const player = new Audio();
  for (const phrase of phrases(text)) {
    signal.throwIfAborted();
    const clip = await bridge.synthesize({ provider, text: phrase });
    if (isAudioCancelled(clip)) return;
    await playClip({ player, clip, signal, onBlocked });
  }
}
