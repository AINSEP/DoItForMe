import { Fragment } from 'react';
import { openBrowserLink } from '../external-link.ts';

const urlPattern = /https?:\/\/[^\s<>"')\]]+/gu;

/** A short, readable form of a URL: host plus a clipped path, never the raw query string. */
export function shortUrl(raw: string) {
  try {
    const url = new URL(raw);
    const path = url.pathname === '/' ? '' : url.pathname;
    const label = url.hostname.replace(/^www\./u, '') + path;
    return label.length > 38 ? label.slice(0, 37) + '…' : label;
  } catch { return raw.length > 38 ? raw.slice(0, 37) + '…' : raw; }
}

/** Text with each URL turned into a compact link that opens outside the app; the full URL is its tooltip. */
export function LinkedText({ text }: { text: string }) {
  const parts: Array<{ text: string; url?: string }> = [];
  let last = 0;
  for (const match of text.matchAll(urlPattern)) {
    const url = match[0].replace(/[.,;:!?]+$/u, '');
    if (match.index > last) parts.push({ text: text.slice(last, match.index) });
    parts.push({ text: shortUrl(url), url });
    last = match.index + url.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return <>{parts.map((part, index) => <Fragment key={index}>{part.url
    ? <a className="difm-inline-link" href={part.url} title={part.url} target="_blank" rel="noopener noreferrer"
      onClick={(event) => { event.preventDefault(); event.stopPropagation(); openBrowserLink(part.url!); }}>{part.text}</a>
    : part.text}</Fragment>)}</>;
}
