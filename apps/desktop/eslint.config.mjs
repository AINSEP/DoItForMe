import parser from '@typescript-eslint/parser';

export default [{
  files: ['src/**/*.{ts,tsx,cts,mts}', 'scripts/**/*.{ts,tsx,cts,mts}', 'vite.config.mts'],
  languageOptions: { parser },
  rules: {
    complexity: ['error', 10],
    'max-lines-per-function': ['error', { max: 50 }],
  },
}];
