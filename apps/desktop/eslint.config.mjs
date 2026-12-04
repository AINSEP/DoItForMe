import parser from '@typescript-eslint/parser';

import rendererEffects from './eslint-renderer-effects.mjs';
import { rendererUiRules, rendererCssProcessor } from './eslint-renderer-ui.mjs';

const difm = {
  rules: { 'renderer-effects': rendererEffects, ...rendererUiRules },
  processors: { 'renderer-css': rendererCssProcessor },
};
const css = ['src/renderer/**/*.css', 'src/features/*/renderer/**/*.css'];
const theme = ['src/renderer/styles/themes.css', 'src/renderer/styles/difm-theme.css'];

export default [{
  files: ['src/**/*.{ts,tsx,cts,mts}', 'scripts/**/*.{ts,tsx,cts,mts}', 'vite.config.mts'],
  languageOptions: { parser },
  rules: {
    complexity: ['error', 10],
    'max-lines-per-function': ['error', { max: 50 }],
  },
}, {
  files: ['src/renderer/**/*.{ts,tsx}', 'src/features/*/renderer/**/*.ts'],
  ignores: ['**/*.test.ts', '**/*.test.tsx'],
  languageOptions: { parserOptions: { project: './tsconfig.renderer.json', tsconfigRootDir: import.meta.dirname } },
  plugins: { difm },
  rules: { 'difm/renderer-effects': 'error' },
}, {
  files: ['src/renderer/**/*.tsx', 'src/features/*/renderer/**/*.tsx'],
  ignores: ['**/*.test.tsx'],
  plugins: { difm },
  rules: {
    'difm/icon-button-name': 'error',
    'difm/dialog-close': 'error',
    'difm/visible-mime': 'error',
    'difm/theme-values': 'error',
  },
}, {
  files: css,
  ignores: theme,
  plugins: { difm },
  processor: 'difm/renderer-css',
}, {
  files: css.map((glob) => glob + '/*_styles.js'),
  plugins: { difm },
  rules: { 'difm/theme-values': 'error' },
}];
