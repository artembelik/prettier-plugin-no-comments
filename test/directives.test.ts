import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format } from 'prettier';

import { directives } from '../src/directives.ts';
import * as plugin from '../src/index.ts';
import { checkMarked, checkResult } from './utils/assertions.ts';
import { marks } from './utils/diagnostics.ts';

test('the internal directive registry is a frozen map of named patterns', () => {
  const examples = {
    PRETTIER: 'prettier-ignore',
    PRETTIER_TEMPLATE: ' HTML ',
    PRETTIER_PRAGMA: '@format',
    TYPESCRIPT: '@ts-expect-error: reason',
    TYPESCRIPT_TRIPLE_SLASH: '/ <reference types="node" />',
    FLOW: '@flow',
    FLOW_TYPES: ': number',
    JSX: '@jsxImportSource react',
    VUE: '@vue-ignore',
    ANGULAR_I18N: 'i18n:page title',
    LICENSE: 'SPDX-License-Identifier: MIT',
    SPDX_COPYRIGHT: 'SPDX-FileCopyrightText: 2026 Example',
    SPDX_SNIPPET: 'SPDX-SnippetBegin',
    IE_CONDITIONAL_COMMENT: '[if IE]>fallback<![endif]',
  };
  assert.ok(Object.isFrozen(directives));
  assert.deepEqual(Object.keys(directives).sort(), Object.keys(examples).sort());
  for (const [name, text] of Object.entries(examples)) {
    assert.ok(directives[name as keyof typeof directives].test(text), name);
  }
});

test('preserves SPDX notices and boundaries but removes ordinary comments inside snippets', async () => {
  const input = [
    '// SPDX-FileCopyrightText: 2026 Example',
    '// SPDX-License-Identifier: Apache-2.0',
    '// SPDX-SnippetBegin',
    '// SPDX-SnippetCopyrightText: 2025 Example',
    '// SPDX-License-Identifier: MIT',
    '// delete',
    'export const limit = 10;',
    '// SPDX-SnippetEnd',
    '',
  ].join('\n');
  await checkMarked('typescript', input);
});

test('removes SPDX lookalikes and mentions in prose', async () => {
  const comments = [
    '# SPDX-Custom: internal',
    '# SPDX-FileCopyrightTextExtra: example',
    '# SPDX-SnippetCopyrightText missing colon',
    '# SPDX-SnippetBeginning',
    '# SPDX-SnippetEnd: extra',
    '# See SPDX-SnippetBegin for details',
  ];
  const expected = 'limit: 10\n';
  const input = [...comments, expected].join('\n');
  const options = { parser: 'yaml' };
  assert.deepEqual(await marks(input, options), comments);
  await checkResult(input, expected, options);
});

test('preserves the shebang and TypeScript directives with arguments', async () => {
  const header =
    '#!/usr/bin/env node\n/// <reference types="node" />\n// @ts-expect-error demo\nconst x: number = "test";\n';
  const input = `${
    header
  }/* eslint-disable-next-line no-console -- demo */\nconsole.log(x);\n// words with prettier-ignore\n/* ordinary */\n`;
  await checkResult(input, `${header}console.log(x);\n`, {
    parser: 'typescript',
  });
});

test('compiler comments are scoped to their languages, including nested scripts', async () => {
  for (const [parser, input, removed, expected = input] of [
    [
      'typescript',
      '/// <reference types="node" />\n// @ts-ignore\n// @flow\nconst x = 1;',
      ['// @flow'],
      '/// <reference types="node" />\n// @ts-ignore\nconst x = 1;',
    ],
    ['babel', '// @ts-check\n// @ts-expect-error: reason\nconst x = 1;', []],
    ['babel', '// @flow\nconst x = f<T>(val);', []],
    ['flow', '/*:: type Id = number; */\nconst x /*: Id */ = 1;', []],
    ['babel-ts', '/** @jsxImportSource react */\nconst el = <p />;', []],
    [
      'angular',
      '<!-- i18n:heading -->Title<!-- /i18n --><!-- @vue-ignore -->',
      ['<!-- @vue-ignore -->'],
      '<!-- i18n:heading -->Title<!-- /i18n -->',
    ],
    [
      'html',
      '<!-- @vue-ignore --><!-- i18n --><!--[if IE]>fallback<![endif]-->',
      ['<!-- @vue-ignore -->', '<!-- i18n -->'],
      '<!--[if IE]>fallback<![endif]-->',
    ],
    [
      'vue',
      '<template><!-- @vue-ignore --><!-- @ts-ignore --><p /></template>\n<script lang="ts">\n// @ts-ignore\nconst x = 1;\n</script>\n<style>/* @ts-ignore */ p {color:red}</style>',
      ['<!-- @ts-ignore -->', '/* @ts-ignore */'],
      '<template><!-- @vue-ignore --><p /></template>\n<script lang="ts">\n// @ts-ignore\nconst x = 1;\n</script>\n<style>p {color:red}</style>',
    ],
    ['yaml', '# @ts-ignore\n# @vue-skip\nkey: 1', ['# @ts-ignore', '# @vue-skip'], 'key: 1'],
    [
      'markdown',
      '<!-- @ts-check -->\n\n```ts\n// @ts-check\nconst x = 1;\n```',
      ['<!-- @ts-check -->'],
      '```ts\n// @ts-check\nconst x = 1;\n```',
    ],
    ...['json', 'json5', 'jsonc', 'json-stringify'].map(
      (jsonParser) =>
        [
          jsonParser,
          '// @ts-ignore\n/** @type {string} */\n{"x":1}',
          ['// @ts-ignore', '/** @type {string} */'],
          '{"x":1}',
        ] as const,
    ),
  ] as const) {
    const options = { parser, plugins: [plugin] };
    assert.deepEqual(await marks(input, options), removed, parser);
    await checkResult(input, await format(expected, { parser }), { parser });
  }
});

test('Flow pragmas in file headers preserve the Babel interpretation of type arguments', async () => {
  for (const header of [
    '/*\n * header\n * @flow\n */',
    '/** @noflow */',
    '// header @flow strict',
  ]) {
    const source = `${header}\nconst x = f<T>(val);\n`;
    const input = `${source}// ordinary @flow mention\n`;
    const options = { parser: 'babel', plugins: [plugin] };
    assert.deepEqual(await marks(input, options), ['// ordinary @flow mention']);
    assert.equal(await format(input, options), source);
  }
});

test('Prettier pragmas and language markers still control formatting', async () => {
  const input = [
    '/** @format',
    ' * Project header',
    ' */',
    'const htmlText = /* HTML */ /* ordinary */ `<div    id="open"  ><span>Hi</span></div>`;',
    'const query = /* GraphQL */ `query Q {me{name}}`;',
    '/* GraphQL */',
    'const x = 1;',
    '',
  ].join('\n');
  for (const parser of ['babel', 'typescript']) {
    const options = { plugins: [plugin], parser };
    assert.deepEqual(await marks(input, options), ['/* ordinary */', '/* GraphQL */']);
    const output = await format(input, options);
    assert.equal(
      output,
      await format(input.replace('/* ordinary */ ', '').replace('/* GraphQL */\n', ''), { parser }),
    );
    assert.equal(await format(output, options), output);
  }
});
