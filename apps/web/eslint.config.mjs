// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import eslintPluginVue from 'eslint-plugin-vue';
import eslintConfigPrettier from 'eslint-config-prettier';
import globals from 'globals';

export default tseslint.config(
  {
    // test-results/ and playwright-report/: Playwright output, gitignored
    // but still found by eslint after an e2e run. public/: static files
    // served as they are, outside the TypeScript project.
    ignores: [
      'dist/**',
      'public/**',
      'coverage/**',
      'src/api/schema.d.ts',
      'test-results/**',
      'playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  ...eslintPluginVue.configs['flat/recommended'],
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        extraFileExtensions: ['.vue'],
        tsconfigRootDir: import.meta.dirname,
      },
      globals: globals.browser,
    },
  },
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
      },
    },
  },
  {
    // Route pages are conventionally single-word (e.g. pages/operations/batch.vue).
    files: ['src/pages/**/*.vue'],
    rules: {
      'vue/multi-word-component-names': 'off',
    },
  },
  {
    // No type-aware rules here (*.mjs is in no tsconfig project).
    files: ['e2e/**/*.ts', '*.mjs'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    // Except this one in e2e/: a forgotten await lets a test pass unchecked.
    files: ['e2e/**/*.ts'],
    languageOptions: {
      parserOptions: { projectService: false, project: './tsconfig.e2e.json' },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
    },
  },
  {
    // ESLint can't resolve .vue imports (vue-tsc does, and `pnpm build` runs
    // it), so types from them become `any` in .vue files, in specs that mount
    // components and in main.ts (imports App.vue); other .ts files stay
    // checked, as in the API.
    files: ['**/*.vue', '**/*.spec.ts', 'src/main.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/no-redundant-type-constituents': 'off',
    },
  },
  {
    // Test doubles are async by convention, without awaiting.
    files: ['**/*.spec.ts'],
    rules: {
      '@typescript-eslint/require-await': 'off',
    },
  },
  eslintConfigPrettier,
);
