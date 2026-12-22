import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format } from 'prettier';

import * as plugin from '../src/index.ts';
import { checkMarked } from './utils/assertions.ts';
import { marks } from './utils/diagnostics.ts';
import { clean } from './utils/prettier.ts';

test('third-party rules require explicit configuration', async () => {
  const comments = [
    'eslint-disable-next-line no-console -- reason',
    'global window',
    'stylelint-disable-next-line color-no-hex -- reason',
    'markdownlint-disable MD013',
    'template-lint-disable no-bare-strings',
    'yamllint disable-line rule:truthy',
    'yamllint-disable-line',
    'yaml-language-server: $schema=demo.json',
    'biome-ignore lint/style',
    'deno-lint-ignore-file',
    '@noSelfInFile',
    'svelte-ignore a11y_click_events_have_key_events',
    'webpackChunkName: "ui"',
    '@vite-ignore',
    '#__PURE__',
    '@__MANGLE_PROP__',
    '# sourceMappingURL=app.js.map',
    '@vitest-environment jsdom',
    '@jest-environment node',
    'istanbul ignore next',
    'c8 ignore next',
    'v8 ignore next',
    '#include virtual="/header"',
  ].map((text) => `// ${text}`);
  const input = [...comments, 'const x = 1;', ''].join('\n');
  assert.deepEqual(await marks(input, { parser: 'babel' }), comments);
  assert.equal(await clean('babel', input), 'const x = 1;\n');
});

test('protects literals and mixed JSX directives', async () => {
  const output = await clean(
    'typescript',
    'const a = <div title="/*literal*/">A{/* ordinary */}{/* eslint-disable-next-line */}{/*ordinary*/}B</div>',
    { noCommentsKeepPrefixes: ['eslint-disable-next-line'] },
  );
  assert.match(output, /title="\/\*literal\*\/"/u);
  assert.match(output, /eslint-disable-next-line/u);
  assert.doesNotMatch(output, /ordinary|\{\}/u);
});

test('literal keep prefixes apply at word boundaries and reach embedded languages', async () => {
  const source = [
    '---',
    '# todo should be resolved in #123',
    '# todoist',
    'name: demo',
    '---',
    '',
    '<!-- release[1]: deploy -->',
    '',
    '```js',
    '// todo: keep',
    '// ordinary',
    'const x = 1;',
    '```',
    '',
  ].join('\n');
  const options = {
    parser: 'markdown',
    plugins: [plugin],
    noCommentsKeepPrefixes: ['todo', 'release[1]'],
  };
  assert.deepEqual(await marks(source, options), ['# todoist', '// ordinary']);
  assert.equal(
    await format(source, options),
    source.replace('# todoist\n', '').replace('// ordinary\n', ''),
  );
  assert.deepEqual(
    await marks('# todo should be resolved in #123\na: 1\n', {
      parser: 'yaml',
    }),
    ['# todo should be resolved in #123'],
  );
});

test('patterns match normalized bodies and preserve complete blocks, with literal prefixes', async () => {
  const options = {
    plugins: [plugin],
    parser: 'babel',
    noCommentsKeepPrefixes: ['release[1]'],
    noCommentsKeepPatterns: ['^eslint-(disable|enable)\\b', 'issue #\\d+$', '^@owner\\b'],
  };
  const expected = [
    '// release[1]: deploy',
    '// eslint-disable-next-line no-console',
    '// see issue #123',
    '/*',
    ' * @owner frontend',
    ' * Full description',
    ' * @example Run it',
    ' */',
    'const x = 1;',
    '',
  ].join('\n');
  const removed = ['// ESLINT-disable', '// eslint-disablement', '// issue #id', '// release1'];
  const input = [...removed, expected].join('\n');
  assert.deepEqual(await marks(input, options), removed);
  assert.equal(await format(input, options), expected);
  assert.equal(await format(expected, options), expected);
});

test('user patterns reach front matter, markup, scripts and styles in one document', async () => {
  const input = [
    '---',
    '# ticket 12',
    'title: Page',
    '---',
    '',
    '<!-- ticket 13 -->',
    '',
    '```vue',
    '<script>',
    '// ticket 14',
    'const x = 1;',
    '</script>',
    '<style>',
    '/* ticket 15 */',
    '/* ticket pending */',
    'a { color: red; }',
    '</style>',
    '```',
    '',
  ].join('\n');
  const options = {
    parser: 'markdown',
    plugins: [plugin],
    noCommentsKeepPatterns: ['^ticket \\d+$'],
  };
  assert.deepEqual(await marks(input, options), ['/* ticket pending */']);
  const output = await format(input, options);
  assert.equal(
    output,
    await format(input.replace('/* ticket pending */\n', ''), {
      parser: 'markdown',
    }),
  );
  assert.equal(await format(output, options), output);
});

test('only prettier-ignore protects the following node', async () => {
  const marker = '// no-comments-keep reason';
  const input = `${marker}\n// prettier-ignore\nconst xs = [ 1, /* ordinary */2 ];\n`;
  const expected = '// prettier-ignore\nconst xs = [ 1, /* ordinary */2 ];\n';
  const options = { parser: 'babel', plugins: [plugin] };
  assert.deepEqual(await marks(input, options), [marker]);
  assert.equal(await format(input, options), expected);

  const configured = {
    ...options,
    noCommentsKeepPrefixes: ['no-comments-keep'],
  };
  assert.deepEqual(await marks(input, configured), []);
  assert.equal(await format(input, configured), `${marker}\n${expected}`);
});

test('Node.js coverage directives are opt-in and the shebang always survives', async () => {
  const header = '#!/usr/bin/env node\n';
  const code = 'console.log(process.argv[2] ?? "World");\n';
  const disable = '/* node:coverage disable */';
  const enable = '/* node:coverage enable */';
  const input = `${header + disable}\n// delete\n${code}${enable}\n`;
  const parser = 'babel';
  assert.deepEqual(await marks(input, { parser }), [disable, '// delete', enable]);
  assert.equal(await clean(parser, input), header + code);
  const options = { noCommentsKeepPrefixes: ['node:coverage'] };
  assert.deepEqual(await marks(input, { parser, ...options }), ['// delete']);
  assert.equal(await clean(parser, input, options), `${header + disable}\n${code}${enable}\n`);
});

test('Angular applies keep rules to templates and styles embedded by Prettier', async () => {
  const input = `@Component({
  template: \`<p [title]="message"><!-- i18n: Greeting --><!-- todo --><!-- delete -->Hi<!-- /i18n --></p>\`,
  styles: \`p::after { content: "/* data */"; }
    /* ticket 12 *//* delete */\`,
})
class Greeting {}
`;
  for (const parser of ['typescript', 'babel-ts'])
    await checkMarked(parser, input, {
      noCommentsKeepPrefixes: ['todo'],
      noCommentsKeepPatterns: ['^ticket [0-9]+$'],
    });
});

test('custom patterns use the default JavaScript RegExp flags', async () => {
  await checkMarked('babel', '// issue #123\n// delete\nconst value = 1;\n', {
    noCommentsKeepPatterns: ['^issue \\#\\d+$'],
  });
});
