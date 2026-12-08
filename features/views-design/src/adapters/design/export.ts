import { strToU8, zipSync } from 'fflate';
import type { DesignBoard } from '@difm/contracts';
import { withAssets } from '../../core/design/html.ts';
import { componentName, screenComponent } from './jsx.ts';
import type { compileScreenCss } from './tailwind.ts';

const escapeHtml = (value: string) => value.replace(/[&<>"]/gu, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
const slug = (value: string, used: Set<string>) => {
  // NFKD splits accents off their letters (café -> cafe) before anything outside a-z and 0-9 becomes a dash.
  let name = value.normalize('NFKD').replace(/\p{M}+/gu, '').toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '') || 'screen';
  for (let index = 2; used.has(name); index++) name = name.replace(/-\d+$/u, '') + '-' + index;
  used.add(name);
  return name;
};

function page(title: string, css: string, body: string, width: number) {
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=${width}">\n` +
    `<title>${escapeHtml(title)}</title>\n<style>${css}</style>\n</head>\n<body>\n${body}\n</body>\n</html>\n`;
}

function assetMap(board: DesignBoard) {
  return new Map(board.assets.map(({ id, dataUrl }) => [id, dataUrl]));
}

function htmlFiles(board: DesignBoard, css: string) {
  const assets = assetMap(board);
  const used = new Set<string>();
  const files: Record<string, string> = {};
  const links = board.screens.map((screen) => {
    const name = slug(screen.title, used);
    files[`screens/${name}.html`] = page(screen.title, css, withAssets(screen.html, assets), screen.width);
    return `<li><a href="screens/${name}.html">${escapeHtml(screen.title)}</a> <small>${screen.frame}</small></li>`;
  });
  files['index.html'] = page(board.title, css, `<main style="padding:48px;font-family:system-ui"><h1>${escapeHtml(board.title)}</h1><ul>${links.join('')}</ul></main>`, 1024);
  return files;
}

function reactFiles(board: DesignBoard, css: string) {
  const assets = assetMap(board);
  const used = new Set<string>();
  const files: Record<string, string> = { 'src/styles.css': css };
  const screens = board.screens.map((screen) => {
    const name = componentName(screen.title, used);
    files[`src/screens/${name}.tsx`] = screenComponent(name, withAssets(screen.html, assets));
    return { name, title: screen.title };
  });
  files['src/App.tsx'] = `import './styles.css';\n${screens.map(({ name }) => `import ${name} from './screens/${name}.tsx';`).join('\n')}\n\n` +
    `export const screens = [\n${screens.map(({ name, title }) => `  { title: ${JSON.stringify(title)}, Component: ${name} },`).join('\n')}\n];\n\n` +
    'export default function App() {\n  const Screen = screens[0]?.Component;\n  return Screen ? <Screen /> : null;\n}\n';
  files['README.md'] = `# ${board.title}\n\nOne React component per screen, styled with the compiled Tailwind stylesheet in src/styles.css ` +
    '(it includes the board style guide tokens such as bg-primary, text-ink and rounded-card). Import a screen and render it.\n';
  return files;
}

export async function exportBoard(board: DesignBoard, format: 'html' | 'react', compileCss: typeof compileScreenCss) {
  if (!board.screens.length) throw new Error('Add a screen before exporting this board.');
  const css = await compileCss(board.screens.map(({ html }) => html), board.style);
  const files = format === 'html' ? htmlFiles(board, css) : reactFiles(board, css);
  const root = slug(board.title, new Set()) + (format === 'html' ? '-html' : '-react');
  const zip = zipSync(Object.fromEntries(Object.entries(files).map(([name, content]) => [`${root}/${name}`, strToU8(content)])));
  return { name: `${root}.zip`, bytes: zip, files: Object.keys(files) };
}
