/** Right-side assistant panel. A visual placeholder: there is no chat backend yet. */
export function ChatPanel({ onClose }: { onClose: () => void }) {
  return (
    <aside className="difm-chat" aria-label="Assistant">
      <header className="difm-chat-head">
        <span>Assistant</span>
        <button type="button" className="difm-icon-button" onClick={onClose} aria-label="Hide assistant">
          <svg viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
            <path d="M5 5l8 8M13 5l-8 8" strokeLinecap="round" />
          </svg>
        </button>
      </header>
      <div className="difm-chat-body">
        <p className="difm-empty-note">The assistant is not connected yet.</p>
      </div>
      <form className="difm-chat-compose" onSubmit={(event) => event.preventDefault()}>
        <textarea placeholder="Ask the assistant…" rows={3} disabled aria-label="Message the assistant" />
        <button type="submit" className="difm-button" disabled>Send</button>
      </form>
    </aside>
  );
}
