import { useChatPaneAgentControl, type UseChatPaneResult } from '@jini-ai/chat/react/chat-pane';

/**
 * Which messages did the person write? Jini's composer cannot say yet (the composer, sendPrompt and the
 * Continue button all start a run the same way), so the app matches the text its composer sent.
 * Anything unmatched counts as not typed and waits for review.
 * Delete this module when @jini-ai/chat reports the origin of a send.
 */
const sendCap = 8;
const codeSendCap = 50;
const sends = new Map<string, string[]>();
/** Text that left as not typed. Jini can restore a refused queued send to the draft, so a draft holding one is not typed. */
let sentByCode: string[] = [];
/** Code put text in the draft. The draft stays not typed until the composer is emptied, even if edited.
 * One flag is enough: the app has one composer. */
let filledByCode = false;
let pastedAtStart = false;

export function noteComposerPaste({ draft, start }: { draft: string; start: number }) {
  const firstWordEnd = draft.search(/\s/u);
  if (start <= (firstWordEnd < 0 ? draft.length : firstWordEnd)) pastedAtStart = true;
}

/** Call wherever code, not the person, puts text in the draft. Dictation is the person's own words. */
export function noteInsertedText(text: string) {
  if (text.trim()) filledByCode = true;
}

/** Call with every composer draft. */
export function noteComposerDraft(draft: string) {
  if (!draft.trim()) {
    filledByCode = false;
    pastedAtStart = false;
  }
}

function noteSentByCode(prompt: string) {
  if (prompt.trim()) sentByCode = [...sentByCode, prompt.trim()].slice(-codeSendCap);
}

/** The composer's own send: `draft` as the person sees it, `sent` as it will leave after redaction. */
export function noteComposerSend({ conversationId, draft, sent }: { conversationId: string; draft: string; sent: string }) {
  const text = sent.trim();
  if (filledByCode) return noteSentByCode(text);
  if (text.startsWith('/skill-group-') && (pastedAtStart || !draft.startsWith('/skill-group-'))) return;
  if (!text || sentByCode.some((part) => draft.includes(part))) return;
  sends.set(conversationId, [...(sends.get(conversationId) ?? []), text].slice(-sendCap));
}

/** Whether the composer sent exactly this text. Each send matches once, so a replay or a copy by code does not. */
export function takeTyped({ conversationId, prompt }: { conversationId: string; prompt: string }) {
  const waiting = sends.get(conversationId) ?? [];
  const at = waiting.indexOf(prompt.trim());
  if (at < 0) return false;
  sends.set(conversationId, waiting.toSpliced(at, 1));
  return true;
}

/** Jini's agent control writes drafts and sends prompts through the pane, so note both as they pass. */
export function notingPane(pane: UseChatPaneResult): UseChatPaneResult {
  return { ...pane,
    sendPrompt: (prompt) => { noteSentByCode(prompt); return pane.sendPrompt(prompt); },
    composer: { ...pane.composer, setDraft: (text) => { noteInsertedText(text); pane.composer.setDraft(text); } },
  };
}

export function useNotingAgentControl(input: Parameters<typeof useChatPaneAgentControl>[0], options: Parameters<typeof useChatPaneAgentControl>[1],
  useControl = useChatPaneAgentControl) {
  return useControl({ ...input, pane: notingPane(input.pane) }, options);
}

export function notingInsertions<H extends { insertText: (text: string) => void }>(composer: { current: H | null }) {
  return { get current() {
    const handle = composer.current;
    return handle && { ...handle, insertText: (text: string) => { noteInsertedText(text); handle.insertText(text); } };
  } };
}
