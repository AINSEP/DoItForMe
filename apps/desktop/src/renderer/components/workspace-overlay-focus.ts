import { useEffect } from 'react';

const tabbableSelector = 'a[href], button, input, select, textarea, summary, iframe, [contenteditable], [tabindex]';
const modalSelector = 'dialog:modal, [data-preview-modal-backdrop], .jini-command-palette-overlay';

export function hasWorkspaceModal() {
  return document.querySelector(modalSelector) !== null;
}

function cycleModalFocus(event: KeyboardEvent) {
  if (event.key !== 'Tab' || event.defaultPrevented || !(event.target instanceof Element)) return;
  const modal = event.target.closest(modalSelector);
  if (!modal) return;
  const controls = [...modal.querySelectorAll<HTMLElement>(tabbableSelector)].filter((control) =>
    (control.tabIndex >= 0 || control.isContentEditable) && !control.matches(':disabled') &&
    !control.closest('[inert]') && control.checkVisibility({ checkVisibilityCSS: true }));
  const boundary = controls[event.shiftKey ? 0 : controls.length - 1];
  const next = controls[event.shiftKey ? controls.length - 1 : 0];
  if (!next) return;
  if (event.target === boundary || event.target === modal) {
    event.preventDefault();
    next.focus();
  }
}

export function useWorkspaceModalFocus() {
  useEffect(() => {
    document.addEventListener('keydown', cycleModalFocus);
    return () => document.removeEventListener('keydown', cycleModalFocus);
  }, []);
}
