import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format } from 'prettier';

import * as plugin from '../src/index.ts';
import { checkMarked, checkResult } from './utils/assertions.ts';
import { checkHighlights, deletionMarkers, marks } from './utils/diagnostics.ts';
import { fixtures } from './utils/fixtures.ts';
import { clean } from './utils/prettier.ts';

const examples: [string, string][] = [
  ['markdown', '<!-- delete -->\n\n```angular-html\n<!-- delete embedded -->\n<p>Hi</p>\n```\n'],
  [
    'mdx',
    'export const name = "Ada"; // delete embedded\n\n{/* delete */}\n\n<p title={name /* delete embedded */}>Hi</p>',
  ],
  [
    'html',
    '<!-- delete -->\n<script type="text/babel">// delete embedded\nlet a = 1;</script>\n<p style="color: red; /* delete embedded */" onclick="run(/* delete embedded */)">Hi</p>',
  ],
  [
    'angular',
    '<!-- delete -->\n<p [title]="user // delete embedded" (click)="hi() // delete embedded">{{ name // delete embedded}}</p>',
  ],
  [
    'vue',
    `<template>
  <!-- delete -->
  <p :title="name /* delete embedded */">{{ name /* delete embedded */ }}</p>
</template>
<script setup lang="ts">
// delete embedded
const name = "Ada";
</script>
<style lang="scss">
p { // delete embedded
  color: teal;
}
</style>
<i18n lang="json">{/* delete embedded */"hello":"Hello"}</i18n>`,
  ],
  [
    'glimmer',
    '{{! delete }}\n<script>// delete embedded\nlet x = 1;</script>\n<style>/* delete embedded */p { color: red; }</style>',
  ],
  ['lwc', '<!-- delete -->\n<style>/* delete embedded */p { color: teal; }</style>'],
  [
    'mjml',
    '<mjml>\n<!-- delete -->\n<mj-head><mj-style>/* delete embedded */p { color: teal; }</mj-style></mj-head>\n</mjml>',
  ],
  [
    'typescript',
    '@Component({ template: `<p><!-- delete embedded -->Hello</p>`, styles: `p { /* delete embedded */ color: red; }` }) class App {} // delete',
  ],
];

for (const [parser, input] of examples) {
  test(`${parser} removes embedded comments only in auto mode`, async () => {
    await checkMarked(parser, input);
    await checkMarked(parser, input, { embeddedLanguageFormatting: 'off' });
  });
}

for (const { directory, input, expected, options, preserve } of fixtures) {
  test(`embedding off and back on in ${directory}`, async () => {
    const off = { ...options, embeddedLanguageFormatting: 'off' } as const;
    const markers = preserve ? [] : deletionMarkers(input, options);
    const hasEmbedded = markers.some(([text]) => text.includes('embedded'));
    if (!hasEmbedded) await checkHighlights(input, off, markers);
    const output = hasEmbedded
      ? await checkMarked(options.parser, input, off)
      : await checkResult(input, expected, off);
    assert.equal(await clean(options.parser, output, options), expected);
  });
}

test('front matter follows Prettier in every host that embeds YAML', async () => {
  for (const parser of [
    'css',
    'scss',
    'less',
    'markdown',
    'mdx',
    'html',
    'vue',
    'angular',
    'lwc',
    'mjml',
    'glimmer',
  ]) {
    const input = '---\ntitle: Page # nested\n---\n';
    for (const embeddedLanguageFormatting of ['auto', 'off'] as const) {
      const options = { parser, embeddedLanguageFormatting };
      const expected = embeddedLanguageFormatting === 'auto' ? ['# nested'] : [];
      assert.deepEqual(await marks(input, options), expected, parser);
      assert.equal(
        await clean(parser, input, options),
        await format(expected.length ? input.replace(' # nested', '') : input, options),
        parser,
      );
    }
  }
});

test('fences follow language metadata supplied to Prettier by the project', async () => {
  const input = '```example\n// nested\nconst x:number=1\n```\n';
  const language = {
    languages: [{ name: 'example', parsers: ['typescript'] }],
  };
  const options = { parser: 'markdown', plugins: [language] };
  assert.deepEqual(await marks(input, { parser: 'markdown' }), []);
  assert.deepEqual(await marks(input, options), ['// nested']);
  assert.equal(
    await format(input, { ...options, plugins: [language, plugin] }),
    await format(input.replace('// nested\n', ''), options),
  );
});

test('YAML delegates JSON configuration files only when Prettier does', async () => {
  const input = '{\n  // nested\n  "singleQuote": true\n}\n';
  for (const filepath of ['.prettierrc', '.stylelintrc', '.lintstagedrc']) {
    const options = { parser: 'yaml', filepath };
    assert.deepEqual(await marks(input, options), ['// nested']);
    assert.equal(
      await clean('yaml', input, options),
      await format(input.replace('  // nested\n', ''), options),
    );
    const off = { ...options, embeddedLanguageFormatting: 'off' } as const;
    assert.deepEqual(await marks(input, off), []);
    assert.equal(await clean('yaml', input, off), await format(input, off));
  }
  assert.deepEqual(await marks(input, { parser: 'yaml', filepath: 'config.yml' }), []);
});

test('Markdown comments remain native and raw script text stays literal', async () => {
  const input = '<!-- one --> <!-- two -->\n\n<script>// example\nconst x = 1;</script>\n';
  for (const embeddedLanguageFormatting of ['auto', 'off'] as const) {
    const options = { parser: 'markdown', embeddedLanguageFormatting };
    assert.deepEqual(await marks(input, options), ['<!-- one -->', '<!-- two -->']);
    assert.equal(
      await clean('markdown', input, options),
      '<script>// example\nconst x = 1;</script>\n',
    );
  }
});

test("the project's fence aliases take precedence over built-in aliases", async () => {
  const language = {
    languages: [{ name: 'Query', aliases: ['ts'], parsers: ['graphql'] }],
  };
  const input = '```ts\n# nested\ntype Query { name: String }\n```\n';
  const options = { parser: 'markdown', plugins: [language] };
  assert.deepEqual(await marks(input, options), ['# nested']);
  assert.equal(
    await format(input, { ...options, plugins: [language, plugin] }),
    await format(input.replace('# nested\n', ''), options),
  );
});

test('recognizes Markdown front matter, embedded source, fenced examples and inline code', async () => {
  const input = [
    '---',
    'title: "#literal" # ordinary',
    '---',
    '',
    '<!-- prettier-ignore-start -->',
    '',
    '> ```ts',
    '> const arr  = [1, /*ordinary*/2]',
    '> ```',
    '',
    '<!-- prettier-ignore-end -->',
    '',
    '`<!--literal-->`',
    '',
    '```text',
    '<!--literal-->',
    '```',
  ].join('\n');
  await checkResult(input, `${input.replace(' # ordinary', '')}\n`, {
    parser: 'markdown',
  });
});

test('MDX preserves intervening prose and parses comments in expressions and attributes', async () => {
  const input =
    '{/*ordinary*/} hello {/*eslint-disable-next-line*/}\n\n<A value={"/*literal*/" /*ordinary*/}>{1 /*ordinary*/ + 2}</A>\n\n<p>{a /*ordinary*/ + b}</p>';
  const expected =
    'hello {/* eslint-disable-next-line */}\n\n<A value={"/*literal*/"}>{1 + 2}</A>\n\n<p>{a + b}</p>\n';
  await checkResult(input, expected, {
    parser: 'mdx',
    noCommentsKeepPatterns: ['^eslint-disable'],
  });
});

test('template bindings distinguish expressions, literal attributes and non-binding subtrees', async () => {
  for (const [parser, source] of [
    [
      'vue',
      `<template>
 <div :title="name /* delete */" @click="go(/* delete */)" title="/* literal */">{{ a /* delete */ + b }}</div>
 <div v-pre><template>{{ a /* literal */ }}</template></div>
 </template>`,
    ],
    [
      'angular',
      `<div [title]="name // delete" title="// literal">{{ a // delete}}</div>
 <p ngNonBindable>{{ a // literal}}</p>`,
    ],
  ] as const)
    await checkMarked(parser, source);
});
