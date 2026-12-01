import type { ChatMessage } from '@jini-ai/chat';
import { z } from 'zod';
import { dataViewComponentId, uiBlock } from '../contracts/chat-ui.ts';
import { readChatSurface } from '../contracts/chat-ui-events.ts';
import type { PluginContributions } from '../contracts/plugin-contributions.ts';

type Upgrade = NonNullable<PluginContributions['surfaceUpgrades']>[number];
type Block = z.output<typeof uiBlock>;
type RecordValue = Record<string, unknown>;
const object = z.record(z.string(), z.unknown());
const text = z.string().trim().min(1).max(120);
const numeric = z.number();

function asCell(value: unknown) {
  if (typeof value === 'string') return value.slice(0, 240);
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function chartBlocks({ records, config, unit }: { records: RecordValue[]; config: Upgrade; unit?: string }): unknown[] {
  const { chart } = config;
  if (!chart) return [];
  const rows = records.flatMap((row) => {
    const name = text.safeParse(row[chart.name]);
    const value = numeric.safeParse(row[chart.value]);
    const comparison = chart.comparison ? numeric.safeParse(row[chart.comparison]) : undefined;
    return name.success && value.success ? [{ name: name.data, value: value.data, comparison: comparison?.data }] : [];
  });
  return rows.length ? [{ type: 'chart', style: 'line', unit, series: chart.series, comparisonSeries: chart.comparisonSeries, rows }] : [];
}

function upgradeBlock({ config, raw }: { config: Upgrade; raw: RecordValue }): Block[] | undefined {
  const items = z.array(object).min(1).max(24).safeParse(raw[config.rows]);
  if (!items.success) return;
  const unit = config.unitField ? text.safeParse(raw[config.unitField]).data : undefined;
  const displayUnit = unit && `${config.unitPrefix ?? ''}${unit}`.slice(0, 12);
  const columns = config.columns.map(({ label, showUnit }) => showUnit && displayUnit ? `${label} (${displayUnit})` : label);
  const rows = items.data.map((row) => config.columns.map(({ field }) => asCell(row[field])));
  const source = config.source && raw[config.source.field];
  const blocks: unknown[] = [{ type: 'table', title: raw['title'], columns, rows },
    ...chartBlocks({ records: items.data, config, unit: displayUnit }),
    ...(source ? [{ type: 'link', label: config.source?.label, url: source }] : [])];
  const parsed = z.array(uiBlock).safeParse(blocks);
  return parsed.data;
}

function upgradeRoot({ root, upgrades }: { root: unknown; upgrades: ReadonlyMap<string, Upgrade> }) {
  const parsed = z.looseObject({ component: z.literal(dataViewComponentId), blocks: z.array(z.unknown()) }).safeParse(root);
  if (!parsed.success) return root;
  const blocks = parsed.data.blocks.flatMap((block) => {
    const record = object.safeParse(block);
    const kind = record.data?.['type'];
    if (!record.success || typeof kind !== 'string') return [block];
    const config = upgrades.get(kind);
    return config ? upgradeBlock({ config, raw: record.data }) ?? [block] : [block];
  });
  return blocks.length <= 6 ? { ...parsed.data, blocks } : root;
}

export function upgradeChatSurfaces({ messages, definitions }: { messages: ChatMessage[]; definitions: Upgrade[] }): ChatMessage[] {
  if (!definitions.length) return messages;
  const upgrades = new Map(definitions.map((config) => [config.blockType, config]));
  return messages.map((message) => message.events ? { ...message, events: message.events.map((event) => {
    if (event.kind !== 'ext' || event.name !== 'a2ui') return event;
    const data = readChatSurface({ event });
    if (!data || !('updateComponents' in data)) return event;
    const { updateComponents } = data;
    const components = updateComponents.components.map((root) => upgradeRoot({ root, upgrades }));
    return { ...event, data: { ...data, updateComponents: { ...updateComponents, components } } };
  }) } : message);
}
