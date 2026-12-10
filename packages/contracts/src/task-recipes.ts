import { z } from 'zod';
import type { PluginCatalogs } from './plugin-i18n.ts';

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u).max(80);
const key = z.string().regex(/^[a-z][a-zA-Z0-9_]{0,39}$/u);
const placeholder = z.string().regex(/^\{\{[a-z][a-zA-Z0-9_]{0,39}\}\}$/u);
export const recipeTime = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u);
export const recipeWeekday = z.enum(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);
export const recipeRepeat = z.enum(['daily', 'weekdays', 'weekly', 'once']);
export const recipeDate = z.iso.date();
export const recipeBrowserAccess = z.enum(['none', 'read-only']);

export function looksLikeRecipeSecret(value: string): boolean {
  let decoded = value;
  for (let depth = 0; depth < 3; depth++) {
    if (/password|passphrase|credentials?|cookies?|secrets?\s*[.:/]|\b(?:[\w-]*token|[\w-]*key|secret)\s*[:=]|https?:\/\/[^\s/?#]+@|\bbearer\s+\S/i.test(decoded)) return true;
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) return false;
      decoded = next;
    } catch { return false; }
  }
  return true;
}

// DNS and redirects are the browser adapter's responsibility. Normalize IPv4
// literals through WHATWG URL parsing before testing nonpublic address ranges.
const nonPublicIpv4 = /^(?:0\.|10\.|127\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.|192\.(?:0|168)\.|192\.88\.99\.|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|198\.(?:18|19)\.|198\.51\.100\.|203\.0\.113\.|(?:22[4-9]|23\d|24\d|25[0-5])\.)/u;
function publicRecipeHost(host: string) {
  if (host.startsWith('[')) return /^\[[23][0-9a-f]{3}:/iu.test(host) && !/^\[(?:2001:(?:db8|0):|2002:|3fff:)/iu.test(host);
  if (!host.includes('.') || /(?:^|\.)(?:localhost|local|internal|lan|home|test|invalid)$/u.test(host)) return false;
  return !/^\d+\.\d+\.\d+\.\d+$/u.test(host) || !nonPublicIpv4.test(host);
}

export const recipeUrl = z.url({ protocol: /^https$/u }).max(2048).refine((value) => {
  if (!URL.canParse(value)) return false;
  const { username, password, hostname } = new URL(value);
  return !username && !password && !looksLikeRecipeSecret(value) && publicRecipeHost(hostname.toLowerCase().replace(/\.$/u, ''));
}, 'Enter a public HTTPS URL without credentials.');

const safeText = (max: number) => z.string().trim().min(1).max(max).refine((value) => !looksLikeRecipeSecret(value), 'Recipes cannot contain credentials.');
const slotBase = { key, label: safeText(120), required: z.boolean() };
export const recipeSlot = z.discriminatedUnion('type', [
  z.strictObject({ ...slotBase, type: z.literal('url'), default: recipeUrl.optional() }),
  z.strictObject({ ...slotBase, type: z.literal('text'), maxLength: z.number().int().min(1).max(1000).default(120), default: safeText(1000).optional() }),
  z.strictObject({ ...slotBase, type: z.literal('count'), min: z.number().int(), max: z.number().int(), default: z.number().int().optional() }),
  z.strictObject({ ...slotBase, type: z.literal('time'), default: recipeTime.optional() }),
  z.strictObject({ ...slotBase, type: z.literal('weekday'), default: recipeWeekday.optional() }),
  z.strictObject({ ...slotBase, type: z.literal('repeat'), default: recipeRepeat.optional() }),
  z.strictObject({ ...slotBase, type: z.literal('date'), default: recipeDate.optional() }),
]);
export const recipeTemplate = z.strictObject({
  name: safeText(120), prompt: safeText(3000),
  timing: z.strictObject({ kind: z.union([recipeRepeat, placeholder]), time: z.union([recipeTime, placeholder]),
    day: z.union([recipeWeekday, placeholder]).optional(), date: z.union([recipeDate, placeholder]).optional() }),
  browserAccess: recipeBrowserAccess.optional(), engine: slug.optional(),
  limits: z.strictObject({ timeMs: z.number().int().min(1000).max(600_000), tokens: z.number().int().min(1).max(100_000), costMicros: z.literal(0) }).optional(),
  delivery: z.strictObject({ kind: z.literal('desktop') }).optional(),
});
function validSlotBounds(slot: z.output<typeof recipeSlot>) {
  if (slot.type === 'text') return (slot.default?.length ?? 0) <= slot.maxLength;
  if (slot.type !== 'count') return true;
  return slot.min <= slot.max && (slot.default === undefined || (slot.default >= slot.min && slot.default <= slot.max));
}

export const scheduleRecipe = z.strictObject({
  id: slug, version: z.number().int().min(1), title: safeText(120), description: safeText(300),
  icon: slug, category: slug, slots: z.array(recipeSlot).max(6), template: recipeTemplate,
  requires: z.strictObject({ plugin: slug.optional(), tools: z.array(z.string().regex(/^[a-zA-Z0-9_.-]{1,120}$/u)
    .refine((value) => !looksLikeRecipeSecret(value))).max(20).optional() }).optional(),
}).superRefine(({ slots, template }, ctx) => {
  const keys = new Set<string>();
  for (const [index, slot] of slots.entries()) {
    if (keys.has(slot.key) || /password|credential|secret|token|cookie|(?:api_?)?key$|^constructor$|^prototype$/i.test(slot.key) || !validSlotBounds(slot)) {
      ctx.addIssue({ code: 'custom', path: ['slots', index], message: 'Invalid recipe slot.' });
    }
    keys.add(slot.key);
  }
  const references = [template.name, template.prompt, ...Object.values(template.timing)]
    .flatMap((value) => [...(value?.matchAll(/\{\{([^{}]+)\}\}/gu) ?? [])]);
  if (references.some((match) => !keys.has(match[1] ?? ''))) {
    ctx.addIssue({ code: 'custom', path: ['template'], message: 'Unknown template placeholder.' });
  }
});

export const recipeProvenance = z.strictObject({ id: slug, version: z.number().int().min(1),
  source: z.union([z.literal('builtin'), z.templateLiteral(['plugin:', slug])]),
  digest: z.string().regex(/^[a-f0-9]{64}$/u) });
export const recipeValues = z.record(key, z.union([z.string().max(2048), z.number().int()]));
export const recipeListInput = z.strictObject({ category: slug.optional(), includeDisabled: z.boolean().optional() });
export const recipePreviewInput = z.strictObject({ recipeId: slug, values: recipeValues });
export const recipeConfirmInput = z.strictObject({ previewId: z.uuid() });
export type ScheduleRecipe = z.output<typeof scheduleRecipe>;
export type RecipeSlot = z.output<typeof recipeSlot>;
export type RecipeProvenance = z.output<typeof recipeProvenance>;
export type RecipeValues = z.output<typeof recipeValues>;
export type RecipeCatalogEntry = { recipe: ScheduleRecipe; source: RecipeProvenance['source']; sourceLabel: string; enabled: boolean;
  i18n?: PluginCatalogs; disabled?: { reason: 'plugin' | 'tools'; plugin: string }; };
export type RecipePreview = { previewId: string; recipe: RecipeProvenance; values: RecipeValues;
  input: import('./task-schedules.ts').DesktopScheduleInput; summary: string; warnings: string[] };
