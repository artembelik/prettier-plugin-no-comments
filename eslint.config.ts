import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import js from '@eslint/js';
import { importX } from 'eslint-plugin-import-x';
import { configs as perfectionistConfigs } from 'eslint-plugin-perfectionist';
import prettier from 'eslint-plugin-prettier/recommended';
import promise from 'eslint-plugin-promise';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import { configs as typescriptConfigs } from 'typescript-eslint';

const maxParserStatements = 20;

export default defineConfig([
  { ignores: ['.husky/_/', '.integration-*/', 'dist/', 'test/fixtures/'] },
  js.configs.all,
  comments.recommended,
  promise.configs['flat/recommended'],
  importX.flatConfigs.recommended,
  perfectionistConfigs['recommended-natural'],
  {
    languageOptions: { globals: globals.nodeBuiltin },
    rules: {
      'func-style': ['error', 'declaration', { allowArrowFunctions: true }],
      'no-ternary': 'off',
      'no-undefined': 'off',
      'no-use-before-define': ['error', { functions: false }],
      'one-var': ['error', 'never'],
      'sort-imports': 'off',
      'sort-keys': 'off',
    },
  },
  {
    extends: [typescriptConfigs.strict, importX.flatConfigs.typescript],
    files: ['**/*.ts'],
  },
  {
    files: ['eslint.config.ts', 'src/**/*.ts', 'test/utils/**/*.ts'],
    rules: {
      'no-magic-numbers': ['error', { ignore: [-2, -1, 0, 1, 2], ignoreArrayIndexes: true }],
    },
  },
  {
    files: ['src/**/*.ts'],
    rules: {
      'max-statements': ['error', maxParserStatements],
      'no-continue': 'off',
    },
  },
  {
    files: ['src/angular.ts', 'src/embedded.ts', 'src/markdown.ts'],
    rules: { 'no-await-in-loop': 'off' },
  },
  {
    files: ['test/**/*.test.ts'],
    rules: {
      'max-lines-per-function': ['error', { max: 100 }],
      'max-statements': 'off',
      'no-await-in-loop': 'off',
      'no-magic-numbers': 'off',
      'perfectionist/sort-objects': 'off',
    },
  },
  prettier,
]);
