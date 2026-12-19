import { useFocusTrap } from '@jini-ai/ui/panel-kit';
import { useEffect, useRef } from 'react';

const modalSelector = 'dialog:modal, [data-preview-modal-backdrop]';

export function hasWorkspaceModal() {
  return document.querySelector(modalSelector) !== null;
}

function modalFor(target: EventTarget | null) {
  const element = target instanceof Element ? target : null;
  return element?.closest<HTMLElement>(modalSelector) ?? null;
}

export function useWorkspaceModalFocus() {
  const containerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const trackActiveModal = (event: KeyboardEvent) => {
      if (event.key !== 'Tab') return;
      if (event.defaultPrevented) {
        containerRef.current = null;
        return;
      }
      const modal = modalFor(event.target);
      containerRef.current = modal;
      if (modal) {
        queueMicrotask(() => {
          containerRef.current = null;
        });
      }
    };
    document.addEventListener('keydown', trackActiveModal);
    return () => document.removeEventListener('keydown', trackActiveModal);
  }, []);
  useFocusTrap({ containerRef });
}
