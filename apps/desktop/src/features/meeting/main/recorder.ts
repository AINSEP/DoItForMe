import { randomUUID } from 'node:crypto';
import type { WebContents } from 'electron';
import type { AudioData } from '../../../contracts/audio.ts';
import {
  maxRecordingBytes, maxRecordingMs, recordingChannels, recordingRendererRequest,
  type CaptureInstruction, type RecordingFile, type RecordingStatus,
} from '../contracts/index.ts';
import type { z } from 'zod';

type Reply = Exclude<z.infer<typeof recordingRendererRequest>, { action: 'attach' }>;
type Session = {
  id: string;
  sender: WebContents;
  chatId?: string;
  timer?: ReturnType<typeof setTimeout>;
  finished: Promise<RecordingStatus>;
  resolve: (status: RecordingStatus) => void;
};

const idle = { phase: 'idle' } as const;
const permissionTimeout = 60_000;
const stopTimeout = 12_000;
const extensions = {
  'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a',
  'audio/wav': 'wav', 'audio/flac': 'flac', 'audio/aac': 'aac', 'audio/amr': 'amr',
} as const;
const failures = {
  permission: 'Allow access to a connected microphone, then try recording again.',
  capture: 'Could not record microphone audio.',
  empty: 'No microphone audio was captured.',
};

export type RecorderStorage = {
  save: (input: { name: string; bytes: Buffer; mime: AudioData['mime']; chatId?: string }) => Promise<RecordingFile>;
  exists: (file: RecordingFile) => boolean;
};

function send(sender: WebContents, instruction: CaptureInstruction) {
  if (!sender.isDestroyed()) sender.send(recordingChannels.capture, instruction);
}

export class Recorder {
  #state: RecordingStatus = idle;
  #session?: Session;
  #writing = false;

  readonly #storage: RecorderStorage;
  readonly #changed: () => void;

  constructor(storage: RecorderStorage, changed: () => void) {
    this.#storage = storage;
    this.#changed = changed;
  }

  status() {
    return this.#state.phase === 'saved' && !this.#storage.exists(this.#state.file) ? idle : this.#state;
  }

  #set(next: RecordingStatus) {
    this.#state = next;
    this.#changed();
    return next;
  }

  #finish(active: Session, next: RecordingStatus) {
    if (this.#session !== active) return;
    clearTimeout(active.timer);
    this.#session = undefined;
    active.resolve(this.#set(next));
  }

  #abort(active: Session, next: RecordingStatus) {
    this.#finish(active, next);
    send(active.sender, { action: 'discard', id: active.id });
  }

  #watch(active: Session, ms: number, error: string) {
    clearTimeout(active.timer);
    active.timer = setTimeout(() => this.#abort(active, { phase: 'failed', error }), ms);
  }

  start(sender?: WebContents, chatId?: string) {
    if (this.#session) throw new Error('A microphone recording is already in progress.');
    if (!sender) throw new Error('Open one app window to start a microphone recording from chat.');
    const id = randomUUID();
    let resolve!: Session['resolve'];
    const finished = new Promise<RecordingStatus>((complete) => { resolve = complete; });
    const active = this.#session = { id, sender, chatId, finished, resolve };
    this.#watch(active, permissionTimeout, failures.permission);
    const status = this.#set({ phase: 'starting', id });
    send(sender, { action: 'start', id });
    return status;
  }

  stop(id: string) {
    const active = this.#session;
    const state = this.status();
    if (state.phase === 'saved' && state.id === id) return state;
    if (!active || active.id !== id) throw new Error('This microphone recording is unavailable.');
    if (state.phase === 'starting') throw new Error('Allow microphone access before stopping the recording.');
    if (state.phase === 'recording') {
      this.#set({ ...state, phase: 'saving' });
      this.#watch(active, stopTimeout, failures.capture);
      send(active.sender, { action: 'stop', id });
    }
    return active.finished;
  }

  savedFile(id: string) {
    const state = this.status();
    return state.phase === 'saved' && state.id === id ? state.file : undefined;
  }

  discardRevision(id: string) {
    const file = this.savedFile(id);
    if (file) return file.reference;
    if (this.#session?.id !== id || this.#state.phase === 'saving') throw new Error('This microphone recording is unavailable.');
    return id;
  }

  discard(id: string, trash: (file: RecordingFile) => void) {
    this.discardRevision(id);
    const file = this.savedFile(id);
    if (file) { trash(file); return this.#set(idle); }
    if (this.#session) this.#abort(this.#session, idle);
    return this.status();
  }

  disconnect(sender: WebContents, error: string) {
    if (this.#session?.sender === sender && !this.#writing) {
      this.#abort(this.#session, { phase: 'failed', error });
    }
  }

  async accept(sender: WebContents, input: Reply) {
    const active = this.#session;
    if (!active || active.id !== input.id || sender !== active.sender || this.#writing) return;
    if (input.action === 'failed') {
      this.#finish(active, { phase: 'failed', error: failures[input.reason] });
    } else if (input.action === 'started') {
      this.#markStarted(active);
    } else {
      const state = this.#state;
      if (state.phase === 'recording' || state.phase === 'saving') await this.#save(active, state.startedAt, input.audio);
    }
  }

  #markStarted(active: Session) {
    if (this.#state.phase !== 'starting') return;
    this.#watch(active, maxRecordingMs + stopTimeout, failures.capture);
    this.#set({ phase: 'recording', id: active.id, startedAt: Date.now() });
  }

  async #save(active: Session, startedAt: number, { mime, base64 }: AudioData) {
    const { id, chatId } = active;
    clearTimeout(active.timer);
    this.#writing = true;
    this.#set({ phase: 'saving', id, startedAt });
    try {
      const bytes = Buffer.from(base64, 'base64');
      if (bytes.length > maxRecordingBytes || bytes.toString('base64') !== base64) throw new Error(failures.capture);
      const date = new Date(startedAt).toISOString().replace('T', ' ').slice(0, 19).replaceAll(':', '-');
      const file = await this.#storage.save({ name: `Microphone ${date} UTC.${extensions[mime]}`, bytes, mime, chatId });
      this.#finish(active, { phase: 'saved', id, startedAt, file });
    } catch {
      this.#finish(active, { phase: 'failed', error: 'Could not save the microphone recording to Library.' });
    } finally { this.#writing = false; }
  }

  close() {
    if (this.#session && !this.#writing) this.#abort(this.#session, idle);
  }
}
