import type { IColorStyle, IStyleData } from '@univerjs/core';
import type { Alignment, Color, Fill, Font, Style } from 'exceljs';

// Only what both sides can express is converted. Everything else (borders, theme colours, pattern fills,
// indent, protection) stays on the original file's style and travels with the cell.
const across = ['left', 'center', 'right', 'justify'] as const;
const down = ['top', 'middle', 'bottom'] as const;
const wrapped = 3;

function compact<T extends object>(value: T) {
  const entries = Object.entries(value).filter(([, entry]) => entry !== undefined);
  return entries.length ? Object.fromEntries(entries) as T : undefined;
}

function cssColor(color?: Partial<Color>) {
  return color?.argb ? { rgb: `#${color.argb.slice(-6)}` } : undefined;
}

function argb(rgb: IColorStyle['rgb']) {
  if (!rgb) return undefined;
  const hex = /^#?([0-9a-f]{6})$/iu.exec(rgb)?.[1];
  if (hex) return `FF${hex.toUpperCase()}`;
  const channels = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/iu.exec(rgb)?.slice(1);
  return channels && 'FF' + channels.map((part) => Number(part).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function toggle(on: boolean | undefined) { return on ? 1 as const : undefined; }

function gridFont(font: Partial<Font> = {}): IStyleData {
  const line = (on: boolean) => on ? { s: 1 as const } : undefined;
  return compact({ bl: toggle(font.bold), it: toggle(font.italic), ul: line(Boolean(font.underline)), st: line(Boolean(font.strike)),
    fs: font.size, ff: font.name, cl: cssColor(font.color) }) ?? {};
}

function gridPosition<T extends string>(values: readonly T[], value: string | undefined) {
  const index = values.indexOf(value as T);
  return index < 0 ? undefined : index + 1;
}

export function toGridStyle({ font, fill, alignment, numFmt }: Partial<Style>): IStyleData | undefined {
  return compact<IStyleData>({
    ...gridFont(font),
    bg: fill?.type === 'pattern' && fill.pattern === 'solid' ? cssColor(fill.fgColor) : undefined,
    ht: gridPosition(across, alignment?.horizontal),
    vt: gridPosition(down, alignment?.vertical),
    tb: alignment?.wrapText ? wrapped : undefined,
    n: numFmt && numFmt !== 'General' ? { pattern: numFmt } : undefined,
  });
}

function fileFont(style: IStyleData): Partial<Font> {
  const color = argb(style.cl?.rgb);
  const flag = (value: number | undefined) => value === undefined ? undefined : value === 1;
  return compact({ bold: flag(style.bl), italic: flag(style.it), underline: flag(style.ul?.s), strike: flag(style.st?.s),
    size: style.fs, name: style.ff ?? undefined, color: color ? { argb: color } : undefined }) ?? {};
}

function fileAlignment({ ht, vt, tb }: IStyleData): Partial<Alignment> {
  return compact<Partial<Alignment>>({ horizontal: ht ? across[ht - 1] : undefined, vertical: vt ? down[vt - 1] : undefined,
    wrapText: tb === wrapped ? true : undefined }) ?? {};
}

/** Remove what the grid carries, so clearing it on screen also clears it in the file. */
export function withoutGridStyle({ font, fill, alignment, numFmt: _numFmt, ...rest }: Partial<Style>): Partial<Style> {
  const { bold: _bold, italic: _italic, underline: _underline, strike: _strike, size: _size, name: _name, color, ...otherFont } = font ?? {};
  const { horizontal: _horizontal, vertical: _vertical, wrapText: _wrap, ...otherAlignment } = alignment ?? {};
  const solid = fill?.type === 'pattern' && fill.pattern === 'solid' && Boolean(fill.fgColor?.argb);
  return { ...rest, ...compact({ font: compact({ ...otherFont, color: color?.argb ? undefined : color }),
    alignment: compact(otherAlignment), fill: solid ? undefined : fill }) };
}

/** Lay the grid's style over what the cell already has. Returns a new object: ExcelJS shares style objects. */
export function withGridStyle(base: Partial<Style>, style: IStyleData): Partial<Style> {
  const background = argb(style.bg?.rgb);
  const fill: Fill | undefined = background ? { type: 'pattern', pattern: 'solid', fgColor: { argb: background } } : base.fill;
  return { ...base, ...compact({ font: compact({ ...base.font, ...fileFont(style) }),
    alignment: compact({ ...base.alignment, ...fileAlignment(style) }), fill, numFmt: style.n?.pattern ?? base.numFmt }) };
}
