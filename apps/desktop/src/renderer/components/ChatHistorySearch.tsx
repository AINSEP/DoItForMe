import { useT } from '@jini-ai/ui';
import { useEffect, useState } from 'react';
import { chatSearchLimit, type ChatSearchHit } from '../../contracts/chat-search.ts';
import type { ConversationBridge } from '../../contracts/bridge.ts';

type Search = NonNullable<ConversationBridge['search']>;
type OpenChat = (id: string) => void;
type Result = { query: string; hits: ChatSearchHit[]; failed?: boolean };

function useSearch({ search, open, term }: { search: Search; open: boolean; term: string }) {
  const [result, setResult] = useState<Result>();
  useEffect(() => {
    if (!open || !term) return;
    let current = true;
    const timer = setTimeout(() => {
      void search({ query: term }).then(
        (hits) => { if (current) setResult({ query: term, hits }); },
        () => { if (current) setResult({ query: term, hits: [], failed: true }); },
      );
    }, 200);
    return () => { current = false; clearTimeout(timer); };
  }, [open, search, term]);
  return result?.query === term ? result : undefined;
}

function SearchResults({ result, blocked, reopen }: { result?: Result; blocked: boolean; reopen: OpenChat }) {
  const t = useT();
  if (!result) return <p role="status">{t('Searching…')}</p>;
  if (result.failed) return <p role="alert">{t('Could not search chat history.')}</p>;
  if (!result.hits.length) return <p role="status">{t('No matching messages.')}</p>;
  return <ul>
    {result.hits.map(({ conversationId, messageId, title, role, snippet, href }) => <li key={messageId}>
      <a href={href} aria-disabled={blocked} onClick={(event) => {
        if (blocked) event.preventDefault();
        else if (location.hash === href && !focusMessage({ root: event.currentTarget.closest('.difm-chat'), message: messageId })) {
          reopen(conversationId);
        }
      }}>
        <strong>{title ?? t('Chat')}</strong>
        <span>{role === 'user' ? t('You') : t('Assistant')} · {snippet}</span>
      </a>
    </li>)}
  </ul>;
}

export function ChatHistorySearch({ search, open, blocked, reopen }: { search: Search; open: boolean; blocked: boolean; reopen: OpenChat }) {
  const t = useT();
  const [query, setQuery] = useState('');
  const term = query.trim();
  const result = useSearch({ search, open, term });
  return <div className="difm-history-search">
    <label>{t('Search chat messages')}
      <input type="search" value={query} maxLength={chatSearchLimit} onChange={(event) => setQuery(event.target.value)} />
    </label>
    {term && <SearchResults result={result} blocked={blocked} reopen={reopen} />}
  </div>;
}

export function focusMessage({ root, message }: { root: Element | null; message: string }) {
  const row = root?.querySelector<HTMLElement>('[data-message-id="' + CSS.escape(message) + '"]');
  if (!row) return false;
  row.tabIndex = -1;
  row.focus({ preventScroll: true });
  row.scrollIntoView({ block: 'center' });
  return true;
}
