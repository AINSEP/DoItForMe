import type { MouseEvent } from 'react';
import { openMcpUiLink } from '@jini-ai/admin/shell/components/AssistantDock/hooks/open-mcp-ui-link';
import { externalLink } from '../contracts/external-link.ts';

export function openBrowserLink(raw: string) {
  const url = externalLink(raw);
  if (!url) return;
  window.open(url.href, '_blank', 'noopener,noreferrer');
}

export function openCardLink(raw: string) {
  if (!navigator.userActivation.isActive) return;
  const url = externalLink(raw);
  if (!url) return;
  // Jini's 0.7.4 helper handles HTTPS. HTTP has the same parsed URL and window isolation checks here.
  if (url.protocol === 'http:') return openBrowserLink(url.href);
  openMcpUiLink({ url: url.href, origin: location.origin, openWindow: ({ url, target, features }) => {
    window.open(url, target, features);
  } });
}

export function followFrameLink(event: MessageEvent, token: string) {
  const message = event.data as { type?: unknown; token?: unknown; url?: unknown } | null;
  if (message?.type !== 'difm-frame-link' || message.token !== token || typeof message.url !== 'string') return false;
  if (navigator.userActivation.isActive) openBrowserLink(message.url);
  return true;
}

function clickedAnchor(event: MouseEvent) {
  if (event.defaultPrevented || (event.type === 'auxclick' && event.button !== 1)) return;
  const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (anchor && !anchor.hasAttribute('download')) return anchor;
}

export function followExternalAnchor(event: MouseEvent, allowHash = false) {
  const anchor = clickedAnchor(event);
  if (!anchor) return;
  const raw = anchor.getAttribute('href') ?? '';
  if (allowHash && /^#?\/(?!\/)/u.test(raw)) return;
  event.preventDefault();
  const url = externalLink(raw);
  if (!url) return;
  anchor.setAttribute('target', '_blank');
  anchor.setAttribute('rel', 'noopener noreferrer');
  openBrowserLink(url.href);
}
