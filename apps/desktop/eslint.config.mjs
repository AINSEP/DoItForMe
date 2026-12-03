import parser from '@typescript-eslint/parser';

import rendererEffects from './eslint-renderer-effects.mjs';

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
  plugins: { difm: { rules: { 'renderer-effects': rendererEffects } } },
  rules: { 'difm/renderer-effects': 'error' },
}];
