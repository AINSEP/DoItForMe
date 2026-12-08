import { useEffect, useState } from 'react';
import { captureMicrophone } from '../../../renderer/audio/record-audio.ts';
import { maxRecordingBytes, maxRecordingMs, type CaptureInstruction, type RecordingCapture, type RecordingStatus } from '../contracts/index.ts';

const clientId = crypto.randomUUID();
const idle = { phase: 'idle' } as const;

function bindCapture(bridge: RecordingCapture) {
  let current: { id: string; controller: AbortController; stop?: () => void; timer?: number } | undefined;
  const discard = () => { current?.controller.abort(); };
  const record = async (id: string) => {
    discard();
    const active: NonNullable<typeof current> = { id, controller: new AbortController() };
    current = active;
    const { signal } = active.controller;
    let started = false;
    let ready: Promise<void> | undefined;
    try {
      const capture = captureMicrophone({ signal, limit: maxRecordingBytes, bitsPerSecond: 16_000, onStart: () => {
        started = true;
        ready = bridge.renderer({ action: 'started', id });
        void ready.catch(() => active.controller.abort());
        active.timer = window.setTimeout(() => active.stop?.(), maxRecordingMs);
      } });
      active.stop = capture.stop;
      const audio = await capture.result;
      await ready;
      signal.throwIfAborted();
      await bridge.renderer({ action: 'finished', id, audio });
    } catch (error) {
      if (!signal.aborted) {
        const reason = !started ? 'permission' : error instanceof Error && error.message === 'No microphone audio was captured.' ? 'empty' : 'capture';
        await bridge.renderer({ action: 'failed', id, reason }).catch(() => {});
      }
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

export function useRecording(bridge: RecordingCapture | undefined) {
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
      }).catch(() => {});
    };
    const attach = () => {
      void bridge.renderer({ action: 'attach', clientId }).then(refresh).catch(() => {
        if (open) timer = window.setTimeout(attach, 2_000);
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
