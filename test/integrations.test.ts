import { ESLint } from 'eslint';
import recommended from 'eslint-plugin-prettier/recommended';
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { format, type Plugin } from 'prettier';
import { parsers as builtin } from 'prettier/plugins/typescript';
import stylelint from 'stylelint';

import * as noComments from '../src/index.ts';
import { plugins } from './utils/prettier.ts';

test('ESLint reports a comment and fixes it with the recommended Prettier configuration', async () => {
  const expected =
    '// eslint-disable-next-line no-console\nconsole.log(1);\n// prettier-ignore\nconst xs = [ 1, /* kept */2 ];\n';
  async function lint(fix: boolean) {
    const eslint = new ESLint({
      overrideConfigFile: true,
      overrideConfig: [
        recommended,
        {
          rules: {
            'no-console': 'error',
            'prettier/prettier': [
              'error',
              { plugins, noCommentsKeepPatterns: ['^eslint-(disable|enable)\\b'] },
              { usePrettierrc: false },
            ],
          },
        },
      ],
      fix,
    });
    const [result] = await eslint.lintText(`// ordinary\n${expected}`, {
      filePath: 'example.js',
    });
    assert.ok(result);
    return result;
  }
  const { messages } = await lint(false);
  assert.equal(messages.length, 1);
  assert.ok(messages[0]);
  assert.equal(messages[0].ruleId, 'prettier/prettier');
  assert.deepEqual(messages[0].fix?.range, [0, 12]);
  const result = await lint(true);
  assert.equal(result.output, expected);
  assert.deepEqual(result.messages, []);
});

test('stylelint-prettier highlights and fixes the same comment', async () => {
  const expected =
    'a {\n  /* stylelint-disable-next-line color-no-hex */\n  color: #fff;\n}\n/* prettier-ignore */\nb{color:/* kept */red;}\n';
  const lint = (fix: boolean) =>
    stylelint.lint({
      code: `/* ordinary */\n${expected}`,
      codeFilename: path.resolve('example.css'),
      config: {
        plugins: ['stylelint-prettier'],
        rules: {
          'color-no-hex': true,
          'prettier/prettier': [
            true,
            { plugins, noCommentsKeepPrefixes: ['stylelint-disable-next-line'] },
          ],
        },
      },
      fix,
    });
  const warnings = (await lint(false)).results[0]?.warnings;
  assert.ok(warnings?.[0]);
  assert.equal(warnings.length, 1);
  const [{ rule, line, column, endLine, endColumn }] = warnings;
  assert.equal(rule, 'prettier/prettier');
  assert.deepEqual([line, column, endLine, endColumn], [1, 1, 2, 1]);
  const result = await lint(true);
  assert.equal(result.code, expected);
  assert.deepEqual(result.results[0]?.warnings, []);
});

test("the last plugin runs the preceding parser's preprocessing once", async () => {
  let calls = 0;
  const previous = {
    ...builtin.typescript,
    preprocess(text: string) {
      calls += 1;
      return Promise.resolve(text.replace('INPUT', '42 /*ordinary*/'));
    },
  };
  const ignored = '// prettier-ignore\nconst xs = [ 1, /* kept */2 ];\n';
  const input = `${ignored}export const x: number = INPUT;\n`;
  const expected = `${ignored}export const x: number = 42;\n`;
  for (const parser of [previous, () => Promise.resolve(previous)]) {
    const options = {
      parser: 'typescript',
      plugins: [{ parsers: { typescript: parser } } as Plugin, noComments],
    };
    assert.equal(await format(input, options), expected);
    assert.equal(await format(expected, options), expected);
  }
  assert.equal(calls, 4);
  assert.equal(await format(input, { parser: 'typescript', plugins: [noComments] }), input);
});
