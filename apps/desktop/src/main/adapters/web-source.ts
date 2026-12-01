import { defaultTreeAdapter, parse } from 'parse5';

function canonicalDestination({ value, responseUrl }: { value: string; responseUrl: URL }) {
  const url = URL.parse(value, responseUrl.href);
  if (!url || url.origin !== responseUrl.origin || url.username || url.password || url.href.length > 2048) return;
  url.hash = '';
  return url.href;
}

function htmlCanonical(text: string) {
  const root = parse(text, { scriptingEnabled: false });
  const html = root.childNodes.filter(defaultTreeAdapter.isElementNode).find((node) => node.tagName === 'html');
  const head = html?.childNodes.filter(defaultTreeAdapter.isElementNode).find((node) => node.tagName === 'head');
  for (const node of head?.childNodes.filter(defaultTreeAdapter.isElementNode) ?? []) {
    if (node.tagName !== 'link') continue;
    const rel = node.attrs.find(({ name }) => name === 'rel')?.value.toLowerCase().split(/\s+/u);
    if (rel?.includes('canonical')) return node.attrs.find(({ name }) => name === 'href')?.value;
  }
}

export function webSource({ responseUrl, contentType, text }: { responseUrl: URL; contentType: string; text: string }) {
  const observedAt = new Date().toISOString();
  responseUrl.hash = '';
  const declared = contentType.toLowerCase() === 'text/html' ? htmlCanonical(text) : undefined;
  const canonical = declared && canonicalDestination({ value: declared, responseUrl });
  return { url: responseUrl.href, canonicalUrl: canonical || responseUrl.href, observedAt };
}
