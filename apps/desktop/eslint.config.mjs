import parser from '@typescript-eslint/parser';
import sonarjs from 'eslint-plugin-sonarjs';
import path from 'node:path';

import rendererEffects from './eslint-renderer-effects.mjs';
import { rendererUiRules, rendererCssProcessor } from './eslint-renderer-ui.mjs';

const difm = {
  rules: { 'renderer-effects': rendererEffects, ...rendererUiRules },
  processors: { 'renderer-css': rendererCssProcessor },
};
const desktop = 'apps/desktop';
const renderer = [`${desktop}/src/renderer`, `${desktop}/src/features/*/renderer`];
const ts = '*.{ts,tsx,cts,mts}';
const jsTs = '*.{js,jsx,cjs,mjs,ts,tsx,cts,mts}';
const pluginRenderer = 'plugins/agent/*/src/react';
const css = [...renderer, pluginRenderer, 'packages/*/src', 'features/*/src'].map((dir) => `${dir}/**/*.css`);
export const frozenCanvasFiles = [
  ...['BoardCanvas.tsx', 'scene.ts', 'reconcile.ts', 'grow.ts', 'board-sync.ts', 'canvas-guards.ts', 'screen-store.ts', 'engine.tsx', 'capture.ts']
    .map((file) => `pages/design/${file}`),
  ...['ViewCanvas.tsx', 'CanvasEditor.tsx', 'canvas-draft.ts', 'rebase-canvas.ts'].map((file) => `views/${file}`),
].map((file) => `${desktop}/src/renderer/${file}`);
export const paletteFiles = ['themes.css', 'difm-theme.css'].map((file) => `${desktop}/src/renderer/styles/${file}`);
const previouslyLintedPackages = '{library,mcp-oauth,messaging,notifications,pdf,scheduler,sheets,sortable-nav,tasks}';
export const oldMetricScope = /^(?:apps\/desktop\/(?:src\/.*|scripts\/.*|vite\.config)\.(?:ts|tsx|cts|mts)|packages\/(?:library|mcp-oauth|messaging|notifications|pdf|scheduler|sheets|tasks)\/src\/.*\.ts|packages\/sortable-nav\/src\/.*\.tsx?|packages\/(?:library|messaging|notifications|pdf|scheduler|sheets|tasks)\/fixtures\/.*\.mjs)$/u;

export const metricRules = ['complexity', 'max-lines-per-function'];
const metrics = { complexity: ['error', 10], 'max-lines-per-function': ['error', { max: 50 }] };

export function makeConfig(root) {
  const app = path.join(root, desktop);
  return [{
    files: [`${desktop}/src/**/${ts}`, `${desktop}/scripts/**/${ts}`, `${desktop}/vite.config.mts`,
      `{packages,features}/*/src/**/${jsTs}`, `packages/${previouslyLintedPackages}/fixtures/**/*.mjs`],
    languageOptions: { parser },
    plugins: { sonarjs },
    rules: {
      ...metrics,
      'sonarjs/cognitive-complexity': ['error', 10],
      'max-depth': ['error', 3],
      'no-empty': 'error',
    },
  }, {
    files: renderer.map((dir) => `${dir}/**/*.{ts,tsx}`),
    ignores: ['**/*.test.ts', '**/*.test.tsx'],
    languageOptions: { parserOptions: { project: './tsconfig.renderer.json', tsconfigRootDir: app } },
    plugins: { difm },
    rules: { 'difm/renderer-effects': 'error' },
  }, {
    files: ['features/*/src/react/**/*.{ts,tsx}'],
    ignores: ['**/*.test.ts', '**/*.test.tsx'],
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: root } },
    plugins: { difm },
    rules: { 'difm/renderer-effects': 'error' },
  }, {
    files: [...renderer, 'features/*/src/react', 'packages/*/src', pluginRenderer].map((dir) => `${dir}/**/*.tsx`),
    ignores: ['**/*.test.tsx', ...frozenCanvasFiles],
    languageOptions: { parser },
    plugins: { difm },
    rules: {
      'difm/icon-button-name': 'error',
      'difm/dialog-close': 'error',
      'difm/visible-mime': 'error',
      'difm/theme-values': 'error',
    },
  }, {
    files: css,
    ignores: paletteFiles,
    plugins: { difm },
    processor: 'difm/renderer-css',
  }, {
    files: css.map((glob) => glob + '/*_styles.js'),
    plugins: { difm },
    rules: { 'difm/theme-values': 'error' },
  }, {
    files: ['packages/sortable-nav/src/index.ts', 'packages/sortable-nav/src/core/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: ['react', 'react-dom', '@dnd-kit/*'] }] },
  }];
}

const root = path.resolve(import.meta.dirname, '../..');
export default makeConfig(root).map((config) => ({ ...config, basePath: root }));
