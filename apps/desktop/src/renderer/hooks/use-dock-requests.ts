import { useCallback, useRef } from 'react';
import { stopAnswerEventName } from '@difm/contracts';

/** Opening and closing the assistant panel on request: a person's close or the assistant commands. Only a close
 * through here may stop the running answer; a page change or a narrow window hides the panel without it. */
export function useDockRequests({ open, setOpen, stopOnExit }: {
  open: boolean; setOpen: (open: boolean) => void; stopOnExit?: boolean;
}) {
  const latest = useRef({ open, stopOnExit });
  latest.current = { open, stopOnExit };
  const showDock = useCallback((next: boolean) => {
    const current = latest.current;
    if (current.open && !next && current.stopOnExit) window.dispatchEvent(new Event(stopAnswerEventName));
    current.open = next;
    setOpen(next);
  }, [setOpen]);
  const flipDock = useCallback(() => showDock(!latest.current.open), [showDock]);
  const closeChat = useCallback(() => showDock(false), [showDock]);
  return { showDock, flipDock, closeChat };
}
