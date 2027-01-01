import { useI18n, useT } from '@jini-ai/ui';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { MAX_CONVERSATION_TITLE_LENGTH } from '@jini-ai/chat';
import { chatSearchLimit } from '@difm/contracts';
import type { ConversationBridge } from '@difm/contracts';
import type { useSessionChats } from './use-session-chats.js';
import { SearchResults, useSearch } from './ChatHistorySearch.js';
import type { ComponentPropsWithRef, ComponentType, ReactNode } from 'react';

export type HistoryUi = {
  useT: typeof useT; useI18n: typeof useI18n;
  IconButton: ComponentType<ComponentPropsWithRef<'button'> & { label: string; icon: string }>;
  ConfirmDialog: ComponentType<{ open: boolean; title: string; confirmLabel: string; cancelLabel: string;
    pending: boolean; onCancel(): void; onConfirm(): void }>;
};

type Session = ReturnType<typeof useSessionChats>;
type Chat = Session['chats'][number];
type Search = ConversationBridge['search'];

export interface PastChatsProps {
  ui: HistoryUi;
  session: Session;
  busy: boolean;
  search?: Search;
  /** Called after a chat is reopened, so a popover can close itself. */
  onOpened?: () => void;
  onClose?: () => void;
  onTrashConfirmationChange?: (open: boolean) => void;
  closeControl?: ReactNode;
}

function chatDate({ updatedAt, locale }: { updatedAt?: number; locale: string }) {
  if (!updatedAt) return '';
  const date = new Date(updatedAt);
  const today = new Date().toDateString() === date.toDateString();
  return today
    ? date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
}

function RenameChat({ ui, title, save, cancel }: { ui: HistoryUi; title: string; save: (title: string) => void; cancel: () => void }) {
  const { useT, IconButton } = ui;
  const t = useT();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.select(); }, []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = input.current?.value.trim() ?? '';
    if (next && next !== title) save(next);
    else cancel();
  };
  const escape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    cancel();
  };
  return <form className="difm-past-chat-rename" onSubmit={submit} onKeyDown={escape}>
    <input ref={input} defaultValue={title} maxLength={MAX_CONVERSATION_TITLE_LENGTH} aria-label={t('Chat name')} />
    <IconButton label={t('Save name')} icon="check-line" onClick={() => input.current?.form?.requestSubmit()} />
    <IconButton label={t('Cancel')} icon="close-line" onClick={cancel} />
  </form>;
}

type ChatRowActions = { reopen: (id: string) => void; requestTrash: (chat: Chat) => void };

function ChatRow({ ui, chat, session, blocked, reopen, requestTrash }: ChatRowActions & { ui: HistoryUi; chat: Chat; session: Session; blocked: boolean }) {
  const { useI18n, IconButton } = ui;
  const { t, locale } = useI18n();
  const [editing, setEditing] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);
  function finish() {
    returning.current = true;
    setEditing(false);
  }
  function restoreRename(button: HTMLButtonElement | null) {
    if (!button || !returning.current) return;
    returning.current = false;
    // The row actions are hidden until the row has focus or the pointer is over it.
    opener.current?.focus();
    button.focus();
  }
  const title = chat.title ?? t('New chat');
  const current = session.active?.id === chat.id;
  if (editing) {
    return <li><RenameChat ui={ui} title={title} cancel={finish}
      save={(next) => { finish(); void session.rename({ id: chat.id, title: next }); }} /></li>;
  }
  return <li data-current={current || undefined}>
    <button ref={opener} type="button" className="difm-past-chat-open" title={title} aria-current={current ? 'true' : undefined}
      disabled={session.loading} onClick={() => reopen(chat.id)}>
      <span>{title}</span><small>{chatDate({ updatedAt: chat.updatedAt, locale })}</small>
    </button>
    <span className="difm-past-chat-actions">
      <IconButton ref={restoreRename} label={t('Rename {title}', { title })} icon="pencil-line" disabled={blocked} onClick={() => setEditing(true)} />
      {session.trash && <IconButton label={t('Move {title} to Trash', { title })} icon="delete-bin-line" disabled={blocked} onClick={() => requestTrash(chat)} />}
    </span>
  </li>;
}

function matching({ chats, term, fallback }: { chats: readonly Chat[]; term: string; fallback: string }) {
  if (!term) return chats;
  const needle = term.toLocaleLowerCase();
  return chats.filter(({ title }) => (title ?? fallback).toLocaleLowerCase().includes(needle));
}

function MessageMatches({ ui, search, term, blocked, reopen, useSearchHook = useSearch }: { ui: HistoryUi; useSearchHook?: typeof useSearch; search: NonNullable<Search>; term: string; blocked: boolean; reopen: (id: string) => void }) {
  const t = ui.useT();
  const result = useSearchHook({ search, open: true, term });
  return <section className="difm-history-search" aria-label={t('Matching messages')}>
    <h3>{t('In messages')}</h3>
    <SearchResults useTranslate={ui.useT} result={result} blocked={blocked} reopen={reopen} />
  </section>;
}

function ChatList({ ui, chats, session, blocked, reopen, requestTrash, term }: ChatRowActions & { ui: HistoryUi; chats: readonly Chat[]; session: Session; blocked: boolean; term: string }) {
  const t = ui.useT();
  if (!chats.length) return <p className="difm-past-chats-empty" role="status">{t(term ? 'No chat names match.' : 'No chats yet.')}</p>;
  return <ul className="difm-past-chats-list" aria-label={t('Chats')}>
    {chats.map((chat) => <ChatRow ui={ui} key={chat.id} chat={chat} session={session} blocked={blocked} reopen={reopen} requestTrash={requestTrash} />)}
  </ul>;
}

function newChatDisabled(session: Session, busy: boolean) {
  return session.loading || (!busy && session.active?.messageCount === 0);
}

export function PastChats({ session, busy, search, onOpened, onClose, onTrashConfirmationChange, closeControl, ui }: PastChatsProps) {
  const { useT, IconButton, ConfirmDialog } = ui;
  const t = useT();
  const [query, setQuery] = useState('');
  const [trashCandidate, setTrashCandidate] = useState<Chat>();
  const requestTrash = (chat?: Chat) => {
    setTrashCandidate(chat);
    onTrashConfirmationChange?.(!!chat);
  };
  const term = query.trim();
  const blocked = busy || session.loading;
  const reopen = (id: string) => {
    session.select({ id });
    onOpened?.();
  };
  const chats = matching({ chats: session.chats, term, fallback: t('New chat') });
  return <div className="difm-past-chats">
    <div className="difm-past-chats-head">
      <h2>{t('Chats')}</h2>
      <div className="difm-past-chats-head-actions">
        <IconButton label={t('New chat')} icon="chat-new-line" disabled={newChatDisabled(session, busy)}
          onClick={() => { session.create(); onOpened?.(); }} />
        {closeControl ?? (onClose && <IconButton label={t('Hide conversations')} icon="close-line" onClick={onClose} />)}
      </div>
    </div>
    <input className="difm-past-chats-search" type="search" value={query} maxLength={chatSearchLimit}
      placeholder={t('Search chats')} aria-label={t('Search chats')} onChange={(event) => setQuery(event.target.value)} />
    <div className="difm-past-chats-scroll">
      <ChatList ui={ui} chats={chats} session={session} blocked={blocked} reopen={reopen} requestTrash={requestTrash} term={term} />
      {term && search && <MessageMatches ui={ui} search={search} term={term} blocked={session.loading} reopen={reopen} />}
    </div>
    <ConfirmDialog open={!!trashCandidate} title={t('Move “{title}” to Trash?', { title: trashCandidate?.title ?? t('New chat') })}
      confirmLabel={t('Move to Trash')} cancelLabel={t('Cancel')} pending={blocked} onCancel={() => requestTrash()}
      onConfirm={() => {
        requestTrash();
        if (trashCandidate) session.trash?.(trashCandidate.id);
      }} />
  </div>;
}
