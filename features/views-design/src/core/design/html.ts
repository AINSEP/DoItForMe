const blockedElements = /<(script|iframe|object|embed|frame|frameset|applet|portal)\b[\s\S]*?(?:<\/\1\s*>|$)/giu;
const blockedVoid = /<(?:link|base|meta)\b[^>]*>/giu;
const handlers = /\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/giu;
const scriptUrls = /\s(href|src|action|formaction|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/giu;
const remoteSources = /\s(src|srcset|poster)\s*=\s*(["'])\s*(?:https?:)?\/\/[^"']*\2/giu;
const remoteCss = /url\(\s*(["']?)\s*(?:https?:)?\/\/[^)"']*\1\s*\)/giu;
const transparentPixel = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/** Keeps the body of a full document, plus its style blocks, so screens are always stored as fragments. */
function fragment(html: string) {
  const body = /<body\b[^>]*>([\s\S]*?)<\/body\s*>/iu.exec(html);
  if (!body) return html.replace(/<!doctype[^>]*>/giu, '').replace(/<\/?(?:html|head)\b[^>]*>/giu, '');
  const styles = [...html.slice(0, body.index).matchAll(/<style\b[^>]*>[\s\S]*?<\/style\s*>/giu)].map(([style]) => style);
  return styles.join('\n') + body[1];
}

/** Screens are static, offline mockups: no scripts, handlers, frames or network references survive. */
export function sanitizeScreenHtml(raw: string) {
  const warnings = new Set<string>();
  let html = fragment(raw);
  const note = (pattern: RegExp, message: string, replacement: string | ((...args: string[]) => string)) => {
    html = html.replace(pattern, (...args: string[]) => {
      warnings.add(message);
      return typeof replacement === 'string' ? replacement : replacement(...args);
    });
  };
  note(blockedElements, 'Scripts and embedded frames were removed. Screens are static HTML and Tailwind.', '');
  note(blockedVoid, 'Link, base and meta tags were removed. Styles come from the board style guide.', '');
  note(handlers, 'Event handler attributes were removed.', '');
  note(scriptUrls, 'Script URLs were removed.', (_match, attribute = 'href') => ` ${attribute}="#"`);
  note(remoteSources, 'Remote images are blocked. Place them with design.image.place and use the returned asset:ID token as the src.',
    (_match, attribute = 'src') => ` ${attribute}="${transparentPixel}"`);
  note(remoteCss, 'Remote CSS URLs are blocked. Use gradients, inline SVG or asset:ID images.', 'none');
  html = html.replace(/\s(href|action)\s*=\s*(["'])\s*(?:https?:|mailto:|tel:)?\/\/[^"']*\2/giu, ' $1="#"');
  return { html: html.trim(), warnings: [...warnings] };
}

const assetToken = /asset:([0-9a-f-]{36})/giu;

export function assetIds(html: string) {
  return new Set([...html.matchAll(assetToken)].map(([, id]) => id!.toLowerCase()));
}

export function withAssets(html: string, assets: ReadonlyMap<string, string>) {
  return html.replace(assetToken, (token, id: string) => assets.get(id.toLowerCase()) ?? token);
}
