import { parseReviewReply, pickReviewModel, reviewDue, reviewPrompt, userWords, type ReviewExchange } from '../core/index.js';
import type { LearningService } from './service.js';

export type SettledTurn = { runId: string; conversationId: string; messageId: string; agentId: string; status: string };
type Models = readonly import('../core/review-model.js').ModelRow[];
export type EngineModels = { models: Models; prices?: () => Promise<Models>; reasoningOptions: readonly string[]; selectedModel: string | null; fastApiOnly: boolean };

export type ReviewPorts = {
  service: LearningService;
  /** The redacted, bounded exchange for a saved turn. Undefined when it cannot be read. */
  exchange: (turn: SettledTurn) => Promise<(ReviewExchange & { successfulTurns: number; userMessageId?: string }) | undefined>;
  /** Installed models for an engine. Undefined when the engine is unavailable. */
  models: (agentId: string) => Promise<EngineModels | undefined>;
  /** Runs one review turn on the same engine. Never a direct paid API call. */
  run: (input: { agentId: string; model: string | null; reasoning: string | null; prompt: string }) => Promise<string>;
  report: (error: unknown) => void;
  /** Drafts a skill change from a corrected reply. The learning rules decide whether it applies or waits for the person. */
  proposeSkill?: (turn: SettledTurn) => Promise<unknown>;
};

/** What the review model reads. A result may apply by itself only when it reads nothing but words the person typed. */
function reviewInput({ seen, typed }: { seen: ReviewExchange & { userMessageId?: string }; typed: (id: string) => boolean }) {
  const { userMessageId: id, user, assistant, previousAssistant } = seen;
  const { held } = userWords({ messages: [{ ...(id ? { id } : {}), role: 'user', content: user }], typed });
  return held ? { held: true, exchange: { user, assistant, previousAssistant } } : { held: false, exchange: { user } };
}

/** A correction may also change how a task is done. The extra turn counts toward the same daily limit. */
async function offerSkill({ service, proposeSkill, turn, trigger }: Pick<ReviewPorts, 'service' | 'proposeSkill'> & { turn: SettledTurn; trigger: string }) {
  if (!proposeSkill || trigger !== 'correction') return;
  const { reviewsToday, dailyCap } = service.settings();
  if (reviewsToday >= dailyCap) return;
  service.countReview();
  await proposeSkill(turn);
}

export function createReviewer({ service, exchange, models, run, report, proposeSkill }: ReviewPorts) {
  let chain: Promise<unknown> = Promise.resolve();
  let closed = false;

  async function review(turn: SettledTurn) {
    const settings = service.settings();
    const seen = await exchange(turn);
    if (!seen) return;
    const engine = await models(turn.agentId);
    if (!engine) return;
    const gate = reviewDue({ facts: { status: turn.status, userText: seen.user, successfulTurnsInChat: seen.successfulTurns },
      limits: { paused: settings.paused, reviewsToday: settings.reviewsToday, dailyCap: settings.dailyCap, selfReview: false, fastApiOnly: engine.fastApiOnly } });
    if (!gate.due || service.alreadyLearned(turn.runId)) return;
    service.countReview();
    const choice = pickReviewModel({ agentId: turn.agentId, models: await engine.prices?.() ?? engine.models, reasoningOptions: engine.reasoningOptions,
      overrideModel: settings.reviewModel, overrideReasoning: settings.reviewReasoning, selectedModel: engine.selectedModel });
    const { held, exchange: input } = reviewInput({ seen, typed: service.wasTyped });
    const content = await run({ agentId: turn.agentId, model: choice.model, reasoning: choice.reasoning, prompt: reviewPrompt({ exchange: input }) });
    let applied = service.reviewApplied(turn.runId);
    for (const draft of parseReviewReply({ content })) {
      const result = service.applyProposal({ draft: { ...draft, conversationId: '' }, runId: turn.runId, trigger: gate.trigger, alreadyApplied: applied, held });
      if (result.status === 'applied') applied += 1;
    }
    service.attachMessage({ runId: turn.runId, conversationId: turn.conversationId, messageId: turn.messageId });
    await offerSkill({ service, proposeSkill, turn, trigger: gate.trigger });
  }

  return {
    /** Fire and forget: a review never blocks or fails the chat. Reviews run one at a time. */
    onSettled: (turn: SettledTurn) => {
      if (closed) return;
      service.attachMessage({ runId: turn.runId, conversationId: turn.conversationId, messageId: turn.messageId });
      chain = chain.then(() => review(turn)).catch(report);
    },
    drain: async () => { closed = true; await chain; },
  };
}
export type Reviewer = ReturnType<typeof createReviewer>;
