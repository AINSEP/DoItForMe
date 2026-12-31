import { revisionBinding, CommandRefusal, defineCommand, jsonOutput, type Command } from '@difm/commands';
import type { CommandCaller } from '@difm/contracts';
import { learningDecideInput, learningEditInput, learningEventId, learningFeedInput, learningSettingsUpdate, type LearningEvent } from '@difm/contracts/learning';
import { z } from 'zod';
import type { LearningService } from '../adapters/service.js';
import { LearningError } from '../core/learning-error.js';

type Caller = CommandCaller;
const command = defineCommand<Caller>();
const nothing = z.strictObject({});
const sampleId = '00000000-0000-4000-8000-000000000001';

export type LearningCommandPorts = {
  service: LearningService;
  /** The model the background review would use now, for display. Null when the engine is not ready. */
  reviewModel: () => string | null | Promise<string | null>;
};

function refused(error: unknown): never {
  if (error instanceof LearningError) throw new CommandRefusal('INPUT', error.message);
  throw error;
}

function refuse<T>(work: () => T): T {
  try {
    const result = work();
    return result instanceof Promise ? result.catch(refused) as T : result;
  } catch (error) { return refused(error); }
}

/** A skill change the rules held back is for the person alone to accept. */
function personAccepts(event: LearningEvent, accept: boolean) {
  if (event.kind !== 'memory' && accept) throw new CommandRefusal('HUMAN_REQUIRED', 'Only you can accept a skill change. Open Learning or Skills and choose Accept.');
}

const summary = (event: LearningEvent) => event.kind === 'curator' ? `Archive the skill: ${event.targetKey.replace(/^learned:/u, '')}`
  : `${event.action === 'added' ? 'Remember' : 'Change to'}: ${event.afterText ?? ''}`;

// Undoing a learned memory deletes it for good, so the assistant asks first. A skill is only archived.
function undoReview(service: LearningService, commandId: string, group: boolean) {
  const removed = (id: string) => refuse(() => service.undoDeletes({ id, group }));
  return {
    riskFor: ({ id }: { id: string }, { actor }: Caller) =>
      actor === 'agent' && removed(id).length ? 'destructive' as const : 'local-reversible' as const,
    approvalBinding: revisionBinding('1', commandId, learningEventId, ({ id }) => JSON.stringify(removed(id))),
    approval: ({ id }: { id: string }) => ({ title: 'Delete saved memory?', confirmLabel: 'Delete memory',
      detail: `${removed(id).map(({ text }) => text).join('\n')}\n\nUndo deletes what was learned here. It cannot be restored.` }),
  };
}

export function buildLearningCommands({ service, reviewModel }: LearningCommandPorts): Command<Caller>[] {
  const state = async () => ({ ...service.settings(), effectiveModel: await reviewModel() });
  return [
    command({ output: jsonOutput, id: 'learning.feed', risk: 'read', input: learningFeedInput, example: { status: 'pending' },
      description: 'List what the assistant learned from chats, newest first, including applied, pending, rejected, and undone entries.\nUse when: Checking what the assistant recently learned, viewing items waiting in Needs review (status "pending"), reading the latest tidy-up entries with kind "curator" (riskReasons includes "unused" or "overlap:learned:<kept skill>"), or finding an entry id before calling learning.get, learning.edit, learning.undo, or learning.decide.\nDon\'t use when: Reading full details of one known entry — use learning.get instead; searching or editing saved memories directly — use memory.list or memory.search instead.\nArguments: Optional status ("applied", "pending", "rejected", "undone"), kind ("memory", "skill", "curator"), query (text filter, max 240 chars), messageId, runId, targetKey (a memory id, for the history of one memory), and offset (non-negative integer). Omit all to list the newest entries.\nReturns: Object with events (array of entries with id, kind, action, targetKey, beforeText, afterText, risk, riskReasons, status, trigger, createdAt, decidedAt, canUndo), nextOffset (number or null), and pendingCount.\nSide effects: None (read-only; backfills feed records if needed).\nFails when: Throws CommandRefusal with code INPUT on invalid arguments or unknown fields, or UNAVAILABLE if disabled.\nKeywords: learning feed, what was learned, needs review, learned history. Examples: "What have you learned from our chats?"; "Show me items waiting for my review".',
      apply: (input) => service.feed(input) }),
    command({ output: jsonOutput, id: 'learning.get', risk: 'read', input: learningEventId, example: { id: sampleId },
      description: 'Read one learning entry with its before and after text, risk reasons, and source chat metadata.\nUse when: Inspecting full details of a specific learning entry after getting its id from learning.feed.\nDon\'t use when: Listing or filtering multiple learning entries — use learning.feed instead.\nArguments: id (required string, 1-120 chars; obtain from learning.feed).\nReturns: LearningEvent with id, groupId, kind, action, targetKey, beforeText, afterText, risk, riskReasons, status, trigger, sourceRunId, sourceConversationId, sourceMessageId, createdAt, decidedAt, undoOf, and canUndo.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if id is invalid or the learning entry no longer exists, or UNAVAILABLE if disabled.\nKeywords: inspect learned item, learning details, risk reasons, source chat. Examples: "Show me the full details of that learned item"; "Why was this learning suggestion marked risky?".',
      apply: ({ id }) => refuse(() => service.get({ id })) }),
    command({ output: jsonOutput, id: 'learning.undo', risk: 'local-reversible', input: learningEventId, example: { id: sampleId },
      ...undoReview(service, 'learning.undo', false),
      description: 'Undo an applied learned change: a memory, a change to a skill the assistant learned, or the archiving of one. Deleting a learned memory runs after owner approval in chat.\nUse when: The user says an automatically learned memory or skill change is wrong and wants it reverted.\nDon\'t use when: Rejecting a pending suggestion in Needs review — use learning.decide with accept: false instead; rewording a learned entry — use learning.edit instead.\nArguments: id (required string, 1-120 chars; obtain from learning.feed where status is "applied" and canUndo is true).\nReturns: Updated LearningEvent with status "undone", decidedAt timestamp, and canUndo set to false.\nSide effects: Deletes the added memory or restores its previous text; for a skill, restores the exact earlier version or archives a new skill; for a curator entry, brings the archived skill back. Settles the entry as undone. Never overwrites something changed later.\nFails when: Throws CommandRefusal with code INPUT if the entry does not exist, is not an applied change, was modified later (undo the later change first), or the write fails; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: undo learning, revert learned memory, forget learned item, wrong memory. Examples: "Undo that thing you just learned about me"; "Revert the preference you saved from our last chat".',
      apply: ({ id }) => refuse(() => service.undo({ id })) }),
    command({ output: jsonOutput, id: 'learning.undo_group', risk: 'local-reversible', input: learningEventId, example: { id: sampleId },
      ...undoReview(service, 'learning.undo_group', true),
      description: 'Undo every applied learned memory and skill change that came from the same reply as one learning entry. Deleting a learned memory runs after owner approval in chat.\nUse when: The user says everything the assistant just learned from one reply is wrong.\nDon\'t use when: Only one entry is wrong — use learning.undo instead.\nArguments: id of any learning entry from that reply.\nReturns: Object with undone, the number of entries reversed.\nSide effects: Reverses added memories and skill changes; entries changed since they were learned stay as they are.\nFails when: Throws CommandRefusal with code INPUT when the entry does not exist or nothing from that reply can be undone.\nKeywords: undo all, forget that reply, revert learned group. Examples: "Undo everything you learned from that"; "Forget everything you learned from that reply".',
      apply: ({ id }) => refuse(() => service.undoGroup({ id })) }),
    command({ output: jsonOutput, id: 'learning.curate', risk: 'local-reversible', input: nothing, example: {},
      description: 'Tidy the skills the assistant learned from chats now: archive the ones unused for a long time and suggest archiving near-duplicates.\nUse when: The user asks to clean up, curate, tidy or merge learned skills.\nDon\'t use when: Reading what an earlier tidy-up did — use learning.feed with kind "curator" instead; removing one particular skill or a skill the user wrote or installed.\nArguments: None (empty object {}).\nReturns: Object with archived (skill names archived now) and waiting (skill names with a suggestion in Needs review). Both empty means there is nothing new to tidy.\nSide effects: Adds one Learning entry per skill and archives unused ones, unless auto-apply is off. Never deletes or merges; learning.undo brings a skill back. Never touches hand-written, edited or installed skills.\nFails when: Throws CommandRefusal with code INPUT if extra fields are supplied, or UNAVAILABLE if disabled.\nKeywords: curate skills, tidy learned skills, archive unused, duplicate skills. Examples: "Clean up the skills you learned"; "Do any of your learned skills overlap?".',
      apply: () => refuse(() => service.curate()) }),
    command({ output: jsonOutput, id: 'learning.edit', risk: 'local-reversible', input: learningEditInput, example: { id: sampleId, text: 'The user prefers short replies.' },
      description: 'Edit the text of an applied or pending learned memory entry.\nUse when: The user wants to correct or refine the wording of a learned memory that is already applied or waiting in Needs review.\nDon\'t use when: Completely reverting an applied entry — use learning.undo instead; approving or discarding a pending entry without rewriting it — use learning.decide instead.\nArguments: id (required string, 1-120 chars; obtain from learning.feed) and text (required string, 1-500 chars; replacement memory text subject to memory write rules).\nReturns: Updated pending LearningEvent for a pending entry, or a new manual "edited" LearningEvent with beforeText and afterText for an applied entry.\nSide effects: Updates the backing memory text and either updates the pending entry text or records a new applied edit entry. Does not approve a pending entry.\nFails when: Throws CommandRefusal with code INPUT if id or text is invalid, the entry is missing or not a current applied/pending memory, the backing memory is gone, or memory write rules reject the text; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: edit learning, fix learned wording, correct memory, update suggestion. Examples: "Change that learned note to say I prefer short replies"; "Fix the wording on that pending memory".',
      apply: ({ id, text }) => refuse(() => service.edit({ id, text })) }),
    command({ output: jsonOutput, id: 'learning.decide', approvalCopy: { title: 'Answer this suggestion?', summary: 'Keeps or discards what the assistant proposed to remember.', actionVerb: 'Confirm' }, risk: 'external', riskFor: (_, { actor }) => actor === 'user' ? 'local-reversible' : 'external',
      input: learningDecideInput, example: { id: sampleId, accept: true },
      description: 'Accept or reject a pending learning entry waiting in Needs review.\nUse when: The user wants to approve or discard a pending learning suggestion, such as a risky item about sending, approvals, money, or logins.\nDon\'t use when: Undoing an already-applied entry — use learning.undo instead; editing the wording of a pending entry — use learning.edit instead.\nArguments: id (required string, 1-120 chars; obtain from learning.feed with status "pending") and accept (required boolean; true to remember, false to discard).\nReturns: Settled LearningEvent with status "applied" or "rejected" and decidedAt timestamp.\nSide effects: Accepts or rejects the candidate memory or skill proposal and updates the learning entry status. A skill change or tidy-up (kind "skill" or "curator") can only be rejected by the assistant; accepting it is for the person. Requires user confirmation when invoked by the agent.\nFails when: Throws CommandRefusal with code INPUT if the entry is missing, not pending, its candidate memory is gone, or the memory write fails; CHANGED if the entry changed during approval; CommandApprovalError if declined or cancelled; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: approve learning, reject suggestion, needs review, accept memory. Examples: "Approve that pending memory suggestion"; "Discard the risky item waiting in Needs review".',
      approvalBinding: revisionBinding('1', 'learning.decide', learningDecideInput, ({ id }) => JSON.stringify(refuse(() => service.get({ id })))),
      approval: ({ id, accept }) => {
        const event = refuse(() => service.get({ id }));
        personAccepts(event, accept);
        return { title: accept ? 'Let the assistant remember this?' : 'Discard this suggestion?', detail: summary(event), confirmLabel: accept ? 'Remember' : 'Discard' };
      },
      apply: ({ id, accept }, { actor }) => {
        if (actor === 'agent') personAccepts(refuse(() => service.get({ id })), accept);
        return refuse(() => service.decide({ id, accept }));
      } }),
    command({ output: jsonOutput, id: 'learning.settings.get', risk: 'read', input: nothing, example: {},
      description: 'Read current Learning settings, daily review count, and the active background review model.\nUse when: Checking whether automatic learning is enabled or paused, the daily review cap, reviews used today, or the review model.\nDon\'t use when: Changing Learning settings — use learning.settings.set instead; listing learned entries — use learning.feed instead.\nArguments: None (empty object {}).\nReturns: Object with autoApply, paused, dailyCap (1-100), reviewModel (string or null), reviewReasoning (string or null), reviewsToday, and effectiveModel (string or null).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT if extra fields are supplied, or UNAVAILABLE if disabled.\nKeywords: learning settings, auto-apply status, review limit, review model. Examples: "Is automatic learning turned on right now?"; "How many background reviews have I used today?".',
      apply: () => state() }),
    command({ output: jsonOutput, id: 'learning.settings.set', risk: 'local-reversible', input: learningSettingsUpdate, example: { autoApply: false },
      description: 'Update Learning settings including auto-apply, pause state, daily review cap, and review model.\nUse when: The user wants to pause or resume background learning, turn autoApply on or off, adjust dailyCap, or configure reviewModel or reviewReasoning.\nDon\'t use when: Only checking current Learning settings — use learning.settings.get instead.\nArguments: Optional autoApply (boolean), paused (boolean), dailyCap (integer 1-100), reviewModel (string 1-120 chars or null for default), and reviewReasoning (string 1-40 chars or null for default). Omitted fields stay unchanged.\nReturns: Updated settings object with autoApply, paused, dailyCap, reviewModel, reviewReasoning, reviewsToday, and effectiveModel.\nSide effects: Saves the updated Learning settings and notifies UI listeners. Does not alter existing learned entries.\nFails when: Throws CommandRefusal with code INPUT if any field is invalid or dailyCap is outside 1-100; BUSY while undoing; UNAVAILABLE if disabled.\nKeywords: change learning settings, pause learning, disable auto-apply, daily review cap. Examples: "Pause background learning for now"; "Turn off auto-apply and set my daily review limit to 10".',
      apply: (patch) => { service.saveSettings(patch); return state(); } }),
  ];
}
