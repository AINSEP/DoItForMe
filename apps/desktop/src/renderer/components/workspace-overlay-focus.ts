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

// The keys dialog can close before the inventory refresh re-enables its launcher.
function returnToLauncher(button: HTMLButtonElement) {
  if (!button.isConnected || document.activeElement !== document.body) return;
  if (!button.disabled) {
    button.focus({ preventScroll: true });
    return;
  }
  const enabled = new MutationObserver(() => {
    if (button.disabled) return;
    enabled.disconnect();
    if (document.activeElement === document.body) button.focus({ preventScroll: true });
  });
  enabled.observe(button, { attributeFilter: ['disabled'] });
}

// A launcher disabled during its request blurs before the dialog can capture it.
function trackDialogLaunch() {
  let pending: HTMLButtonElement | null = null;
  const remember = (event: MouseEvent) => {
    pending = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[aria-haspopup="dialog"]') : null;
  };
  const opened = (event: FocusEvent) => {
    const button = pending;
    pending = null;
    if (!button || !(event.target instanceof Element)) return;
    const dialog = event.target.closest('dialog');
    dialog?.addEventListener('close', () => returnToLauncher(button), { once: true });
  };
  document.addEventListener('click', remember, true);
  document.addEventListener('focusin', opened, true);
  return () => {
    document.removeEventListener('click', remember, true);
    document.removeEventListener('focusin', opened, true);
  };
}

export function useWorkspaceModalFocus() {
  useEffect(trackDialogLaunch, []);
  useEffect(() => {
    document.addEventListener('keydown', cycleModalFocus);
    return () => document.removeEventListener('keydown', cycleModalFocus);
  }, []);
}
