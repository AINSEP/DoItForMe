import { FeedUnavailable } from '../../core/feed-unavailable.ts';
import type { PublicWeb } from './ports.ts';
import { defaultTreeAdapter, parse, parseFragment, type DefaultTreeAdapterMap } from 'parse5';
import { z } from 'zod';
import { redactSecrets } from '@difm/contracts';
import { externalLink } from '@difm/contracts';
import type { feedSource } from '@difm/contracts';
import type { bindFeedFallbacks } from './feed-fallbacks.ts';
import { parseFeed } from './rss.ts';

const desktopHeaders = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/atom+xml, application/rss+xml, application/feed+json, application/json, application/xml, text/xml, text/html;q=0.8, */*;q=0.5',
};


type Node = DefaultTreeAdapterMap['node'];

function textContent(node: Node): string {
  if (defaultTreeAdapter.isTextNode(node)) return node.value;
  if (defaultTreeAdapter.isElementNode(node) && ['script', 'style', 'template'].includes(node.tagName)) return '';
  return 'childNodes' in node ? node.childNodes.map(textContent).join(' ') : '';
}

const cleanText = (html: string) => redactSecrets({ input: textContent(parseFragment(html)).replace(/\s+/gu, ' ').trim() });

function alternateFeed(element: DefaultTreeAdapterMap['element'], base: string) {
  if (element.tagName !== 'link') return;
  const attr = (name: string) => element.attrs.find((attribute) => attribute.name === name)?.value ?? '';
  if (!attr('rel').toLowerCase().split(/\s+/u).includes('alternate')) return;
  if (!/^application\/(rss\+xml|atom\+xml|feed\+json)$/iu.test(attr('type'))) return;
  const href = attr('href');
  const url = href && URL.parse(href, base);
  if (url && externalLink(url.href)) return url.href;
}

function linkedFeed(html: string, base: string) {
  const root = parse(html, { scriptingEnabled: false });
  const page = root.childNodes.filter(defaultTreeAdapter.isElementNode).find(({ tagName }) => tagName === 'html');
  const head = page?.childNodes.filter(defaultTreeAdapter.isElementNode).find(({ tagName }) => tagName === 'head');
  return head?.childNodes.filter(defaultTreeAdapter.isElementNode)
    .map((element) => alternateFeed(element, base)).find(Boolean);
}

const jsonFeed = z.object({
  version: z.string().regex(/^https:\/\/jsonfeed\.org\/version\/1(?:\.1)?$/u),
  items: z.array(z.unknown()),
});
const jsonItem = z.object({
  id: z.string().min(1), title: z.string().optional(), url: z.string().optional(),
  external_url: z.string().optional(), summary: z.string().optional(),
  content_text: z.string().optional(), content_html: z.string().optional(),
  date_published: z.string().optional(), date_modified: z.string().optional(),
});

function entriesFromJson(value: unknown) {
  return jsonFeed.parse(value).items.slice(0, 2000).flatMap((raw) => {
    const item = jsonItem.safeParse(raw);
    if (!item.success) return [];
    const { id, title, url, external_url, summary, content_text, content_html, date_published, date_modified } = item.data;
    return [{ identity: id, title, link: url ?? external_url, description: summary ?? content_text ?? content_html, date: date_modified ?? date_published }];
  });
}

function normalizeItem({ identity, title = '', link, description = '', date = '' }: {
  identity: string; title?: string; link?: string; description?: string; date?: string;
}, base: string) {
  const href = link && URL.parse(link, base);
  const url = href ? externalLink(href.href) : undefined;
  const summary = cleanText(description.slice(0, 2048));
  const headline = cleanText(title.slice(0, 1024)) || summary.slice(0, 160);
  return { id: identity, title: headline, url: url ? redactSecrets({ input: url.href }) : undefined, summary, date: cleanText(date.slice(0, 100)) };
}

type Fallbacks = ReturnType<typeof bindFeedFallbacks>;

function parseItems(text: string, url: string, fallbacks: Fallbacks) {
  if (!text.trimStart().startsWith('{')) return parseFeed(text);
  const json: unknown = JSON.parse(text);
  return fallbacks.json(url, json) ?? entriesFromJson(json);
}

async function readAdvertisedFeed(address: string, request: (address: string) => ReturnType<PublicWeb>) {
  const result = await request(address);
  const alternate = result.contentType.toLowerCase() === 'text/html' && linkedFeed(result.text, result.url);
  return alternate ? request(alternate) : result;
}

export function bindFeedSource(fallbacks: Fallbacks, read: PublicWeb) {
  return async ({ url, fallbackUrls = [], signal }: z.output<typeof feedSource> & { signal: AbortSignal }) => {
    const request = (address: string) => read({ url: address, signal, headers: desktopHeaders, maxBytes: 2_000_000, log: () => {} });
    let cause: unknown;
    const addresses = [...new Set([url, ...fallbackUrls, ...fallbacks.urls(url)])].slice(0, 4);
    for (const address of addresses) {
      try {
        const result = await readAdvertisedFeed(address, request);
        const items = parseItems(result.text, result.url, fallbacks).map((row) => normalizeItem(row, result.url)).filter(({ title }) => title !== '');
        return { url: result.url, observedAt: result.observedAt, items };
      } catch (error) {
        signal.throwIfAborted();
        cause = error;
      }
    }
    throw new FeedUnavailable(cause);
  };
}

export type FeedItem = Awaited<ReturnType<ReturnType<typeof bindFeedSource>>>['items'][number];
