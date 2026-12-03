import parser from '@typescript-eslint/parser';

export default [{
  files: ['src/**/*.{ts,tsx}'],
  languageOptions: { parser },
  rules: {
    complexity: ['error', 10],
    'max-lines-per-function': ['error', { max: 50 }],
  },
}, {
  files: ['src/index.ts', 'src/core/**/*.ts'],
  rules: { 'no-restricted-imports': ['error', { patterns: ['react', 'react-dom', '@dnd-kit/*'] }] },
}];
