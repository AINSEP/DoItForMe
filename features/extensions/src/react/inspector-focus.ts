import { useLayoutEffect, useRef } from 'react';

/** Makes the app inert while a package modal is open, focuses its close button, and returns focus to the opener. */
export function useInspectorFocus() {
  const wrapper = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const app = document.getElementById('root');
    const opener = document.activeElement;
    const previouslyInert = app?.inert ?? false;
    if (app) app.inert = true;
    wrapper.current?.querySelector<HTMLElement>('[data-preview-modal-close]')?.focus();
    return () => {
      if (app) app.inert = previouslyInert;
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);
  return wrapper;
}
