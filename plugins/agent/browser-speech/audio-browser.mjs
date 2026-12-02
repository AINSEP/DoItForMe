const recognitionClass = () => globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;

function recognizer() {
  const Recognition = recognitionClass();
  const recognition = Recognition && new Recognition();
  if (!recognition || !('processLocally' in recognition)) {
    throw new Error('This browser does not support on-device speech recognition.');
  }
  recognition.processLocally = true;
  return recognition;
}

async function prepare() {
  const Recognition = recognitionClass();
  recognizer();
  if (!Recognition.available || !Recognition.install) throw new Error('This browser cannot manage on-device speech languages.');
  const options = { langs: [navigator.language], processLocally: true };
  const status = await Recognition.available(options);
  if (status === 'available') return;
  if (status === 'unavailable' || !await Recognition.install(options)) {
    throw new Error('On-device speech is unavailable for your browser language.');
  }
}

function recognitionError(code) {
  if (code === 'language-not-supported') return 'Prepare your browser language in Voice settings before recording.';
  if (code === 'not-allowed' || code === 'service-not-allowed') return 'Allow microphone access and try again.';
  if (code === 'no-speech') return 'No speech was detected.';
  return 'On-device recognition could not complete. Check your microphone and browser language.';
}

function capture({ signal }) {
  signal.throwIfAborted();
  const recognition = recognizer();
  recognition.lang = navigator.language;
  recognition.continuous = true;
  let text = [];
  let recording = false;
  let released = false;
  const abort = () => recognition.abort();
  const result = new Promise((resolve, reject) => {
    const settle = (error) => {
      signal.removeEventListener('abort', abort);
      recognition.onstart = recognition.onresult = recognition.onend = recognition.onerror = null;
      if (error) reject(error);
      else resolve(text.join(' '));
      text = [];
    };
    recognition.onstart = () => {
      recording = true;
      if (signal.aborted) recognition.abort();
      else if (released) recognition.stop();
    };
    recognition.onresult = ({ resultIndex, results }) => {
      for (let i = resultIndex; i < results.length; i++) {
        if (results[i].isFinal) text[i] = results[i][0].transcript.trim();
      }
    };
    recognition.onend = () => settle(signal.aborted ? signal.reason : undefined);
    recognition.onerror = ({ error }) => settle(signal.aborted ? signal.reason : new Error(recognitionError(error)));
    try {
      recognition.start();
      signal.addEventListener('abort', abort, { once: true });
    } catch {
      settle(new Error('Could not start on-device recognition.'));
    }
  });
  return { result, stop: () => { released = true; if (recording) recognition.stop(); } };
}

const localVoices = () => globalThis.speechSynthesis?.getVoices().filter(({ localService }) => localService) ?? [];
const voices = () => localVoices().map(({ name, lang, voiceURI }) => ({ id: voiceURI, label: `${name} (${lang})` }));
function onVoicesChanged(listener) {
  globalThis.speechSynthesis?.addEventListener('voiceschanged', listener);
  return () => globalThis.speechSynthesis?.removeEventListener('voiceschanged', listener);
}

function utterance({ text, selected, speed, signal }) {
  signal.throwIfAborted();
  const line = new SpeechSynthesisUtterance(text);
  line.voice = selected;
  line.lang = selected.lang;
  line.rate = speed;
  return new Promise((resolve, reject) => {
    const settle = (error) => {
      signal.removeEventListener('abort', abort);
      line.onend = line.onerror = null;
      if (error) reject(error);
      else resolve();
    };
    const abort = () => { settle(signal.reason); speechSynthesis.cancel(); };
    line.onend = () => settle();
    line.onerror = () => settle(new Error('Could not play the browser voice. Use Play reply to retry.'));
    signal.addEventListener('abort', abort, { once: true });
    try { speechSynthesis.speak(line); }
    catch (error) { settle(error); }
  });
}

async function speak({ text, voice, speed, signal }) {
  const available = localVoices();
  const selected = voice ? available.find(({ voiceURI }) => voiceURI === voice) :
    available.find(({ lang }) => lang === navigator.language) ?? available.find(({ default: preferred }) => preferred) ?? available[0];
  if (!selected) throw new Error('Choose an available local voice in Voice settings.');
  for (const part of text.match(/.{1,240}(?:\s|$)|.{1,240}/gsu) ?? []) {
    if (part.trim()) await utterance({ text: part.trim(), selected, speed, signal });
  }
}

export const audioProvider = { prepare, capture, voices, onVoicesChanged, speak };
