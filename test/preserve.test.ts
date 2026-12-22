import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format } from 'prettier';

import * as plugin from '../src/index.ts';
import { checkFixture, checkMarked } from './utils/assertions.ts';
import { marks } from './utils/diagnostics.ts';
import { fixtures } from './utils/fixtures.ts';
import { clean, preprocess } from './utils/prettier.ts';

for (const fixture of fixtures.filter((item) => item.preserve))
  test(fixture.directory, () => checkFixture(fixture));

test('MDX leaves incomplete JSX and prose outside embedded code to Prettier', async () => {
  const input =
    '<Box.Title value={"} /*literal*/" /*ordinary*/}>\n\n# Heading\n\n</Box.Title>\n\nA {fn({ text: "}" }) /*ordinary*/} and `{/*literal*/}`';
  assert.deepEqual(await marks(input, { parser: 'mdx' }), []);
  assert.equal(await clean('mdx', input), await format(input, { parser: 'mdx' }));
});

test('style headers recognize escaped URLs, raw at-rule parameters and Less strings', async () => {
  const input =
    '@media screen /*ordinary*/ and (color) { a { background: u\\72l(x/*literal*/y); } }';
  const output = await preprocess('css', input);
  assert.doesNotMatch(output, /ordinary/u);
  assert.ok(output.includes('x/*literal*/y'));
  const less = await preprocess('less', '@x: `"/*literal*/"`; // ordinary\na { color: red; }');
  assert.ok(less.includes('`"/*literal*/"`'));
  assert.doesNotMatch(less, /ordinary/u);
});

test('MDX leaves inline markup and autolinks untouched', async () => {
  const input =
    'inline <Box literal="{/*literal*/}" id={1 /*ordinary*/} />\n\n<https://example.com/{/*literal*/}>';
  assert.deepEqual(await marks(input, { parser: 'mdx' }), []);
  assert.equal(await preprocess('mdx', input), input);
});

test('SCSS interpolation preserves nested string literals and cleans expression comments', async () => {
  const input = 'a { content: "#{fn("/*literal*/", 1 /*ordinary*/)}"; }';
  assert.equal(await preprocess('scss', input), input.replace('/*ordinary*/', ''));
});

test('embedded formatters cannot delete data from tagged template literals', async () => {
  const input =
    'const template = html`<!-- data --><p>Text</p>`;\nconst styles = css`/* data */a { color: red }`;\n';
  const options = { parser: 'typescript', plugins: [plugin] };
  assert.deepEqual(await marks(input, options), []);
  assert.equal(await format(input, options), await format(input, { parser: 'typescript' }));
});

test('unknown, invalid and unformatted Markdown fences keep their contents', async () => {
  const input = [
    '```text\n// example\n```',
    '```unknown\n/* example */\n```',
    '```ts\n// syntax error\nconst x: = 3;\n```',
    '<!-- prettier-ignore -->\n\n```ts\n// ignored\nlet  x = 1\n```',
  ].join('\n\n');
  assert.deepEqual(await marks(input, { parser: 'markdown' }), []);
  assert.equal(await clean('markdown', input), await format(input, { parser: 'markdown' }));
});

test('only static Angular metadata is code and removal cannot create interpolation', async () => {
  const input = [
    'const config = { template: "<!-- data -->", styles: "/* data */" };',
    '@Other({ template: "<!-- data -->" }) class First {}',
    // eslint-disable-next-line no-template-curly-in-string -- The Angular template contains an interpolation.
    '@Component({ template: `<!-- data -->${value}`, styles: build("/* data */") }) class Second {}',
    '@Component({ template: `$<!-- keep -->{value}`, styleUrls: ["/* data */"] }) class Third {}',
    String.raw`@Component({ template: "<p [title]=\"message\"><!-- keep --></p>", styles: "/* keep */p {}" }) class Fourth {}`,
  ].join('\n');
  for (const parser of ['typescript', 'babel-ts']) await checkMarked(parser, input);
});
