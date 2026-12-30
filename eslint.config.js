import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['**/dist', '**/node_modules', '.workspaces', 'test-results', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: [
      'packages/server/**/*.{ts,mjs}',
      'scripts/**/*.mjs',
      '*.config.{js,ts}',
      'e2e/**/*.ts',
      'templates/**/vite.config.ts',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['packages/client/**/*.{ts,tsx}', 'templates/**/src/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  // The service worker of the installable application (ADR-0053).
  {
    files: ['packages/client/public/sw.js'],
    languageOptions: { globals: globals.serviceworker },
  },
);
