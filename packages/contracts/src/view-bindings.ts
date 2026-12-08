import type { ViewBinding, ViewJson } from './views.js';

export type SlotState = { value?: ViewJson; error?: string };
export type SlotData = Readonly<Record<string, SlotState>>;
export const bindingKey = ({ node, slot }: Pick<ViewBinding, 'node' | 'slot'>) => `${node}.${slot}`;
export const isTaskBinding = ({ source }: ViewBinding) => source.kind === 'query' && source.command === 'tasks.list';
