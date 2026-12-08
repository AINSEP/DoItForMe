import { readFile } from 'node:fs/promises';
import type { SketchItem } from '@difm/contracts';
import { sanitizeScreenHtml } from '../../core/design/html.ts';
import { frameSize, resolveSketch } from '../../core/design/layout.ts';
import type { NewBoard } from './store.ts';

function designTokens(tokens: Record<string, string>) {
  return ':root { ' + Object.entries(tokens).map(([name, value]) => `--${name}: ${value};`).join(' ') + ' }';
}

// Each sample supplies its own palette because it is editable document content,
// independent of the DIFM app's light or dark appearance.
const statusFont = { 'status-font': '-apple-system, BlinkMacSystemFont, system-ui, sans-serif' };
const directions = [
  { label: 'Editorial Mono', tokens: { paper: '#fff', ink: '#000' },
    style: new URL('./samples/editorial-mono/style.css', import.meta.url), screens: [
      [new URL('./samples/editorial-mono/onboarding.html', import.meta.url), 'Onboarding'],
      [new URL('./samples/editorial-mono/home-feed.html', import.meta.url), 'Home feed'],
      [new URL('./samples/editorial-mono/article.html', import.meta.url), 'Article'],
      [new URL('./samples/editorial-mono/saved.html', import.meta.url), 'Saved'],
    ] },
  { label: 'Quiet Luxury', tokens: { paper: '#f5f3ef', ink: '#111', muted: '#565049', line: '#b6aea1', photo: '#e4dfd5', seal: '#e9e4db' },
    style: new URL('./samples/quiet-luxury/style.css', import.meta.url), screens: [
      [new URL('./samples/quiet-luxury/boutique-home.html', import.meta.url), 'Boutique home'],
      [new URL('./samples/quiet-luxury/product-detail.html', import.meta.url), 'Product detail'],
      [new URL('./samples/quiet-luxury/bag.html', import.meta.url), 'Bag'],
      [new URL('./samples/quiet-luxury/order-confirmation.html', import.meta.url), 'Order confirmation'],
    ] },
  { label: 'Technical Mono', tokens: { paper: '#0a0a0a', ink: '#fff', muted: '#a3a3a3', line: '#262626', 'card-stroke': '#696969', 'card-surface': '#121212' },
    style: new URL('./samples/technical-mono/style.css', import.meta.url), screens: [
      [new URL('./samples/technical-mono/dashboard.html', import.meta.url), 'Dashboard'],
      [new URL('./samples/technical-mono/transactions.html', import.meta.url), 'Transactions'],
      [new URL('./samples/technical-mono/card-detail.html', import.meta.url), 'Card detail'],
      [new URL('./samples/technical-mono/settings.html', import.meta.url), 'Settings'],
    ] },
] as const;

const frame = 'phone' as const;
const { width, height } = frameSize(frame);
const columnGap = 56;
const headingGap = 92;
const rowGap = 112;
const headingY = (row: number) => row * (headingGap + height + rowGap);

/** Read and assemble the complete seed before writing anything to the board store. */
export async function loadSampleBoard(signal?: AbortSignal): Promise<NewBoard> {
  // Only manifest-owned paths are read. Styles travel with the editable HTML through updates and exports.
  const read = (file: URL) => readFile(file, { encoding: 'utf8', signal });
  const [base, status] = await Promise.all([
    read(new URL('./samples/phone.css', import.meta.url)), read(new URL('./samples/status.html', import.meta.url)),
  ]);
  const rows = await Promise.all(directions.map(async ({ tokens, style, screens }, row) => {
    const css = `${designTokens({ ...statusFont, ...tokens })}\n${base}\n${await read(style)}\nbody { margin: 0; min-height: ${height}px; }`;
    return Promise.all(screens.map(async ([file, title], column) => {
      const body = await read(file);
      const { html } = sanitizeScreenHtml(`<style>\n${css}\n</style>\n${status}\n${body}\n<div class="home-indicator" aria-hidden="true"></div>`);
      return { title, frame, html, css: '', x: column * (width + columnGap), y: headingY(row) + headingGap };
    }));
  }));
  const marks = resolveSketch(directions.map(({ label }, row): SketchItem => ({
    type: 'text', text: label, size: 'xl', position: { x: 0, y: headingY(row) },
  })), []);
  return { title: 'Samples', screens: rows.flat(), marks };
}
