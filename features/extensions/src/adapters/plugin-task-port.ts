import { taskTypeDefinition, type TaskTypeDefinition } from '@difm/contracts';
import { z } from 'zod';
import type { TrashActor } from '../core/ports.ts';
import type { PluginRecord } from './plugins/registry.ts';

const manifest = z.object({
  extensions: z.object({ difm: z.object({ taskTypes: z.array(taskTypeDefinition).max(20).default([]) }).optional() }).optional(),
});

export function taskDefinitions({ content }: { content: string | undefined }) {
  if (content === undefined) return [];
  const definitions = manifest.parse(JSON.parse(content)).extensions?.difm?.taskTypes ?? [];
  if (new Set(definitions.map(({ id }) => id)).size !== definitions.length) throw new Error('Task type IDs must be unique.');
  return definitions;
}

export interface PluginTaskData {
  publish(input: { record: Omit<PluginRecord, 'enabled'>; definitions: TaskTypeDefinition[]; enabledOnInstall?: boolean }): void;
  data(input: { id: string }): { typeId: string; label: string; installed: boolean; count: number }[];
  trash(input: { id: string }, actor: TrashActor): void;
}
