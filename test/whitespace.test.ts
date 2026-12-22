import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format, getSupportInfo } from 'prettier';

import * as plugin from '../src/index.ts';
import { marks } from './utils/diagnostics.ts';
import { clean, javascriptParsers, preprocess } from './utils/prettier.ts';

const families: [string[], string, string, string][] = [
  [javascriptParsers, 'const a = 1;', 'const b = 2;', '// delete'],
  [['css', 'less', 'scss'], '.a {}', '.b {}', '/* delete */'],
  [['html', 'angular', 'lwc', 'mjml', 'glimmer'], '<i>a</i>', '<i>b</i>', '<!-- delete -->'],
  [['vue'], '<template>\n  <i>a</i>', '  <i>b</i>\n</template>', '<!-- delete -->'],
  [['markdown', 'remark'], 'first', 'second', '<!-- delete -->'],
  [['mdx'], 'first', 'second', '{/* delete */}'],
  [['yaml'], 'a: 1', 'b: 2', '# delete'],
  [['json', 'jsonc', 'json5', 'json-stringify'], '{"a": 1,', '"b": 2}', '// delete'],
  [['graphql'], 'type A {', '  b: ID\n}', '# delete'],
];

test('standalone lines disappear and existing empty lines survive in every built-in parser', async (context) => {
  const covered = new Set();
  for (const [parsers, before, after, comment] of families) {
    for (const parser of parsers) {
      covered.add(parser);
      await context.test(parser, async () => {
        const source = [before, `  ${comment}  `, '', `  ${comment}`, after].join('\n');
        const expected = [before, '', after].join('\n');
        assert.equal(await preprocess(parser, source), expected);
        assert.equal(
          await format(source, { parser, plugins: [plugin] }),
          await format(expected, { parser }),
        );
      });
    }
  }
  for (const { parsers } of (await getSupportInfo()).languages)
    for (const parser of parsers) assert.ok(covered.has(parser), parser);
});

test('keeps inline newlines, directives, intentional gaps, tabs and EOF boundaries', async () => {
  const lines = [
    '// prettier-ignore',
    'const x = [',
    '',
    '\t/* first',
    '    second */ /* third */  ',
    '',
    '  1, // tail',
    '  2,',
    '];',
    '// end',
  ];
  const expected = [...lines.slice(0, -1), ''];
  for (const eol of ['\n', '\r\n']) {
    assert.equal(
      await preprocess('babel', lines.slice(1).join(eol)),
      ['const x = [', '', '', '  1, ', '  2,', '];', ''].join(eol),
    );
    assert.equal(await preprocess('babel', lines.join(eol)), expected.join(eol));
    assert.equal(
      await format(lines.join(eol), {
        parser: 'babel',
        plugins: [plugin],
        endOfLine: eol === '\n' ? 'lf' : 'crlf',
      }),
      expected.join(eol),
    );
  }
});

test('removes JSX containers, Handlebars comments and embedded comment lines at their original positions', async () => {
  const cases: [string, string, string][] = [
    [
      'typescript',
      'const x = <div>\n  a\n  {/* delete */}\n\n  b\n</div>;',
      'const x = <div>\n  a\n\n  b\n</div>;',
    ],
    ['glimmer', '<div>\n  a\n  {{!-- delete --}}\n\n  b\n</div>', '<div>\n  a\n\n  b\n</div>'],
    [
      'html',
      '<script>/* inline */\nlet a;\n // delete\n\nlet b;\n</script>',
      '<script>\nlet a;\n\nlet b;\n</script>',
    ],
    ['markdown', '> first\n> <!-- delete -->\n>\n> second', '> first\n>\n> second'],
    ['mdx', '> > first\n> > {/* delete */}\n> > second', '> > first\n> > second'],
    ['markdown', '---\na: 1\n# delete\n\nb: 2\n---\n', '---\na: 1\n\nb: 2\n---\n'],
    [
      'markdown',
      '> ```js\n> // delete\n> const a = 1;\n>\n> // delete\n> ```',
      '> ```js\n> const a = 1;\n>\n> ```',
    ],
    ['markdown', '```js\n// delete\n```\n', '```js\n```\n'],
    ['graphql', 'type X {\n  a: ID\n  # delete\n\n  b: ID\n}', 'type X {\n  a: ID\n\n  b: ID\n}'],
  ];
  for (const [parser, source, expected] of cases)
    assert.equal(await preprocess(parser, source), expected, parser);
});

test('CodeQL permissions stay adjacent and the next section keeps its intentional gap', async () => {
  const source =
    'permissions:\n  # Read workflow metadata.\n  actions: read\n  # Check out the repository.\n  contents: read\n  # Upload CodeQL results.\n  security-events: write\n\nstrategy:\n  fail-fast: false\n';
  const expected =
    'permissions:\n  actions: read\n  contents: read\n  security-events: write\n\nstrategy:\n  fail-fast: false\n';
  assert.equal(await format(source, { parser: 'yaml', plugins: [plugin] }), expected);
});

test('JSX spaces next to a comment survive a line break on either side', async () => {
  for (const parser of ['babel', 'typescript']) {
    for (const separator of [' {/* delete */}\n', '\n  {/* delete */} ']) {
      const input = `<span>\n  {price}${separator}{unit}\n</span>;`;
      assert.deepEqual(await marks(input, { parser }), ['/* delete */']);
      assert.equal(await clean(parser, input), '<span>\n  {price} {unit}\n</span>;\n');
    }
  }
});

test('CSS keeps compound selectors, token boundaries, strings and unquoted URLs', async () => {
  const input =
    '.link[href="x"]/*ordinary*/.b{--size:1/*a*//*b*/em;--x:url(x/*literal*/y);content:"/*literal*/"}';
  assert.equal(
    await preprocess('css', input),
    '.link[href="x"].b{--size:1 em;--x:url(x/*literal*/y);content:"/*literal*/"}',
  );
  for (const parser of ['scss', 'less']) {
    const output = await clean(
      parser,
      'a{ content: "//literal"; background: url(https://example.com/img.svg); // ordinary\n color:/*ordinary*/red; }',
    );
    assert.match(output, /https:\/\/example.com\/img.svg/u);
    assert.match(output, /"\/\/literal"/u);
    assert.doesNotMatch(output, /ordinary/u);
  }
});
