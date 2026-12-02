import { short } from './inventory.mjs';

export function cards(title, tiles, empty = 'No matching results.') {
  const nodes = (tiles.length ? tiles : [{ title: empty }]).map((tile, index) => ({
    id: `tile-${index + 1}`, component: 'Card', props: { title: short(tile.title, 'Result', 120), ...(tile.text && { text: tile.text.slice(0, 500) }) },
  }));
  return { spec: { title, root: 'tiles', nodes: [{ id: 'tiles', component: 'Grid', props: { columns: 2 }, children: nodes.map(({ id }) => id) }, ...nodes] },
    bindings: [], params: {} };
}

export function page(title, items, { offset = 0, limit = 8 }, tile) {
  const rows = items.slice(offset, offset + limit);
  return { items: rows, nextOffset: offset + limit < items.length ? offset + limit : null, view: cards(title, rows.map(tile)) };
}
