import type { PdfField, PdfFormWidget, PdfLayoutText, PdfPageLayout } from './index.js';

function cleaned(name: string) {
  return name.replace(/\[\d+\]/gu, '').replace(/([a-z])([A-Z])/gu, '$1 $2').replace(/[_.-]+/gu, ' ').trim();
}

function fieldName(name: string) {
  const parts = name.split('.');
  const readable = parts.map(cleaned).filter((part) => part && !/^(?:topmost subform|subform\s*\d*|page\s*\d+|[a-z]{1,3}\s*\d+(?:\s+\d+)*)$/iu.test(part));
  return readable.at(-1) ?? (cleaned(parts.at(-1) ?? name) || 'Field');
}

function nearest(widget: PdfFormWidget, runs: readonly PdfLayoutText[], button: boolean) {
  const { x, y, width, height } = widget;
  const candidates = runs.flatMap((run) => {
    const text = run.text.trim().replace(/\s+/gu, ' ');
    if (!/\p{L}/u.test(text) || text.length > 200) return [];
    const right = run.x - x - width;
    const left = x - run.x - run.width;
    const above = y - run.y - run.height;
    const below = run.y - y - height;
    const row = Math.abs(run.y + run.height / 2 - y - height / 2);
    const horizontal = Math.max(0, right, left);
    const vertical = Math.max(0, above, below);
    if (horizontal > 0.18 || vertical > 0.065) return [];
    if (button && row <= Math.max(0.009, height * 0.65) && right >= -0.004) return [{ text, score: Math.max(right, 0) + row }];
    if (button) return [{ text, score: 0.19 + horizontal + vertical * 2 }];
    // Text printed inside a widget can be its old value. Prefer headings above it and labels to the left.
    if (horizontal === 0 && vertical === 0 && run.x >= x && run.y >= y && run.y + run.height <= y + height) return [];
    return [{ text, score: horizontal + vertical * 2 + (below > 0.004 ? 0.04 : 0) + (right > 0.004 ? 0.03 : 0) }];
  });
  return candidates.sort((a, b) => a.score - b.score)[0]?.text;
}

export function labelFormFields(fields: readonly PdfField[], pages: readonly PdfPageLayout[] = []): PdfField[] {
  const text = new Map(pages.map((page) => [page.page, page.text]));
  return fields.map((field) => {
    const button = field.type === 'checkbox' || field.type === 'radio';
    const fallback = fieldName(field.name);
    const widgets = field.widgets?.map((widget) => {
      const runs = text.get(widget.page) ?? [];
      const nearby = button || (!widget.label && !field.label) ? nearest(widget, runs, button) : undefined;
      const label = widget.label ?? field.label ?? nearby ?? fallback;
      const optionLabel = button ? nearby ?? (widget.option && cleaned(widget.option)) ?? label : undefined;
      return { ...widget, label, optionLabel };
    });
    const optionLabels = field.type === 'radio'
      ? field.options.map((option) => widgets?.find((widget) => widget.option === option)?.optionLabel ?? cleaned(option))
      : field.optionLabels;
    return { ...field, label: field.label ?? widgets?.[0]?.label ?? fallback, widgets, optionLabels };
  });
}
