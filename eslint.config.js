import preact from 'eslint-config-preact';

export default [
  {
    ignores: ['dist/**', 'node_modules/**'],
  },
  ...preact,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        babelOptions: {
          parserOpts: {
            plugins: ['typescript', 'jsx'],
          },
        },
      },
    },
    rules: {
      // These core rules do not understand TypeScript-only identifiers.
      'no-undef': 'off',
      'no-unused-vars': 'off',
      'no-duplicate-imports': 'off',
    },
  },
];
