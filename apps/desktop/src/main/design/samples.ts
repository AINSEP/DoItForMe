import { readFile } from 'node:fs/promises';
import type { SketchItem } from '../../contracts/design.ts';
import { sanitizeScreenHtml } from './html.ts';
import { frameSize, resolveSketch } from './layout.ts';
import type { NewBoard } from './store.ts';

const directions = [
  { label: 'Editorial Mono', folder: 'editorial-mono', screens: [
    ['onboarding', 'Onboarding'], ['home-feed', 'Home feed'], ['article', 'Article'], ['saved', 'Saved'],
  ] },
  { label: 'Quiet Luxury', folder: 'quiet-luxury', screens: [
    ['boutique-home', 'Boutique home'], ['product-detail', 'Product detail'], ['bag', 'Bag'], ['order-confirmation', 'Order confirmation'],
  ] },
  { label: 'Technical Mono', folder: 'technical-mono', screens: [
    ['dashboard', 'Dashboard'], ['transactions', 'Transactions'], ['card-detail', 'Card detail'], ['settings', 'Settings'],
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
  const read = (file: string) => readFile(new URL(`./samples/${file}`, import.meta.url), { encoding: 'utf8', signal });
  const [base, status] = await Promise.all([read('phone.css'), read('status.html')]);
  const rows = await Promise.all(directions.map(async ({ folder, screens }, row) => {
    const style = await read(`${folder}/style.css`);
    const css = `${base}\n${style}\nbody { margin: 0; min-height: ${height}px; }`;
    return Promise.all(screens.map(async ([file, title], column) => {
      const body = await read(`${folder}/${file}.html`);
      const { html } = sanitizeScreenHtml(`<style>\n${css}\n</style>\n${status}\n${body}\n<div class="home-indicator" aria-hidden="true"></div>`);
      return { title, frame, html, css: '', x: column * (width + columnGap), y: headingY(row) + headingGap };
    }));
  }));
  const marks = resolveSketch(directions.map(({ label }, row): SketchItem => ({
    type: 'text', text: label, size: 'xl', position: { x: 0, y: headingY(row) },
  })), []);
  return { title: 'Samples', screens: rows.flat(), marks };
}
