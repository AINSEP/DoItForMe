import { useEffect } from 'react';

let shown: string | undefined;

export function showChat(conversationId: string) { shown = conversationId; }

/** The last chat the owner had on screen may move the page, also after the dock is closed. Every other chat may not. */
export function mayMovePage(conversationId: string) { return shown === undefined || shown === conversationId; }

/** A new chat without an ID still counts: the owner is no longer looking at the previous one. */
export function useShownChat(away: boolean, conversationId = '') {
  useEffect(() => { if (!away) showChat(conversationId); }, [away, conversationId]);
}
