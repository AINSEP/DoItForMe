import parser from '@typescript-eslint/parser';

export default [{
  files: ['src/**/*.ts', 'fixtures/**/*.mjs'],
  languageOptions: { parser },
  rules: {
    complexity: ['error', 10],
    'max-lines-per-function': ['error', { max: 50 }],
  },
}];
