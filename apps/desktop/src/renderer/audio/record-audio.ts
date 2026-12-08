import { audioMime, maxAudioBytes, type AudioData } from '../../contracts/audio.ts';

async function encodeClip(blob: Blob, limit: number): Promise<AudioData> {
  const mime = audioMime.safeParse(blob.type.split(';', 1)[0]?.toLowerCase());
  if (!mime.success || blob.size > limit) throw new Error('This recording format or size is unsupported. Record a shorter clip.');
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the recording.'));
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '');
    reader.readAsDataURL(blob);
  });
  return { mime: mime.data, base64 };
}

function audioRecorder(audioBitsPerSecond: number) {
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
    .find((candidate) => MediaRecorder.isTypeSupported(candidate));
  return { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond };
}

function record({ stream, signal, onStart, onStop, limit, bitsPerSecond }: {
  stream: MediaStream; signal: AbortSignal; onStart?: () => void; onStop: (stop: () => void) => void;
  limit: number; bitsPerSecond: number;
}) {
  const recorder = new MediaRecorder(stream, audioRecorder(bitsPerSecond));
  const chunks: Blob[] = [];
  let size = 0;
  return new Promise<Blob>((resolve, reject) => {
    const clean = () => signal.removeEventListener('abort', abort);
    const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    const abort = () => { stop(); clean(); reject(signal.reason); };
    recorder.ondataavailable = ({ data }) => {
      size += data.size;
      if (size > limit) {
        stop();
        reject(new Error('Recording exceeds the size limit. Record a shorter clip.'));
      } else if (data.size) chunks.push(data);
    };
    recorder.onerror = () => { clean(); reject(new Error('Could not record microphone audio.')); };
    recorder.onstop = () => { clean(); resolve(new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type })); };
    signal.addEventListener('abort', abort, { once: true });
    onStop(stop);
    try { recorder.start(250); onStart?.(); }
    catch (error) { clean(); reject(error); }
  });
}

export function captureMicrophone({ signal, onStart, limit = maxAudioBytes, bitsPerSecond = 32_000 }: {
  signal: AbortSignal; onStart?: () => void; limit?: number; bitsPerSecond?: number;
}) {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new Error('This browser cannot record microphone audio.');
  }
  let released = false;
  let stopRecording: (() => void) | undefined;
  const result = (async () => {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => {
      throw new Error('Allow microphone access and check that a microphone is connected.');
    });
    let clip: Blob;
    try {
      signal.throwIfAborted();
      if (released) throw new Error('Microphone is ready. Press and hold again to record.');
      clip = await record({ stream, signal, onStart, limit, bitsPerSecond, onStop: (stop) => { stopRecording = stop; } });
    } finally {
      for (const track of stream.getTracks()) track.stop();
    }
    signal.throwIfAborted();
    if (!clip.size) throw new Error('No microphone audio was captured.');
    const audio = await encodeClip(clip, limit);
    signal.throwIfAborted();
    return audio;
  })();
  return { result, stop: () => { released = true; stopRecording?.(); } };
}

export function captureAudio({ signal, transcribe }: { signal: AbortSignal; transcribe: (audio: AudioData) => Promise<string | null> }) {
  const capture = captureMicrophone({ signal });
  const result = capture.result.catch((error: unknown) => {
    if (error instanceof Error && error.message === 'No microphone audio was captured.') {
      throw new Error('No recording was captured. Hold the microphone button while you speak.');
    }
    throw error;
  }).then((audio) => {
    signal.throwIfAborted();
    return transcribe(audio);
  });
  return { stop: capture.stop, result };
}
