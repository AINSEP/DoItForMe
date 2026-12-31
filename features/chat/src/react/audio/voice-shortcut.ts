import { useEffect } from 'react';
import type { PushToTalkController } from '@jini-ai/voice/react';

export const pushToTalkShortcut = 'Alt+Shift+V';
// Name the gesture so releasing it cannot finish a Space or pointer hold.
const shortcutHold = { trigger: 'voice-shortcut' };

function isShortcut(event: KeyboardEvent) {
  return event.code === 'KeyV' && event.altKey && event.shiftKey && !event.ctrlKey && !event.metaKey;
}

export function bindVoiceShortcut({ startHold, endHold, cancelHold }: Pick<PushToTalkController, 'startHold' | 'endHold' | 'cancelHold'>) {
  let held = false;
  const cancel = () => {
    held = false;
    cancelHold();
  };
  const down = (event: KeyboardEvent) => {
    if (event.key === 'Escape') return cancel();
    if (event.defaultPrevented || !isShortcut(event) || document.querySelector('dialog[open], [aria-modal="true"]:not(dialog)')) return;
    event.preventDefault();
    if (event.repeat) return;
    held = startHold(shortcutHold);
  };
  const up = (event: KeyboardEvent) => {
    if (!held || !(event.code === 'KeyV' || event.key === 'Alt' || event.key === 'Shift')) return;
    held = false;
    endHold(shortcutHold);
  };
  const visibility = () => { if (document.hidden) cancel(); };
  window.addEventListener('keydown', down, true);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', cancel);
  document.addEventListener('visibilitychange', visibility);
  return () => {
    window.removeEventListener('keydown', down, true);
    window.removeEventListener('keyup', up);
    window.removeEventListener('blur', cancel);
    document.removeEventListener('visibilitychange', visibility);
  };
}

export function useVoiceShortcut(mic: PushToTalkController, active: boolean) {
  const { startHold, endHold, cancelHold } = mic;
  useEffect(() => {
    if (active) return bindVoiceShortcut({ startHold, endHold, cancelHold });
  }, [active, startHold, endHold, cancelHold]);
}
