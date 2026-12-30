import { parseFragment, serialize, type DefaultTreeAdapterTypes } from 'parse5';
import { libraryAsset, type DeckStyle, type SlideContent } from '@difm/contracts';

// Only passive layout and SVG geometry. In particular there are no browsing contexts, forms,
// navigable links, animations that can change URL attributes, or user-supplied meta directives.
const tags = new Set(`article aside b blockquote br caption code col colgroup dd div dl dt em figcaption figure footer
  h1 h2 h3 h4 h5 h6 header hgroup hr i img li main mark nav ol p pre section small span strong style sub sup table tbody td tfoot th thead time tr ul
  abbr address cite del ins kbd q s samp u var wbr
  svg g defs desc title circle ellipse line path polygon polyline rect text tspan linearGradient radialGradient stop clipPath mask pattern`.split(/\s+/u));
const attributes = new Set(`id class style role title lang dir alt width height span colspan rowspan scope src xmlns viewBox
  preserveAspectRatio x y x1 x2 y1 y2 cx cy fx fy r rx ry d points transform fill fill-rule fill-opacity stroke stroke-width
  stroke-linecap stroke-linejoin stroke-dasharray stroke-opacity opacity font-size font-family font-weight text-anchor
  dominant-baseline offset stop-color stop-opacity gradientUnits gradientTransform patternUnits patternTransform
  clip-path clipPathUnits mask maskUnits`.split(/\s+/u));
const raster = /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/u;

type Parent = DefaultTreeAdapterTypes.ParentNode;

/** A slide has no working links, but the words inside one belong to the slide. */
function unlink(nodes: Parent['childNodes'], depth = 0): Parent['childNodes'] {
  return nodes.flatMap((node) =>
    node.nodeName === 'a' && 'childNodes' in node && depth < 80 ? unlink(node.childNodes, depth + 1) : [node]);
}

function clean(parent: Parent, depth = 0) {
  parent.childNodes = unlink(parent.childNodes).filter((node) => {
    if (node.nodeName === '#text') return true;
    if (!('tagName' in node) || !tags.has(node.tagName) || depth >= 80) return false;
    if (node.tagName === 'style' && node.namespaceURI !== 'http://www.w3.org/1999/xhtml') return false;
    node.attrs = node.attrs.filter(({ name, value, namespace }) => {
      if (namespace || name === 'data-current') return false;
      if (name === 'src') return node.tagName === 'img' && (raster.test(value) || libraryAsset.safeParse(value).success);
      return attributes.has(name) || name.startsWith('aria-') || name.startsWith('data-');
    });
    clean(node, depth + 1);
    return true;
  });
}

export function sanitizeSlideHtml(html: string) {
  const fragment = parseFragment(html);
  clean(fragment);
  return serialize(fragment).trim();
}

export const sanitizeSlide = (content: SlideContent): SlideContent =>
  content.layout === 'html' ? { ...content, html: sanitizeSlideHtml(content.html) } : content;
export const sanitizeStyle = (style: DeckStyle): DeckStyle =>
  ({ ...style, header: sanitizeSlideHtml(style.header), footer: sanitizeSlideHtml(style.footer) });
