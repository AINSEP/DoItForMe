import { stickyTextLimit } from '@difm/contracts';
import { StickiesBoard as Board, StickyWindow as Window } from '@jini-ai/office/stickies/react';
import '@jini-ai/office/stickies/styles.css';
import type { ComponentProps } from 'react';
import './stickies-host.css';

// Jini's editor has no length cap of its own, so typing and pasting are stopped here.
function capText(root: HTMLElement | null) {
  if (!root) return;
  const cap = () => root.querySelectorAll('textarea').forEach((area) => { area.maxLength = stickyTextLimit; });
  const observer = new root.ownerDocument.defaultView!.MutationObserver(cap);
  observer.observe(root, { childList: true, subtree: true });
  cap();
  return () => observer.disconnect();
}

export function StickiesBoard(props: ComponentProps<typeof Board>) {
  return <div className="difm-stickies-host" ref={capText}><Board {...props} /></div>;
}

export function StickyWindow(props: ComponentProps<typeof Window>) {
  return <div className="difm-stickies-host" ref={capText}><Window {...props} /></div>;
}
