import { useEffect, useState } from 'react';
import { captureMicrophone } from '../audio/record-audio.ts';
import { maxRecordingBytes, maxRecordingMs, type CaptureInstruction, type RecordingStatus } from '@difm/contracts/recording';

import type { bindMeetingActions } from '../bridge.ts';

type CapturePort = NonNullable<ReturnType<typeof bindMeetingActions>>['capture'];
const clientId = crypto.randomUUID();
const idle = { phase: 'idle' } as const;

type Capture = { id: string; controller: AbortController; stop?: () => void; timer?: number };
type Failure = 'permission' | 'capture' | 'empty';

function captureFailure(started: boolean, error: unknown): Failure {
  if (!started) return 'permission';
  return error instanceof Error && error.message === 'No microphone audio was captured.' ? 'empty' : 'capture';
}

// A disconnected bridge may reject while the window is still tearing down capture. Never log audio, IDs or transport messages.
function captureTransportUnavailable(error: unknown) {
  if (error instanceof DOMException && error.name === 'AbortError') return;
  console.debug('The meeting capture transport is unavailable.');
}

async function runCapture(bridge: CapturePort, active: Capture) {
  const { id, controller } = active;
  const { signal } = controller;
  let started = false;
  let ready: Promise<void> | undefined;
  try {
    const capture = captureMicrophone({ signal, limit: maxRecordingBytes, bitsPerSecond: 16_000, onStart: () => {
      started = true;
      ready = bridge.renderer({ action: 'started', id });
      void ready.catch((error: unknown) => controller.abort(error));
      active.timer = window.setTimeout(() => active.stop?.(), maxRecordingMs);
    } });
    active.stop = capture.stop;
    const audio = await capture.result;
    await ready;
    signal.throwIfAborted();
    await bridge.renderer({ action: 'finished', id, audio });
  } catch (error) {
    if (!signal.aborted) {
      const reason = captureFailure(started, error);
      await bridge.renderer({ action: 'failed', id, reason }).catch(captureTransportUnavailable);
    }
  }
}

function bindCapture(bridge: CapturePort) {
  let current: Capture | undefined;
  const discard = () => { current?.controller.abort(); };
  const record = async (id: string) => {
    discard();
    const active: Capture = { id, controller: new AbortController() };
    current = active;
    try {
      await runCapture(bridge, active);
    } finally {
      if (current === active) current = undefined;
      window.clearTimeout(active.timer);
    }
  };
  const receive = ({ action, id }: CaptureInstruction) => {
    switch (action) {
      case 'start': void record(id); break;
      case 'discard': if (current?.id === id) discard(); break;
      case 'stop': if (current?.id === id) current.stop?.(); break;
    }
  };
  const unsubscribe = bridge.onCapture(receive);
  window.addEventListener('pagehide', discard);
  return { discard, close: () => {
    discard();
    unsubscribe();
    window.removeEventListener('pagehide', discard);
  } };
}

export function useRecording(bridge: CapturePort | undefined) {
  const [status, setStatus] = useState<RecordingStatus>(idle);
  useEffect(() => {
    if (!bridge) return;
    const capture = bindCapture(bridge);
    let generation = 0;
    let open = true;
    let timer: number | undefined;
    const refresh = () => {
      const request = ++generation;
      void bridge.request({ action: 'status' }).then((value) => {
        if (open && request === generation) setStatus(value);
      }).catch(captureTransportUnavailable);
    };
    const attach = () => {
      void bridge.renderer({ action: 'attach', clientId }).then(refresh).catch((error: unknown) => {
        if (open) {
          captureTransportUnavailable(error);
          timer = window.setTimeout(attach, 2_000);
        }
      });
    };
    const off = bridge.onChanged(refresh);
    const disconnect = bridge.onDisconnect?.(() => { capture.discard(); window.clearTimeout(timer); timer = window.setTimeout(attach, 1500); });
    attach();
    return () => {
      open = false;
      window.clearTimeout(timer);
      disconnect?.();
      off();
      capture.close();
    };
  }, [bridge]);
  return status;
}
