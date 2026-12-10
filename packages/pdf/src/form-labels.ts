import type { PdfField, PdfFormWidget, PdfLayoutText, PdfPageLayout } from './form-types.js';

function cleaned(name: string) {
  return name.replace(/\[\d+\]/gu, '').replace(/([a-z])([A-Z])/gu, '$1 $2').replace(/[_.-]+/gu, ' ').trim();
}

function fieldName(name: string) {
  const parts = name.split('.');
  const readable = parts.map(cleaned).filter((part) => part && !/^(?:topmost subform|subform\s*\d*|page\s*\d+|[a-z]{1,3}\s*\d+(?:\s+\d+)*)$/iu.test(part));
  return readable.at(-1) ?? (cleaned(parts.at(-1) ?? name) || 'Field');
}

function distance({ x, y, width, height }: PdfFormWidget, run: PdfLayoutText) {
  const right = run.x - x - width;
  const left = x - run.x - run.width;
  const above = y - run.y - run.height;
  const below = run.y - y - height;
  return { right, below, horizontal: Math.max(0, right, left), vertical: Math.max(0, above, below) };
}

function labelCandidate(widget: PdfFormWidget, run: PdfLayoutText, button: boolean) {
  const text = run.text.trim().replace(/\s+/gu, ' ');
  if (!/\p{L}/u.test(text) || text.length > 200) return;
  const { right, below, horizontal, vertical } = distance(widget, run);
  if (horizontal > 0.18 || vertical > 0.065) return;
  if (button) return { text, score: buttonScore(widget, run, { right, horizontal, vertical }) };
  // Text printed inside a widget can be its old value. Prefer headings above it and labels to the left.
  if (horizontal === 0 && vertical === 0 && isInside(widget, run)) return;
  return { text, score: textScore({ below, right, horizontal, vertical }) };
}

function textScore({ below, right, horizontal, vertical }: ReturnType<typeof distance>) {
  return horizontal + vertical * 2 + (below > 0.004 ? 0.04 : 0) + (right > 0.004 ? 0.03 : 0);
}

function buttonScore({ y, height }: PdfFormWidget, run: PdfLayoutText, { right, horizontal, vertical }: Omit<ReturnType<typeof distance>, 'below'>) {
  const row = Math.abs(run.y + run.height / 2 - y - height / 2);
  return row <= Math.max(0.009, height * 0.65) && right >= -0.004
    ? Math.max(right, 0) + row : 0.19 + horizontal + vertical * 2;
}

function isInside({ x, y, height }: PdfFormWidget, run: PdfLayoutText) {
  return run.x >= x && run.y >= y && run.y + run.height <= y + height;
}

function nearest(widget: PdfFormWidget, runs: readonly PdfLayoutText[], button: boolean) {
  const candidates = runs.flatMap((run) => labelCandidate(widget, run, button) ?? []);
  return candidates.sort((a, b) => a.score - b.score)[0]?.text;
}

function labelWidget(widget: PdfFormWidget, field: PdfField, runs: readonly PdfLayoutText[], fallback: string) {
  const button = field.type === 'checkbox' || field.type === 'radio';
  const nearby = button || (!widget.label && !field.label) ? nearest(widget, runs, button) : undefined;
  const label = widget.label ?? field.label ?? nearby ?? fallback;
  const optionLabel = button ? optionName(widget, nearby, label) : undefined;
  return { ...widget, label, optionLabel };
}

function optionName(widget: PdfFormWidget, nearby: string | undefined, label: string) {
  return nearby ?? (widget.option && cleaned(widget.option)) ?? label;
}

export function labelFormFields(fields: readonly PdfField[], pages: readonly PdfPageLayout[] = []): PdfField[] {
  const text = new Map(pages.map((page) => [page.page, page.text]));
  return fields.map((field) => {
    const fallback = fieldName(field.name);
    const widgets = field.widgets?.map((widget) => labelWidget(widget, field, text.get(widget.page) ?? [], fallback));
    const optionLabels = field.type === 'radio'
      ? field.options.map((option) => widgets?.find((widget) => widget.option === option)?.optionLabel ?? cleaned(option))
      : field.optionLabels;
    return { ...field, label: field.label ?? widgets?.[0]?.label ?? fallback, widgets, optionLabels };
  });
}
