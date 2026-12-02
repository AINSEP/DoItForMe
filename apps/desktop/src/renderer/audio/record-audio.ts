import { audioMime, maxAudioBytes, type AudioData } from '../../contracts/audio.ts';

async function encodeClip(blob: Blob): Promise<AudioData> {
  const mime = audioMime.safeParse(blob.type.split(';', 1)[0]?.toLowerCase());
  if (!blob.size) throw new Error('No recording was captured. Hold the microphone button while you speak.');
  if (!mime.success || blob.size > maxAudioBytes) throw new Error('This recording format or size is unsupported. Record a shorter clip.');
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the recording.'));
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '');
    reader.readAsDataURL(blob);
  });
  return { mime: mime.data, base64 };
}

function audioRecorder() {
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm']
    .find((candidate) => MediaRecorder.isTypeSupported(candidate));
  return { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000 };
}

function record({ stream, signal, onStop }: { stream: MediaStream; signal: AbortSignal; onStop: (stop: () => void) => void }) {
  const recorder = new MediaRecorder(stream, audioRecorder());
  const chunks: Blob[] = [];
  let size = 0;
  return new Promise<Blob>((resolve, reject) => {
    const clean = () => signal.removeEventListener('abort', abort);
    const stop = () => { if (recorder.state !== 'inactive') recorder.stop(); };
    const abort = () => { stop(); clean(); reject(signal.reason); };
    recorder.ondataavailable = ({ data }) => {
      size += data.size;
      if (size > maxAudioBytes) {
        stop();
        reject(new Error('Recording exceeds 2 MB. Record a shorter clip.'));
      } else if (data.size) chunks.push(data);
    };
    recorder.onerror = () => { clean(); reject(new Error('Could not record microphone audio.')); };
    recorder.onstop = () => { clean(); resolve(new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type })); };
    signal.addEventListener('abort', abort, { once: true });
    onStop(stop);
    try { recorder.start(250); }
    catch (error) { clean(); reject(error); }
  });
}

export function captureAudio({ signal, transcribe }: { signal: AbortSignal; transcribe: (audio: AudioData) => Promise<string> }) {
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
      clip = await record({ stream, signal, onStop: (stop) => { stopRecording = stop; } });
    } finally {
      for (const track of stream.getTracks()) track.stop();
    }
    signal.throwIfAborted();
    const audio = await encodeClip(clip);
    signal.throwIfAborted();
    return transcribe(audio);
  })();
  return { result, stop: () => { released = true; stopRecording?.(); } };
}
