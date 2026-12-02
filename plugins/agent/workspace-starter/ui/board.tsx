import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

type Card = { title: string; column: string; detail?: string };
type BoardData = { props: { title: string; columns: string[] }; bindings: { cards?: Card[] } };
declare global {
  interface Window {
    difmWidget: {
      subscribe(listener: (data: BoardData) => void): () => void;
      emit(event: 'select', payload: { title: string }): void;
    };
  }
}

function Board() {
  const [data, setData] = useState<BoardData>();
  const [selected, select] = useState<string>();
  useEffect(() => window.difmWidget.subscribe(setData), []);
  if (!data) return <p role="status">Loading board…</p>;
  const { props: { title, columns }, bindings: { cards = [] } } = data;
  return <main style={{ font: '14px system-ui, sans-serif', color: '#243346', padding: 12, background: '#f4f7fa', borderRadius: 12 }}>
    <h2 style={{ margin: '2px 0 12px', fontSize: 16 }}>{title}</h2>
    <div style={{ display: 'grid', gridAutoFlow: 'column', gridAutoColumns: 'minmax(130px, 1fr)', gap: 10, overflowX: 'auto' }}>
      {columns.map((column, index) => <section key={index} aria-label={column} style={{ padding: 9, background: '#e6edf4', borderRadius: 8 }}>
        <h3 style={{ margin: '0 0 8px', fontSize: 13 }}>{column}</h3>
        {cards.filter((card) => card.column === column).map((card, cardIndex) => <button type="button" key={cardIndex}
          aria-pressed={selected === card.title} onClick={() => { select(card.title); window.difmWidget.emit('select', { title: card.title }); }}
          style={{ display: 'block', color: 'inherit', font: 'inherit', textAlign: 'left', background: '#fff', padding: 8,
            width: '100%', marginBottom: 6, border: '1px solid #aabed2', borderRadius: 6, cursor: 'pointer' }}>
          {card.title}{card.detail && <small style={{ display: 'block', color: '#4c6077' }}>{card.detail}</small>}
        </button>)}
      </section>)}
    </div>
  </main>;
}

createRoot(document.getElementById('root')!).render(<Board />);
