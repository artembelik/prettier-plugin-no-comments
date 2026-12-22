import type { Config } from './src/index.ts';

export default {
  noCommentsKeepPrefixes: [
    'eslint-disable',
    'eslint-enable',
    'eslint-disable-line',
    'eslint-disable-next-line',
  ],
  plugins: ['./src/index.ts'],
  printWidth: 100,
  singleQuote: true,
} satisfies Config;
