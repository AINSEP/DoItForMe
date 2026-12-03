/**
 * SVG is XML that can carry scripts, event handlers and references to other files or URLs. Before an SVG
 * is rasterized for a preview, keep only drawing markup: no DOCTYPE or entities, no script, foreignObject,
 * iframe or link animation, no event handlers, and no references other than in-document `#ids` and
 * embedded raster `data:image/` URLs.
 */
const maxSvgChars = 4 * 1024 * 1024;
const blockedElements = ['script', 'foreignObject', 'iframe', 'object', 'embed', 'audio', 'video', 'canvas', 'set', 'animate', 'handler', 'listener'];
const safeReference = /^\s*(#|data:image\/(png|jpe?g|gif|webp);base64,)/iu;

export const svgMime = 'image/svg+xml';

export function looksLikeSvg(head: Uint8Array) {
  const text = new TextDecoder('utf-8', { fatal: false }).decode(head.subarray(0, 4096)).replace(/^﻿/u, '');
  return /^\s*(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE\s+svg[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/iu.test(text);
}

function unquote(value: string) {
  return value.replace(/^["']|["']$/gu, '');
}

function stripReferences(markup: string) {
  return markup
    .replace(/\s(?:xlink:)?href\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/giu, (match, value: string) => safeReference.test(unquote(value)) ? match : '')
    .replace(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/giu, (match, _quote: string, value: string) => safeReference.test(value) ? match : 'none')
    .replace(/@import[^;]*;?/giu, '');
}

export function sanitizeSvg(svg: string) {
  if (svg.length > maxSvgChars) throw new Error('This SVG is too large to preview.');
  let markup = svg
    .replace(/<!DOCTYPE[^[>]*(\[[\s\S]*?\]\s*)?>/giu, '')
    .replace(/<!ENTITY[\s\S]*?>/giu, '')
    .replace(/<\?(?!xml\s)[\s\S]*?\?>/giu, '');
  for (const tag of blockedElements) {
    markup = markup
      .replace(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}\\s*>`, 'giu'), '')
      .replace(new RegExp(`<${tag}\\b[^>]*>`, 'giu'), '');
  }
  markup = stripReferences(markup.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/giu, ''));
  if (!/<svg[\s>]/iu.test(markup)) throw new Error('This SVG has no drawing.');
  return markup;
}
