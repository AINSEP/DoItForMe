import type { AudioData } from '@difm/contracts/audio';
import {
  maxRecordingBytes, maxRecordingMs, recordingRendererRequest,
  type CaptureInstruction, type RecordingFile, type RecordingStatus,
} from '@difm/contracts/recording';
import type { z } from 'zod';

type Reply = Exclude<z.infer<typeof recordingRendererRequest>, { action: 'attach' }>;
type Session<Client> = {
  id: string;
  sender: Client;
  chatId?: string;
  cancelTimer?: () => void;
  stopping?: boolean;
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

export type CapturePort<Client> = {
  isOpen: (sender: Client) => boolean;
  onClose: (sender: Client, listener: () => void) => void;
  send: (sender: Client, instruction: CaptureInstruction) => void;
};

type RecorderPorts<Client> = RecorderStorage & {
  capture: CapturePort<Client>;
  newId: () => string;
  now: () => number;
  after: (ms: number, work: () => void) => () => void;
  changed: () => void;
  reportSaveFailure: (error: unknown) => void;
};

const saveFailure = 'Could not save the microphone recording to Library.';

export class Recorder<Client extends object> {
  #state: RecordingStatus = idle;
  #session?: Session<Client>;
  #writing = false;
  #closing = false;
  readonly #closingClients = new WeakSet<Client>();

  readonly #ports: RecorderPorts<Client>;

  constructor(ports: RecorderPorts<Client>) {
    this.#ports = ports;
  }

  status() {
    return this.#state.phase === 'saved' && !this.#ports.exists(this.#state.file) ? idle : this.#state;
  }

  #set(next: RecordingStatus) {
    this.#state = next;
    this.#ports.changed();
    return next;
  }

  #finish(active: Session<Client>, next: RecordingStatus) {
    if (this.#session !== active) return;
    active.cancelTimer?.();
    this.#session = undefined;
    active.resolve(this.#set(next));
  }

  #abort(active: Session<Client>, next: RecordingStatus) {
    this.#finish(active, next);
    this.#send(active.sender, { action: 'discard', id: active.id });
  }

  #watch(active: Session<Client>, ms: number, error: string) {
    active.cancelTimer?.();
    active.cancelTimer = this.#ports.after(ms, () => this.#abort(active, { phase: 'failed', error }));
  }

  #send(sender: Client, instruction: CaptureInstruction) {
    if (this.#ports.capture.isOpen(sender)) this.#ports.capture.send(sender, instruction);
  }

  start(sender?: Client, chatId?: string) {
    if (this.#session) throw new Error('A microphone recording is already in progress.');
    if (!sender) throw new Error('Open one app window to start a microphone recording from chat.');
    if (this.#closing || this.#closingClients.has(sender) || !this.#ports.capture.isOpen(sender)) {
      throw new Error('The recording window is closing.');
    }
    const id = this.#ports.newId();
    let resolve!: Session<Client>['resolve'];
    const finished = new Promise<RecordingStatus>((complete) => { resolve = complete; });
    const active = this.#session = { id, sender, chatId, finished, resolve };
    this.#watch(active, permissionTimeout, failures.permission);
    const status = this.#set({ phase: 'starting', id });
    this.#send(sender, { action: 'start', id });
    return status;
  }

  stop(id: string) {
    const active = this.#session;
    const state = this.status();
    if (state.phase === 'saved' && state.id === id) return state;
    if (!active || active.id !== id) throw new Error('This microphone recording is unavailable.');
    if (state.phase === 'starting') throw new Error('Allow microphone access before stopping the recording.');
    return this.#flush(active);
  }

  #flush(active: Session<Client>) {
    if (this.#writing || active.stopping) return active.finished;
    if (!this.#ports.capture.isOpen(active.sender)) {
      this.disconnect(active.sender, 'The recording window closed.');
      return active.finished;
    }
    active.stopping = true;
    const state = this.#state;
    if (state.phase === 'recording') this.#set({ ...state, phase: 'saving' });
    this.#watch(active, stopTimeout, failures.capture);
    this.#send(active.sender, { action: 'stop', id: active.id });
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

  disconnect(sender: Client, error: string) {
    if (this.#session?.sender === sender && !this.#writing) {
      this.#abort(this.#session, { phase: 'failed', error });
    }
  }

  async accept(sender: Client, input: Reply) {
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

  #markStarted(active: Session<Client>) {
    if (this.#state.phase !== 'starting') return;
    if (!active.stopping) this.#watch(active, maxRecordingMs + stopTimeout, failures.capture);
    this.#set({ phase: active.stopping ? 'saving' : 'recording', id: active.id, startedAt: this.#ports.now() });
  }

  async #save(active: Session<Client>, startedAt: number, { mime, base64 }: AudioData) {
    const { id, chatId } = active;
    active.cancelTimer?.();
    this.#writing = true;
    this.#set({ phase: 'saving', id, startedAt });
    try {
      const bytes = Buffer.from(base64, 'base64');
      if (bytes.length > maxRecordingBytes || bytes.toString('base64') !== base64) throw new Error(failures.capture);
      const date = new Date(startedAt).toISOString().replace('T', ' ').slice(0, 19).replaceAll(':', '-');
      const file = await this.#ports.save({ name: `Microphone ${date} UTC.${extensions[mime]}`, bytes, mime, chatId });
      this.#finish(active, { phase: 'saved', id, startedAt, file });
    } catch (error) {
      this.#finish(active, { phase: 'failed', error: saveFailure });
      this.#ports.reportSaveFailure(error);
    } finally { this.#writing = false; }
  }

  closeWindow(sender: Client) {
    this.#closingClients.add(sender);
    const active = this.#session;
    return active?.sender === sender ? this.#flush(active) : undefined;
  }

  close() {
    this.#closing = true;
    if (this.#session) return this.#flush(this.#session);
  }
}
