/** The only input of the proposer whose result may apply by itself. It has no field for a reply, a tool
 * result, screen data or an attachment, so none of them can reach that prompt. */
export type UserWords = { said: string[]; skills?: { key: string; markdown: string }[] };
export type UserWordsHold = 'pasted-text' | 'channel-chat';

export const maxTypedMessage = 1_000;
const pasted = /```|~~~|\b[a-z][a-z0-9+.-]*:\/\/|\bwww\./iu;

/** `typed` answers whether the person typed that message in the app; unknown means no. */
export function userWords({ messages, typed }: {
  messages: readonly { id?: string; role: string; content: string }[]; typed: (id: string) => boolean;
}): { input: UserWords; held: UserWordsHold | null } {
  const mine = messages.filter(({ role }) => role === 'user');
  const fromElsewhere = !mine.length || mine.some(({ id }) => !id || !typed(id));
  const long = mine.some(({ content }) => content.length > maxTypedMessage || pasted.test(content));
  const held = fromElsewhere ? 'channel-chat' as const : long ? 'pasted-text' as const : null;
  return { input: { said: mine.map(({ content }) => content) }, held };
}
