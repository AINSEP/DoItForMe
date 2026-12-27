import { phoneQueueHash, phoneRunHash, phoneRunRequest, redactData, redactSecrets,
  type PhoneReview, type PhoneDecision, type PhoneRunQueryPort } from '@difm/contracts';
import { revisionBinding, CommandRefusal } from '@difm/commands';
import { command, jsonOutput, type ChatCommandRegistrar } from './command.js';

/**
 * One line per argument, each value in full: the person is judging them. Redacted as one JSON text first, so a
 * secret is still recognised by its name; text that is not a JSON object is shown whole.
 */
function argumentRows(args: string) {
  const safe = redactSecrets({ input: args });
  let parsed: unknown;
  try { parsed = JSON.parse(safe); }
  catch (error) { if (!(error instanceof SyntaxError)) throw error; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return [{ label: 'Arguments', value: safe }];
  return Object.entries(parsed).map(([label, value]) => ({ label, value: typeof value === 'string' && value ? value : JSON.stringify(value, null, 2) }));
}

type Described = (id: string) => { approvalCopy?: { title?: string } } | null;

function reviewCard(title: string, runTitle: string, review: PhoneReview, describe: Described | undefined) {
  // Commands of this app are named as their own cards are; other tools keep their name.
  const action = describe?.(review.tool)?.approvalCopy?.title ?? review.tool;
  return { title, detail: redactSecrets({ input: runTitle }), confirmLabel: title, rows: [
    { label: 'Connection', value: review.server }, { label: 'Action', value: action }, ...argumentRows(review.args),
  ] };
}

export function registerPhoneRunCommands({ registry, store, incoming, navigate, now }: {
  /** `describe` lets a card name this app's own commands as their cards do. */
  registry: ChatCommandRegistrar & { describe?: Described };
  now: () => number;
  store: PhoneRunQueryPort;
  incoming: { stopRun(id: string): boolean; reviews: {
    isPending(review: PhoneReview): boolean;
    decide(input: { id: string; runId: string; decision: PhoneDecision }): boolean;
  } };
  navigate: (href: string) => void;
}) {
  const [list, detail, stop, decide, open] = phoneRunRequest.options;
  registry.register(command({ output: jsonOutput, id: 'phone.list', description: 'List recent paired phone runs shown on the Needs you tab of All Tasks.\nUse when: Finding paired phone runs, getting an exact phone run id for phone.detail/phone.open/phone.stop/phone.decide, or paging through older phone runs.\nDon\'t use when: Reading the full transcript, attachments, and pending reviews of one run — use phone.detail instead; listing regular tasks — use task.list instead.\nArguments: before (optional pagination cursor from the previous page’s next field to fetch older runs).\nReturns: Page object containing runs (with redacted fields and href for agent callers) and pagination cursor next.\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid before cursor, or UNAVAILABLE if disabled.\nKeywords: list phone runs, recent phone requests, paired phone history. Examples: "Show my recent phone requests"; "List paired phone runs that need attention".',
    input: list.omit({ action: true }), risk: 'read', apply: ({ before }, caller) => {
      const page = store.list(before);
      if (caller.actor === 'user') return page;
      return { ...page, runs: page.runs.map((run) => ({ ...redactData(run), href: phoneRunHash(run.id) })) };
    } }));
  registry.register(command({ output: jsonOutput, id: 'phone.detail', description: 'Read the transcript, attachments, and review approvals for one paired phone run.\nUse when: Inspecting what happened during a specific paired phone run or finding a pending review’s approvalId before calling phone.decide.\nDon\'t use when: Listing recent phone runs to find a run ID — use phone.list instead; opening the run in the desktop UI — use phone.open instead.\nArguments: id (required exact paired phone run ID from phone.list — never an attachment, channel, or calendar ID).\nReturns: Detailed phone run object with transcript, attachments, status, and reviews (redacted and augmented with href for agent callers).\nSide effects: None (read-only).\nFails when: Throws CommandRefusal with code INPUT on invalid id, Error if the run does not exist, or UNAVAILABLE if disabled.\nKeywords: phone run transcript, inspect phone request, phone pending reviews. Examples: "Show the transcript and attachments for this phone run"; "Check pending approvals on my latest phone request".',
    input: detail.omit({ action: true }), risk: 'read', apply: ({ id }, caller) => {
      const run = store.detail(id);
      return caller.actor === 'agent' ? { ...redactData(run), href: phoneRunHash(id) } : run;
    } }));
  registry.register(command({ output: jsonOutput, id: 'phone.open', description: 'Open the desktop Phone runs queue or navigate directly to a specific paired phone run.\nUse when: The user asks to open or view the Phone runs queue or a specific phone run in the desktop app.\nDon\'t use when: Reading a run’s transcript without navigating — use phone.detail instead; listing phone runs — use phone.list instead.\nArguments: id (optional exact paired phone run ID from phone.list; omit to open the Phone runs queue).\nReturns: Object { href } with the target hash route.\nSide effects: Navigates the desktop workspace to the queue or run hash route for agent callers. Does not modify run state.\nFails when: Throws CommandRefusal with code INPUT on invalid id, Error if a provided id does not exist, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: open phone runs, view phone queue, show phone request. Examples: "Open the phone runs queue"; "Open that paired phone run on screen".',
    input: open.omit({ action: true }), risk: 'local-reversible', apply: ({ id }, { actor }) => {
      if (id) store.detail(id);
      const href = id ? phoneRunHash(id) : phoneQueueHash;
      if (actor === 'agent') navigate(href);
      return { href };
    } }));
  registry.register(command({ output: jsonOutput, id: 'phone.stop', description: 'Stop an actively running paired phone request.\nUse when: Cancelling or aborting a paired phone run that is currently in progress.\nDon\'t use when: Denying a specific pending tool approval on a phone run — use phone.decide instead; checking run status — use phone.detail instead.\nArguments: id (required exact paired phone run ID from phone.list).\nReturns: Boolean indicating whether an active run was stopped.\nSide effects: Signals the active paired phone run to stop. Does not delete the run record or transcript.\nFails when: Throws CommandRefusal with code INPUT on invalid id, BUSY while undoing, or UNAVAILABLE if disabled.\nKeywords: stop phone run, cancel phone request, abort mobile task. Examples: "Stop the phone request that is running right now"; "Cancel my active paired phone run".',
    input: stop.omit({ action: true }), risk: 'local-reversible', apply: ({ id }) => incoming.stopRun(id) }));
  const target = ({ id, approvalId }: { id: string; approvalId: string }) => {
    const run = store.detail(id);
    const review = run.reviews.find((entry) => entry.id === approvalId);
    if (!review || run.status !== 'running' || review.state !== 'pending' || review.expiresAt <= now() || !incoming.reviews.isPending(review)) {
      throw new CommandRefusal('UNAVAILABLE');
    }
    return { run, review };
  };
  registry.register(command({ output: jsonOutput, id: 'phone.decide', approvalCopy: { title: 'Answer this phone request?', summary: 'Approves or denies an action that a message from your phone asked for.', actionVerb: 'Confirm' }, description: 'Approve or reject a specific pending review request on an active paired phone run.\nUse when: Acting on a pending review from phone.detail so the running phone request can proceed or deny the proposed tool action.\nDon\'t use when: Stopping the entire phone run — use phone.stop instead; inspecting pending reviews without deciding — use phone.detail instead.\nArguments: id (required paired phone run ID from phone.list), approvalId (required pending review ID from phone.detail), decision (required: "approve" or "reject"/"deny" per schema).\nReturns: Boolean indicating whether the pending review decision was recorded.\nSide effects: Resolves the pending phone review with the chosen decision. Requires owner confirmation in chat (external risk for agent with revision-bound preview; local-reversible for user).\nFails when: Throws CommandRefusal with code UNAVAILABLE if the run is not running or the review is missing, expired, or no longer pending (or if disabled); INPUT on invalid fields; CHANGED if the review changed during approval; CommandApprovalError if declined/cancelled; BUSY while undoing.\nKeywords: approve phone action, deny phone review, decide phone approval. Examples: "Approve the pending action on my phone run"; "Reject that review request from my phone".',
    input: decide.omit({ action: true }), risk: 'external', riskFor: (_, { actor }) => actor === 'user' ? 'local-reversible' : 'external',
    approvalBinding: revisionBinding('1', 'phone.decide', decide.omit({ action: true }), (input) => JSON.stringify(target(input).review)),
    approval: (input) => {
      const { run, review } = target(input);
      const title = input.decision === 'approve' ? 'Approve phone action' : 'Deny phone action';
      return reviewCard(title, run.title, review, registry.describe);
    },
    apply: (request) => incoming.reviews.decide({ id: request.approvalId, runId: request.id, decision: request.decision }) }));
}
