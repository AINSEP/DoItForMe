import { createHash } from 'node:crypto';
import { SaxesParser, type SaxesTagNS } from 'saxes';

const fields = new Set(['id', 'guid', 'title', 'link', 'description', 'summary', 'content', 'published', 'pubDate', 'updated']);

type FeedItem = { key: string; identity: string; title?: string; link?: string; description?: string; text: string };
type Field = { name: string; text: string };

function openField({ local, attributes }: SaxesTagNS, data: Map<string, string>): Field | undefined {
  if (!fields.has(local)) return;
  const href = attributes['href'];
  if (local === 'link' && href) {
    const relation = attributes['rel']?.value;
    if (!relation || relation === 'alternate') data.set(local, href.value.slice(0, 2048));
    return;
  }
  return { name: local, text: '' };
}

function toItem(data: Map<string, string>): FeedItem | undefined {
  const title = data.get('title');
  const link = data.get('link');
  const description = data.get('description') || data.get('summary') || data.get('content');
  const date = data.get('updated') || data.get('published') || data.get('pubDate');
  const identity = data.get('guid') || data.get('id') || link || title;
  const text = [title, link, date, description].filter(Boolean).join('\n').slice(0, 900);
  if (!identity || !text) return;
  return { key: createHash('sha256').update(identity).digest('hex'), identity, title, link, description, text };
}

export function parseFeed(xml: string) {
  const parser = new SaxesParser({ xmlns: true });
  const stack: string[] = [];
  const items: FeedItem[] = [];
  let supported = false;
  let entry: { depth: number; fields: Map<string, string> } | undefined;
  let field: Field | undefined;
  parser.on('doctype', () => { throw new Error('RSS and Atom feeds must omit document type declarations.'); });
  parser.on('opentag', (tag) => {
    const { local } = tag;
    stack.push(local);
    const path = stack.length <= 3 ? stack.join('/') : '';
    if (stack.length === 1) supported = ['rss', 'feed', 'RDF'].includes(local);
    if (items.length < 2000 && ['rss/channel/item', 'feed/entry', 'RDF/item'].includes(path)) {
      entry = { depth: stack.length, fields: new Map() };
    }
    if (entry && stack.length === entry.depth + 1) field = openField(tag, entry.fields);
  });
  const collect = (text: string) => { if (field) field.text = (field.text + text).slice(0, 2048); };
  parser.on('text', collect);
  parser.on('cdata', collect);
  parser.on('closetag', () => {
    if (entry && field && stack.length === entry.depth + 1) {
      const text = field.text.trim();
      if (text) entry.fields.set(field.name, text);
      field = undefined;
    }
    if (entry && stack.length === entry.depth) {
      const item = toItem(entry.fields);
      if (item) items.push(item);
      entry = undefined;
    }
    stack.pop();
  });
  parser.on('error', () => { throw new Error('The URL returned invalid RSS or Atom XML.'); });
  parser.write(xml).close();
  if (!supported) throw new Error('The URL did not return an RSS or Atom feed.');
  return items;
}
