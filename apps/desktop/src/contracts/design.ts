import { z } from 'zod';

export const designChannels = { request: 'difm:design:request', changed: 'difm:design:changed' } as const;

export const deviceFrame = z.enum(['phone', 'tablet', 'desktop']);
export type DeviceFrame = z.infer<typeof deviceFrame>;
/** Device viewports. A screen grows past its viewport to its full content height, up to maxHeight. */
export const frameSizes: Record<DeviceFrame, { width: number; height: number; maxHeight: number }> = {
  phone: { width: 393, height: 852, maxHeight: 2600 }, tablet: { width: 834, height: 1194, maxHeight: 3600 },
  desktop: { width: 1440, height: 900, maxHeight: 6000 },
};

export const designFonts = ['DM Sans', 'Space Grotesk', 'System Sans', 'System Serif', 'System Rounded', 'Mono'] as const;
const hex = z.string().trim().regex(/^#[0-9a-fA-F]{6}$/u, 'Use a six-digit hex color such as #1f6f4a.');
const font = z.enum(designFonts);
export const styleColors = z.strictObject({
  primary: hex, accent: hex, background: hex, surface: hex, ink: hex, muted: hex, border: hex,
});
export const styleGuide = z.strictObject({
  colors: styleColors,
  fonts: z.strictObject({ display: font, body: font }),
  radius: z.number().int().min(0).max(40),
  spacing: z.number().int().min(3).max(8),
  tone: z.string().trim().max(600),
});
export type StyleGuide = z.infer<typeof styleGuide>;
export const defaultStyleGuide: StyleGuide = {
  colors: { primary: '#1f2a24', accent: '#5b8c51', background: '#f6f3ec', surface: '#ffffff', ink: '#1c1f1d', muted: '#6b716c', border: '#e4ded2' },
  fonts: { display: 'Space Grotesk', body: 'DM Sans' }, radius: 16, spacing: 4,
  tone: 'Calm, confident and warm. Short, specific copy.',
};
export const stylePatch = z.strictObject({
  colors: styleColors.partial().optional(), fonts: styleGuide.shape.fonts.partial().optional(),
  radius: styleGuide.shape.radius.optional(), spacing: styleGuide.shape.spacing.optional(), tone: styleGuide.shape.tone.optional(),
});

export const boardTitle = z.string().trim().min(1).max(120);
const id = z.uuid();
const coordinate = z.number().finite().min(-100_000).max(100_000);
export const point = z.strictObject({ x: coordinate, y: coordinate });
const screenHtml = z.string().min(1).max(200_000);
const screenTitle = z.string().trim().min(1).max(80);
const label = z.string().trim().max(400);
const color = z.enum(['yellow', 'blue', 'green', 'pink', 'gray', 'red']);

/** A mark an AI draws over one screen, in screen pixels of the device viewport. */
export const screenMark = z.strictObject({
  kind: z.enum(['box', 'circle', 'arrow', 'note', 'highlight']),
  x: z.number().min(0).max(4000), y: z.number().min(0).max(8000),
  width: z.number().min(0).max(4000).optional(), height: z.number().min(0).max(8000).optional(),
  text: label.optional(), color: color.optional(),
});
export type ScreenMark = z.infer<typeof screenMark> & { id: string };

const endpoint = z.union([z.strictObject({ screenId: id }), point]);
export const sketchItem = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('arrow'), from: endpoint, to: endpoint, label: label.optional(), color: color.optional() }),
  z.strictObject({ type: z.literal('note'), text: label.min(1), near: id.optional(), side: z.enum(['left', 'right', 'top', 'bottom']).optional(), position: point.optional(), color: color.optional() }),
  z.strictObject({ type: z.literal('box'), position: point, width: z.number().min(8).max(20_000), height: z.number().min(8).max(20_000), label: label.optional(), color: color.optional() }),
  z.strictObject({ type: z.literal('text'), text: label.min(1), position: point, size: z.enum(['s', 'm', 'l', 'xl']).optional() }),
]);
export type SketchItem = z.infer<typeof sketchItem>;
/** Stored marks carry resolved board coordinates; arrows keep screen references so they follow screens. */
export type SketchSpec = { id: string } & (
  | { type: 'arrow'; from: { screenId: string } | { x: number; y: number }; to: { screenId: string } | { x: number; y: number }; label?: string; color?: string }
  | { type: 'note'; text: string; x: number; y: number; color?: string }
  | { type: 'box'; x: number; y: number; width: number; height: number; label?: string; color?: string }
  | { type: 'text'; text: string; x: number; y: number; size?: string }
  | { type: 'image'; assetId: string; x: number; y: number; width: number; height: number }
);

/** width and height are board sizes; contentHeight is the rendered page height in device CSS px (at least the viewport). */
export type DesignScreen = {
  id: string; title: string; frame: DeviceFrame; x: number; y: number; width: number; height: number; contentHeight: number;
  html: string; css: string; revision: number; marks: ScreenMark[]; thumbnailRevision: number | null;
};
export type DesignAsset = { id: string; label: string; mime: string; dataUrl: string; width: number; height: number };
export type DesignBoard = {
  id: string; title: string; revision: number; style: StyleGuide; screens: DesignScreen[];
  sketch: unknown[]; marks: SketchSpec[]; assets: DesignAsset[];
};
export type BoardSummary = { id: string; title: string; revision: number; screenCount: number; updatedAt: number; cover: string | null };

const board = { boardId: id };
const screen = { ...board, screenId: id };
const imageSource = z.union([
  z.strictObject({ reference: z.templateLiteral(['LIB:', z.uuid()]) }),
  z.strictObject({ url: z.url({ protocol: /^https$/u }).max(2000) }),
  z.strictObject({ screenId: id }),
  z.strictObject({ dataUrl: z.string().max(6_000_000).regex(/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/u) }),
]);
export const designInputs = {
  boardAddSamples: z.strictObject({}),
  boardCreate: z.strictObject({ title: boardTitle, style: stylePatch.optional() }),
  boardList: z.strictObject({ query: z.string().max(120).optional(), title: z.string().max(120).optional() }),
  boardOpen: z.strictObject({ id, screenId: id.optional(), navigate: z.boolean().optional() }),
  boardGet: z.strictObject({ id }),
  boardRename: z.strictObject({ id, title: boardTitle }),
  boardDelete: z.strictObject({ id }),
  styleSet: z.strictObject({ ...board, style: stylePatch }),
  screenAdd: z.strictObject({ ...board, title: screenTitle, frame: deviceFrame.optional(), html: screenHtml, position: point.optional(), after: id.optional() }),
  screenUpdate: z.strictObject({ ...screen, html: screenHtml.optional(), title: screenTitle.optional(), frame: deviceFrame.optional(), position: point.optional() }),
  screenDuplicate: z.strictObject({ ...screen, title: screenTitle.optional() }),
  screenRemove: z.strictObject(screen),
  screenCapture: z.strictObject({ ...screen, markup: z.boolean().optional() }),
  sketchAdd: z.strictObject({ ...board, items: z.array(sketchItem).min(1).max(40) }),
  imagePlace: z.strictObject({ ...board, source: imageSource, label: label.optional(), position: point.optional(), width: z.number().min(16).max(4000).optional(), onBoard: z.boolean().optional() }),
  annotate: z.strictObject({ ...screen, marks: z.array(screenMark).max(40), replace: z.boolean().optional() }),
  export: z.strictObject({ ...board, format: z.enum(['html', 'react']) }),
  layoutSave: z.strictObject({ ...board, positions: z.array(z.strictObject({ screenId: id, x: coordinate, y: coordinate, width: z.number().min(40).max(8000) })).max(200), sketch: z.array(z.record(z.string(), z.unknown())).max(4000) }),
  thumbnailSave: z.strictObject({ ...screen, revision: z.number().int().positive(), height: z.number().int().min(200).max(6000).optional(), dataUrl: z.string().max(4_000_000).regex(/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/u) }),
  markupSave: z.strictObject({ ...screen, dataUrl: z.string().max(8_000_000).regex(/^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/u), note: z.string().max(4000) }),
} as const;

/** Request types normally map to `design.` + type with dashes replaced by dots. */
export const designRequest = z.discriminatedUnion('type', [
  designInputs.boardAddSamples.extend({ type: z.literal('board-add-samples') }),
  designInputs.boardCreate.extend({ type: z.literal('board-create') }),
  designInputs.boardList.extend({ type: z.literal('board-list') }),
  designInputs.boardOpen.extend({ type: z.literal('board-open') }),
  designInputs.boardGet.extend({ type: z.literal('board-get') }),
  designInputs.boardRename.extend({ type: z.literal('board-rename') }),
  designInputs.boardDelete.extend({ type: z.literal('board-delete') }),
  designInputs.styleSet.extend({ type: z.literal('style-set') }),
  designInputs.screenAdd.extend({ type: z.literal('screen-add') }),
  designInputs.screenUpdate.extend({ type: z.literal('screen-update') }),
  designInputs.screenDuplicate.extend({ type: z.literal('screen-duplicate') }),
  designInputs.screenRemove.extend({ type: z.literal('screen-remove') }),
  designInputs.screenCapture.extend({ type: z.literal('screen-capture') }),
  designInputs.sketchAdd.extend({ type: z.literal('sketch-add') }),
  designInputs.imagePlace.extend({ type: z.literal('image-place') }),
  designInputs.annotate.extend({ type: z.literal('annotate') }),
  designInputs.export.extend({ type: z.literal('export') }),
  designInputs.layoutSave.extend({ type: z.literal('layout-save') }),
  designInputs.thumbnailSave.extend({ type: z.literal('thumbnail-save') }),
  designInputs.markupSave.extend({ type: z.literal('markup-save') }),
]);
export type DesignRequest = z.infer<typeof designRequest>;
export const designBoardAddSamples = 'design.board.addSamples';
export const designCommandId = (type: DesignRequest['type']) => type === 'board-add-samples' ? designBoardAddSamples : 'design.' + type.replaceAll('-', '.');
export const designBoardHash = (id: string) => `#/design/${id}`;

export type DesignExport = { name: string; libraryId: string; files: string[]; zipBase64?: string };
type DesignReplies = {
  'board-list': BoardSummary[]; 'board-get': DesignBoard; 'board-create': { id: string; title: string };
  'board-add-samples': { id: string; title: string; route: string };
  'export': DesignExport; 'markup-save': { id: string }; 'image-place': { assetId: string; token: string };
};
export type DesignReply<C extends DesignRequest> = C['type'] extends keyof DesignReplies ? DesignReplies[C['type']] : unknown;

export interface DesignBridge {
  request: <C extends DesignRequest>(input: C) => Promise<DesignReply<C>>;
  onChanged: (input: { listener: () => void }) => () => void;
}
