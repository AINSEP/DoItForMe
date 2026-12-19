import { revisionBinding, CommandRefusal, defineCommand, jsonOutput, type Command } from '@difm/commands';
import type { CommandCaller } from '@difm/contracts';
import { learningDecideInput, learningEditInput, learningEventId, learningFeedInput, learningSettingsUpdate, type LearningEvent } from '@difm/contracts/learning';
import { z } from 'zod';
import type { LearningService } from '../adapters/service.js';
import { LearningError } from '../adapters/service.js';

type Caller = CommandCaller;
const command = defineCommand<Caller>();
const nothing = z.strictObject({});
const sampleId = '00000000-0000-4000-8000-000000000001';

export type LearningCommandPorts = {
  service: LearningService;
  /** The model the background review would use now, for display. Null when the engine is not ready. */
  reviewModel: () => string | null;
};

function refuse<T>(work: () => T): T {
  try { return work(); } catch (error) {
    if (error instanceof LearningError) throw new CommandRefusal('INPUT', error.message);
    throw error;
  }
}

const summary = (event: LearningEvent) => `${event.action === 'added' ? 'Remember' : 'Change to'}: ${(event.afterText ?? '').slice(0, 300)}`;

export function buildLearningCommands({ service, reviewModel }: LearningCommandPorts): Command<Caller>[] {
  const state = () => ({ ...service.settings(), effectiveModel: reviewModel() });
  return [
    command({ output: jsonOutput, id: 'learning.feed', risk: 'read', input: learningFeedInput, example: { status: 'pending' },
      description: 'List what the assistant learned from chats, newest first, with each entry\'s id, text, status (applied, pending, rejected, undone), risk and canUndo. Filter by status "pending" for the Needs review list. Use it before undoing, editing or deciding.',
      apply: (input) => service.feed(input) }),
    command({ output: jsonOutput, id: 'learning.get', risk: 'read', input: learningEventId, example: { id: sampleId },
      description: 'Read one learning entry: before and after text, why it was risky or safe, and the chat it came from.',
      apply: ({ id }) => refuse(() => service.get({ id })) }),
    command({ output: jsonOutput, id: 'learning.undo', risk: 'local-reversible', input: learningEventId, example: { id: sampleId },
      description: 'Undo something the assistant learned (removes the memory it added, or restores the text before an edit). Use when the user says a learned thing is wrong. Read learning.feed for the id.',
      apply: ({ id }) => refuse(() => service.undo({ id })) }),
    command({ output: jsonOutput, id: 'learning.edit', risk: 'local-reversible', input: learningEditInput, example: { id: sampleId, text: 'The user prefers short replies.' },
      description: 'Change the text of something the assistant learned (an applied entry or one waiting for review). The memory write rules still apply.',
      apply: ({ id, text }) => refuse(() => service.edit({ id, text })) }),
    command({ output: jsonOutput, id: 'learning.decide', risk: 'external', riskFor: (_, { actor }) => actor === 'user' ? 'local-reversible' : 'external',
      input: learningDecideInput, example: { id: sampleId, accept: true },
      description: 'Accept or reject something waiting in Needs review. Risky learned items (anything about sending, approvals, money or logins) only apply after the user accepts. Chat decisions require user confirmation.',
      approvalBinding: revisionBinding('1', 'learning.decide', learningDecideInput, ({ id }) => JSON.stringify(refuse(() => service.get({ id })))),
      approval: ({ id, accept }) => {
        const event = refuse(() => service.get({ id }));
        return { title: accept ? 'Let the assistant remember this?' : 'Discard this suggestion?', detail: summary(event), confirmLabel: accept ? 'Remember' : 'Discard' };
      },
      apply: ({ id, accept }) => refuse(() => service.decide({ id, accept })) }),
    command({ output: jsonOutput, id: 'learning.settings.get', risk: 'read', input: nothing, example: {},
      description: 'Read the Learning settings: auto-apply on or off, paused, the daily review cap, reviews used today and the model used for background review.',
      apply: () => state() }),
    command({ output: jsonOutput, id: 'learning.settings.set', risk: 'local-reversible', input: learningSettingsUpdate, example: { autoApply: false },
      description: 'Change Learning settings: autoApply (apply safe memories without asking), paused (stop background review), dailyCap (1 to 100 reviews a day), reviewModel and reviewReasoning (null uses the cheaper default of the engine).',
      apply: (patch) => { service.saveSettings(patch); return state(); } }),
  ];
}
