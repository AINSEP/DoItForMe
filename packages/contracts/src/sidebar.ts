import { addDefaultIds, SORTABLE_ORDER_VERSION, type SortableOrder } from '@jini-ai/ui/sortable';
import { z } from 'zod';

export const sidebarSectionLabels = {
  work: 'Work', office: 'Office', tasks: 'Tasks', files: 'Files', studio: 'Studio',
  addons: 'Add-ons', administration: 'Administration', custom: 'Custom', pinnedViews: 'Pinned views',
} as const;
export const sidebarSection = z.enum(Object.keys(sidebarSectionLabels) as (keyof typeof sidebarSectionLabels)[]);
export type SidebarSection = z.infer<typeof sidebarSection>;
export const sidebarSectionByLabel = new Map(Object.entries(sidebarSectionLabels)
  .map(([id, label]) => [label, id as SidebarSection] as [string, SidebarSection]));

const itemId = z.string().min(1).max(200);
const sectionIds = Object.keys(sidebarSectionLabels) as SidebarSection[];

/** The stored sidebar order: the versioned `@difm/sortable-nav` format, with sections as groups. */
// `@difm/sortable-nav` now ships as `@jini-ai/ui/sortable`; the stored format and its version are unchanged.
export const versionedSidebarOrder = z.strictObject({
  version: z.literal(SORTABLE_ORDER_VERSION),
  groups: z.array(z.strictObject({ id: itemId, items: z.array(itemId) })),
});
export type SidebarOrder = SortableOrder;
export const defaultSidebarOrder: SidebarOrder = { version: SORTABLE_ORDER_VERSION, groups: [] };

/** The order saved before 2026-12-02: a section list plus item lists by section. */
const legacySidebarOrder = z.strictObject({
  sections: z.array(sidebarSection),
  items: z.partialRecord(sidebarSection, z.array(itemId)),
});

/**
 * Sections the old order left out kept their default place, so they are added beside their default
 * neighbors (the label table is in default order). Item lists carry over as they were.
 */
export function migrateSidebarOrder({ sections, items }: z.infer<typeof legacySidebarOrder>): SidebarOrder {
  const order = addDefaultIds({ saved: sections, defaults: sectionIds });
  return { version: SORTABLE_ORDER_VERSION, groups: order.map((id) => ({ id, items: items[id as SidebarSection] ?? [] })) };
}

/** Reads either format; the old one is migrated on read and written back in the new one on the next move. */
export const sidebarOrder = z.union([versionedSidebarOrder, legacySidebarOrder.transform(migrateSidebarOrder)]);

const position = z.enum(['before', 'after']);
export const sidebarMove = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('section'), section: sidebarSection, anchor: sidebarSection, position }),
  z.strictObject({ kind: z.literal('item'), item: itemId, section: sidebarSection, anchor: itemId.optional(), position: position.default('after') }),
]);
export type SidebarMove = z.input<typeof sidebarMove>;

export const sidebarRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('move'), move: sidebarMove }),
  z.strictObject({ action: z.literal('reset') }),
]);
export type SidebarRequest = z.input<typeof sidebarRequest>;
