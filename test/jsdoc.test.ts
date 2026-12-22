import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format } from 'prettier';

import * as plugin from '../src/index.ts';
import { checkMarked } from './utils/assertions.ts';
import { marks } from './utils/diagnostics.ts';
import { clean, javascriptParsers } from './utils/prettier.ts';

test('JSDoc survives on private and public members, local declarations and exports', async () => {
  const source = `/** API */
export interface Api {
  /** Response */
  read(): string;
}
/** Options */
export type Options = {
  /** Size */
  size: number;
};
/** Public class */
export default class Service {
  /** Visible */
  public run() {}
  /** Hidden */
  private internal() {}
  /** Secret */
  #private() {}
}
/** Later */
function helper() {}
export { helper as utility };
/** Local */
const local = 1;
/** @public */
function annotated() {}
`;
  const options = { parser: 'typescript', plugins: [plugin] };
  assert.deepEqual(await marks(source, options), []);
  assert.equal(await format(source, options), await format(source, { parser: 'typescript' }));
});

test('all JS parsers preserve documentation independently of tags', async () => {
  const expected = [
    '/** Local */',
    'function f() {}',
    '/** @projectTag custom */',
    'export function g() {}',
    '/** @type {number} */',
    'const x = 1;',
    '',
  ].join('\n');
  const input = `// @param ordinary\n/* @type {string} */\n/*** divider ***/\n${expected}`;
  for (const parser of javascriptParsers) {
    const options = { plugins: [plugin], parser };
    assert.deepEqual(
      await marks(input, options),
      ['// @param ordinary', '/* @type {string} */', '/*** divider ***/'],
      parser,
    );
    assert.equal(await format(input, options), expected, parser);
    assert.equal(await format(expected, options), expected, parser);
  }
});

test('all JS parsers remove untagged explanations before control flow', async () => {
  const source = `const iterator = {
  /** Close the iterator. */
  return() {
    /** delete */ return { done: true };
  }
};
/** Process items. */
function processItems(items) {
  /** Pending items. */
  const pending = items.slice();
  /** delete */ for (const item of pending) {
    /** delete */ if (!item) /** delete */ continue;
    /** delete */ switch (item) {
      case 1: /** delete */ break;
      default: /** delete */ throw new Error();
    }
  }
  /** delete */ for (const key in items) consume(key);
  /** delete */ for (;;) break;
  /** delete */ while (pending.length) pending.pop();
  /** delete */ do consume(items); while (false);
  /** delete */ try {
    /** delete */
    // delete
    /** delete */ return items;
  } finally {
    /** Ambiguous. */
    finish();
  }
}
`;
  for (const parser of javascriptParsers) await checkMarked(parser, source);
});

test('tags, configured exceptions and ignored statements survive beside explanations', async () => {
  const source = `function read(value) {
  /** @projectTag custom */
  if (!value) throw new Error();
  /** See {@link read}. */
  if (value.ready) return value;
  /**
   * Retry the read.
   * @example read(value)
   */
  while (value.busy) wait();
  /** WARNING: timeout */
  if (value.expired) return null;
  // prettier-ignore
  if (value.cached) { /** protected */ return  value; }
  /**
   * Explain the result.
   */
  return value.read();
}
`;
  const explanation = '/**\n   * Explain the result.\n   */';
  for (const parser of javascriptParsers) {
    const options = { parser, noCommentsKeepPrefixes: ['WARNING'] };
    assert.deepEqual(await marks(source, options), [explanation], parser);
    const output = await clean(parser, source, options);
    assert.equal(
      output,
      await format(source.replace(`  ${explanation}\n`, ''), { parser }),
      parser,
    );
    assert.equal(await clean(parser, output, options), output, parser);
  }
});

test('Vue expressions and embedded TypeScript follow the same control flow rule', async () => {
  const input = `<template>
  <button @click="() => { /** delete embedded */ if (ready) run(); }">Run</button>
</template>
<script setup lang="ts">
/** Start the job. */
function run() {
  // prettier-ignore
  if (busy) { /** protected */ return; }
  /** delete embedded */
  if (ready) start();
}
</script>`;
  await checkMarked('vue', input);
  await checkMarked('vue', input, { embeddedLanguageFormatting: 'off' });
});

test('documentation survives intervening directives, object exports and CommonJS', async () => {
  const source = `/** API */
// prettier-ignore
export const service = { /** Read */ read() {} };
/** Factory */
function create() {}
/** Alias */
module.exports = create;
/** Extra */
exports.extra = 1;
`;
  const options = { parser: 'babel', plugins: [plugin] };
  assert.deepEqual(await marks(source, options), []);
  assert.equal(await format(source, options), await format(source, { parser: 'babel' }));
});

test('JSDoc preserves checkJs parameter types and stripInternal annotations', async () => {
  for (const [parser, source] of [
    [
      'babel',
      '/** @param {string} value */\nfunction upper(value) {\n  return value.toUpperCase();\n}\n',
    ],
    ['typescript', '/** @internal */\nexport const hidden = 1;\n'],
    [
      'babel',
      '/*** @param {string} value */\nfunction upper(value) {\n  return value.toUpperCase();\n}\n',
    ],
  ] as const) {
    const options = { parser, plugins: [plugin] };
    assert.deepEqual(await marks(source, options), []);
    assert.equal(await format(source, options), source);
  }
});

test('JSDoc follows embedded JS and TS without leaking into styles or JSON', async () => {
  for (const [parser, source, removed] of [
    [
      'vue',
      '<template>\n  <div :title="/** @type {string} */ (name) /* ordinary */"/>\n</template>\n<script lang="ts">\n/** Description */\nconst x = 1;\n</script>\n<style>/** CSS */ .a { color: red; }</style>\n',
      ['/* ordinary */', '/** CSS */'],
    ],
    [
      'html',
      '<script>\n/** Local */\nfunction f() {}\n</script>\n<script type="application/json">/** JSON */{"x":1}</script>',
      ['/** JSON */'],
    ],
    ['markdown', '```ts\n/** Local */\nconst x = 1; // ordinary\n```\n', ['// ordinary']],
    ['mdx', '<X title={/** @type {string} */ (name) /* ordinary */} />', ['/* ordinary */']],
    ['babel', 'const view = <i>{/** keep */}{/* ordinary */}</i>;', ['/* ordinary */']],
  ] as const) {
    const options = { parser, plugins: [plugin] };
    assert.deepEqual(await marks(source, options), removed, parser);
    const output = await format(source, options);
    for (const [comment] of source.matchAll(/\/\*\*.*?\*\//gu))
      assert.equal(output.includes(comment), !removed.some((text) => text === comment), parser);
    assert.doesNotMatch(output, /ordinary/u);
    assert.equal(await format(output, options), output, parser);
  }
});

test('MDX retains the JSDoc opener after repeated formatting', async () => {
  const options = { parser: 'mdx', plugins: [plugin] };
  const expected = '{/** Local */}\n\nText {/** @custom tag */} here.\n';
  const input = `{/* ordinary */}\n\n${expected}`;
  assert.deepEqual(await marks(input, options), ['/* ordinary */']);
  assert.equal(await format(input, options), expected);
  assert.equal(await format(expected, options), expected);
});

test('JSDoc retains narrative, nested examples and annotation continuations inside ignored code', async () => {
  const declaration = [
    '// prettier-ignore',
    'const  fn = (',
    '  /** Ordinary description.',
    '   * @example',
    '   * ```ts',
    '   * @internal',
    '   * ```',
    '   * @param {string} value',
    '   *   argument details',
    '   * @example another example',
    '   * @deprecated Use the replacement',
    '   *   starting in v2.',
    '   */',
    '  value',
    ') => value;',
    '',
  ];
  const source = declaration.join('\n');
  for (const parser of ['babel', 'typescript']) {
    assert.deepEqual(await marks(source, { parser }), []);
    assert.equal(await clean(parser, source), source);
  }
});

test('JSDoc examples and license notices survive together', async () => {
  const example = '/**\n * @example\n * ~~~ts\n * @deprecated\n * ~~~\n */\n';
  const license =
    '/**\n * Copyright Example\n * @license MIT\n * @example Retain notice in full.\n */\n';
  assert.equal(
    await clean('typescript', `${example + license}class X {}\n`),
    `${example + license}class X {}\n`,
  );
});
