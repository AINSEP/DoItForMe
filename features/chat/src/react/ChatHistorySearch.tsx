import { readRoute } from '@difm/contracts/route-location';
import type { I18nContextValue } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import type { ChatSearchHit } from '@difm/contracts';
import type { ConversationBridge } from '@difm/contracts';

type Search = NonNullable<ConversationBridge['search']>;
type OpenChat = (id: string) => void;
type Result = { query: string; hits: ChatSearchHit[]; failed?: boolean; retry?: () => void };

export function useSearch({ search, open, term }: { search: Search; open: boolean; term: string }) {
  const [result, setResult] = useState<Result>();
  const [attempt, setAttempt] = useState(0);
  // Clearing the failure first takes the button away, so one retry runs at a time.
  const retry = () => { setResult(undefined); setAttempt((count) => count + 1); };
  useEffect(() => {
    if (!open || !term) return;
    let current = true;
    const timer = setTimeout(() => {
      void search({ query: term }).then(
        (hits) => { if (current) setResult({ query: term, hits }); },
        () => { if (current) setResult({ query: term, hits: [], failed: true, retry }); },
      );
    }, 200);
    return () => { current = false; clearTimeout(timer); };
  }, [open, search, term, attempt]);
  return result?.query === term ? result : undefined;
}

export function SearchResults({ result, blocked, reopen, useTranslate }: { result?: Result; blocked: boolean; reopen: OpenChat; useTranslate: () => I18nContextValue['t'] }) {
  const t = useTranslate();
  if (!result) return <p role="status">{t('Searching…')}</p>;
  if (result.failed) return <><p role="alert">{t('Could not search chat history.')}</p>
    <button type="button" className="difm-button" onClick={result.retry}>{t('Retry')}</button></>;
  if (!result.hits.length) return <p role="status">{t('No matching messages.')}</p>;
  return <ul>
    {result.hits.map(({ conversationId, messageId, title, role, snippet, href }) => <li key={messageId}>
      <a href={href} aria-disabled={blocked} onClick={(event) => {
        if (blocked) event.preventDefault();
        else if (readRoute() === href && !focusMessage({ root: event.currentTarget.closest('.difm-chat'), message: messageId })) {
          reopen(conversationId);
        }
      }}>
        <strong>{title ?? t('Chat')}</strong>
        <span>{role === 'user' ? t('You') : t('Assistant')} · {snippet}</span>
      </a>
    </li>)}
  </ul>;
}

export function focusMessage({ root, message }: { root: Element | null; message: string }) {
  const row = root?.querySelector<HTMLElement>('[data-message-id="' + CSS.escape(message) + '"]');
  if (!row) return false;
  row.tabIndex = -1;
  row.focus({ preventScroll: true });
  row.scrollIntoView({ block: 'center' });
  return true;
}
