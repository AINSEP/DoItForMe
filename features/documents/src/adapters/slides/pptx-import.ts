import { readPptx, type PptxBox, type PptxPresentation, type PptxShape, type PptxSurface, type PptxTextStyle } from '@jini-ai/file-processor/read/pptx';
import { CommandRefusal } from '@difm/commands';
import { escapeHtml, maxDeckSlides, maxSlideHtml, slideSize, type SlideContent } from '@difm/contracts';
import type { PresentationReader } from '../../core/presentation-ports.js';

type Theme = PptxPresentation['themes'][number];
type Slide = PptxPresentation['slides'][number];
type Placed = PptxShape & { box: PptxBox };
type Scene = { theme: Theme | undefined; layout: PptxSurface | undefined; images: ReadonlyMap<string, string>; scale: number };

// File text is untrusted, so only plain hex colors and font names reach a style attribute.
const colors = (value: string | undefined) => value?.match(/#[\da-f]{6}/giu) ?? [];
const fontName = (value: string | undefined) => value?.replace(/[^\p{L}\p{N} ._-]/gu, '').trim();

function fill(value: string | undefined) {
  const [first, second] = colors(value);
  return second ? `linear-gradient(${first},${second})` : first;
}

function themeOf(presentation: PptxPresentation, slide: Slide) {
  const theme = presentation.themes.find(({ layouts }) => layouts.some(({ name }) => name === slide.layout))
    ?? presentation.themes[0];
  return { theme, layout: theme?.layouts.find(({ name }) => name === slide.layout) };
}

const kindOf = (placeholder: string | undefined) => placeholder === 'content' ? 'text' : placeholder;

const matching = (surface: PptxSurface | undefined, kind: string | undefined, nth: number) => {
  const found = surface?.shapes.filter(({ placeholder }) => kindOf(placeholder) === kind) ?? [];
  return found[nth] ?? found[0];
};

/** A slide can leave a placeholder's position and style to its layout, and the layout to the master. */
function inherit(shape: PptxShape, nth: number, { theme, layout }: Scene): PptxShape {
  if (!shape.placeholder) return shape;
  const kind = kindOf(shape.placeholder);
  const fromLayout = matching(layout, kind, nth);
  const fromMaster = matching(theme, kind, nth);
  const box = shape.box ?? fromLayout?.box ?? fromMaster?.box;
  const base = shape.placeholder === 'title' ? theme?.titleStyle : theme?.bodyStyle;
  return { ...shape, ...(box && { box }), style: mergeStyle(base, fromMaster, fromLayout, shape) };
}

/** Later levels win, one property at a time. */
const mergeStyle = (base: PptxTextStyle | undefined, ...shapes: (PptxShape | undefined)[]): PptxTextStyle =>
  Object.assign({}, base, ...shapes.map((shape) => shape?.style));

function fontCss(theme: Theme | undefined, title: boolean) {
  const font = fontName(title ? theme?.fonts.heading : theme?.fonts.body);
  return font ? `;font-family:&quot;${font}&quot;,sans-serif` : '';
}

function textCss(style: PptxTextStyle | undefined, title: boolean, { theme, scale }: Scene) {
  const [color = '#000000'] = [...colors(style?.color), ...colors(theme?.colors['dk1'])];
  const { points = title ? 40 : 18, bold } = style ?? {};
  return `font-size:${Math.round(points * scale)}px;line-height:1.2;color:${color};font-weight:${bold ? 700 : 400}`
    + fontCss(theme, title);
}

function shapeHtml(shape: Placed, scene: Scene) {
  const { x, y, width, height } = shape.box;
  const background = fill(shape.fill);
  const frame = `position:absolute;left:${x}%;top:${y}%;width:${width}%;height:${height}%`
    + (background ? `;background:${background}` : '');
  const image = shape.image && scene.images.get(shape.image);
  if (image) return `<img src="${image}" alt="" style="${frame};object-fit:contain">`;
  const text = shape.text.map((line) => `<p style="margin:0;white-space:pre-wrap">${escapeHtml(line)}</p>`).join('');
  if (!text && !background) return '';
  return `<div style="${frame};${textCss(shape.style, shape.placeholder === 'title', scene)}">${text}</div>`;
}

/** Without a box anywhere, stack the text down the slide so no words are lost. */
function fallbackBox(index: number): PptxBox {
  return { x: 5, y: Math.min(80, 5 + index * 20), width: 90, height: 18 };
}

function placed(slide: Slide, scene: Scene): Placed[] {
  // What a master or layout draws outside its placeholders is decoration behind every slide.
  const decor = [...scene.theme?.shapes ?? [], ...scene.layout?.shapes ?? []].filter(({ placeholder }) => !placeholder);
  const seen = new Map<string, number>();
  const own = slide.shapes.map((shape) => {
    const kind = kindOf(shape.placeholder) ?? '';
    const nth = seen.get(kind) ?? 0;
    seen.set(kind, nth + 1);
    return inherit(shape, nth, scene);
  });
  return [...decor, ...own].map((shape, index) => ({ ...shape, box: shape.box ?? fallbackBox(index - decor.length) }));
}

function background(slide: Slide, { theme, layout, images }: Scene) {
  const surfaces = [slide, layout, theme];
  const picture = surfaces.map((surface) => surface?.backgroundImage).find(Boolean);
  const image = picture && images.get(picture);
  const color = surfaces.map((surface) => fill(surface?.background)).find(Boolean) ?? '#FFFFFF';
  return { color, html: image ? `<img src="${image}" alt="" style="position:absolute;width:100%;height:100%;object-fit:cover">` : '' };
}

function slideContent(slide: Slide, index: number, scene: Scene): SlideContent {
  const shapes = placed(slide, scene);
  const behind = background(slide, scene);
  const html = `<div style="position:relative;width:${slideSize.width}px;height:${slideSize.height}px;overflow:hidden;background:${behind.color}">`
    + behind.html + shapes.map((shape) => shapeHtml(shape, scene)).join('') + '</div>';
  if (html.length > maxSlideHtml) throw new CommandRefusal('INPUT', `Slide ${index + 1} has too much content to import.`);
  const title = slide.shapes.find(({ placeholder }) => placeholder === 'title')?.text.join(' ').trim();
  return { layout: 'html', title: (title || `Slide ${index + 1}`).slice(0, 120), notes: slide.notes.join('\n').slice(0, 6000),
    section: '', footnote: '', chrome: false, html };
}

const usedImages = ({ themes, slides }: PptxPresentation) => new Set([...slides, ...themes, ...themes.flatMap(({ layouts }) => layouts)]
  .flatMap(({ backgroundImage, shapes }) => [backgroundImage, ...shapes.map(({ image }) => image)]));

// Other kinds, such as Windows metafiles, can't be shown on a slide.
const pictureTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
// The same length as a real reference, so the size check holds for the finished slides.
const pendingReference = 'LIB:00000000-0000-0000-0000-000000000000';

function pictures(presentation: PptxPresentation, title: string) {
  const used = usedImages(presentation);
  return presentation.images.filter(({ path, mime }) => used.has(path) && pictureTypes.has(mime))
    .map(({ path, mime, bytes }, index) => ({ path, image: { name: `${title} - picture ${index + 1}.${mime.split('/')[1]}`, mime, bytes } }));
}

/** Charts, drawings and unsupported pictures carry nothing a slide can show. */
function omittedCount(slides: PptxPresentation['slides'], shown: ReadonlySet<string>) {
  return slides.flatMap(({ shapes }) => shapes)
    .filter(({ kind, text, image }) => !text.length && (image ? !shown.has(image) : kind !== 'shape')).length;
}

/** Turns a PowerPoint file into HTML slides whose text stays editable. */
export const readPresentation: PresentationReader = async ({ file, saveImages, signal }) => {
  const presentation = await readPptx({ bytes: file.bytes }, { signal });
  const { slides, size } = presentation;
  if (!slides.length) throw new CommandRefusal('INPUT', 'This presentation has no slides.');
  if (slides.length > maxDeckSlides) throw new CommandRefusal('INPUT', `A deck can have up to ${maxDeckSlides} slides.`);
  const title = file.name.replace(/\.(?:pptx|potx)$/iu, '').trim().slice(0, 120) || 'Imported presentation';
  const found = pictures(presentation, title);
  const scale = slideSize.width / size.width;
  const build = (images: ReadonlyMap<string, string>) =>
    slides.map((slide, index) => slideContent(slide, index, { ...themeOf(presentation, slide), images, scale }));
  // Every refusal comes before the pictures are saved, so a refused import leaves nothing behind.
  build(new Map(found.map(({ path }) => [path, pendingReference])));
  signal?.throwIfAborted();
  const references = found.length ? await saveImages(found.map(({ image }) => image)) : [];
  const images = new Map(found.map(({ path }, index) => [path, references[index]!]));
  return { title, slides: build(images), omitted: omittedCount(slides, new Set(images.keys())) };
};
