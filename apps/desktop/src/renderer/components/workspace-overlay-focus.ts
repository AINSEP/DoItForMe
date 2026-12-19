import { useFocusTrap } from '@jini-ai/ui/panel-kit';
import { useEffect, useRef, useState } from 'react';

const nativeModalSelector = 'dialog:modal';
const previewModalSelector = '[data-preview-modal-backdrop]';
const modalSelector = `${nativeModalSelector}, ${previewModalSelector}`;

export function hasWorkspaceModal() {
  return document.querySelector(modalSelector) !== null;
}

function activeModal() {
  // A native modal occupies the top layer and makes underlying previews inert.
  return document.activeElement?.closest<HTMLElement>(nativeModalSelector)
    ?? Array.from(document.querySelectorAll<HTMLElement>(nativeModalSelector)).at(-1)
    ?? Array.from(document.querySelectorAll<HTMLElement>(previewModalSelector)).at(-1)
    ?? null;
}

export function useWorkspaceModalFocus(useFocusTrapHook = useFocusTrap) {
  const containerRef = useRef<HTMLElement | null>(null);
  const [active, setActive] = useState(false);
  useEffect(() => {
    const syncModal = () => {
      const modal = activeModal();
      if (containerRef.current === modal) return;
      containerRef.current = modal;
      setActive(modal !== null);
    };
    const observer = new MutationObserver(syncModal);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['open', 'data-preview-modal-backdrop'],
    });
    const respectConsumedTab = (event: KeyboardEvent) => {
      // Jini 0.7.12's document listener ignores defaultPrevented.
      if (containerRef.current && event.key === 'Tab' && event.defaultPrevented) {
        event.stopImmediatePropagation();
      }
    };
    document.addEventListener('keydown', respectConsumedTab);
    syncModal();
    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', respectConsumedTab);
    };
  }, []);
  useFocusTrapHook({ containerRef }, { active });
}

export function WorkspaceModalFocus({ useModalFocusHook = useWorkspaceModalFocus }: {
  useModalFocusHook?: typeof useWorkspaceModalFocus;
}) {
  useModalFocusHook();
  return null;
}
