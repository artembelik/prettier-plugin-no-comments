import assert from 'node:assert/strict';
import { test } from 'node:test';
import { format } from 'prettier';

import * as plugin from '../src/index.ts';
import { checkMarked, checkResult } from './utils/assertions.ts';
import { findComments, marks } from './utils/diagnostics.ts';
import { clean, javascriptParsers, preprocess } from './utils/prettier.ts';

test('prettier-ignore protects exactly the following node across JS parsers', async () => {
  const source = [
    'const label = "prettier-ignore";',
    '// delete',
    'const values = [',
    '  // prettier-ignore',
    '  {x: 1, /* kept */y: 2},',
    '  {x: 1, /* delete */y: 2},',
    '];',
    'const result = /* prettier-ignore */ fn(1, /* kept */2);',
    '// delete',
    '',
  ].join('\n');
  for (const parser of javascriptParsers) await checkMarked(parser, source);
});

test('ignored JSX, decorators and nested expressions retain their comments', async () => {
  await checkMarked(
    'typescript',
    '// prettier-ignore\n@dec()\nexport class A {\n // kept\n x = [ /* kept */1 ];\n}\n// delete\nconst b = 1;',
  );
  await checkMarked(
    'babel',
    'const a = <div>{/* prettier-ignore */}\n<X   a={a /* kept */ + 1}>{/* kept */}</X><Y>{/* delete */}</Y></div>',
  );
  await checkMarked(
    'mdx',
    '<Card value={/* prettier-ignore */ fn(1, /* kept */2)} other={1 /* delete */ + 2} />',
  );
});

test('ignored HTML attributes are scoped to one element and the requested names', async () => {
  await checkMarked(
    'angular',
    '<!-- prettier-ignore-attribute [title] -->\n<div [title]="name // kept" [id]="name // delete"><!-- delete --></div>\n<p [title]="name // delete"></p>',
  );
  await checkMarked(
    'vue',
    '<template>\n<!-- prettier-ignore-attribute :title -->\n<div :title="a /* kept */+1" :id="b /* delete */+1"><!-- delete --></div>\n</template>',
  );
  await checkMarked(
    'vue',
    '<template>\n<!-- prettier-ignore-attribute -->\n<div :title="a /* kept */+1" :id="b /* kept */+1"><!-- delete --></div>\n</template>',
  );
});

test('ignore does not extend into adjacent embedded blocks', async () => {
  await checkMarked(
    'mjml',
    `<mjml>
  <mj-head>
    <!-- prettier-ignore -->
    <mj-style>.title { /* kept */ color:teal; }</mj-style>
    <mj-style>.label { /* delete */ color:gray; }</mj-style>
  </mj-head>
</mjml>`,
  );
  await checkMarked(
    'html',
    '<!-- prettier-ignore -->\n<script>\n// kept\nlet a=1;\n</script>\n<script>\n// delete\nlet b=2;\n</script>',
  );
  await checkMarked(
    'markdown',
    '<!-- prettier-ignore -->\n\n```ts\nconst a=1; // kept\n```\n\n<!-- delete -->',
  );
  await checkMarked(
    'markdown',
    '> ```ts\n> // prettier-ignore\n> const a= [1,/* kept */2];\n> // delete\n> const x=1;\n> ```\n',
  );
  await checkMarked(
    'mdx',
    '{/* prettier-ignore-start */}\n\n<X  id="x">{/* kept */}</X>\n\n{/* prettier-ignore-end */}\n\n{/* delete */}',
  );
});

test('a missing Markdown range end leaves subsequent comments removable', async () => {
  const options = { parser: 'markdown', plugins: [plugin] };
  const start = '<!-- prettier-ignore-start -->';
  const input = `${start}\n\n<!-- delete -->\n`;
  assert.deepEqual(await marks(input, options), ['<!-- delete -->']);
  assert.equal(await format(input, options), `${start}\n`);
});

test('sibling declarations, fields and documents outside ignore are cleaned', async () => {
  for (const parser of ['css', 'scss', 'less'])
    await checkMarked(
      parser,
      'a {\n /* prettier-ignore */\n color:/* kept */red;\n background: /* delete */blue;\n}',
    );
  await checkMarked(
    'graphql',
    'query A { a # delete\n # prettier-ignore\n b {x # kept\n y}\n c # delete\n}',
  );
  await checkMarked(
    'glimmer',
    '{{! prettier-ignore }}\n<div  id="a">{{! kept }}</div>\n<p>{{! delete }}</p>',
  );
  await checkMarked('yaml', 'a: 1\n# prettier-ignore\nb:\n  # kept\n  c: 1 # kept\n# delete\nd: 2');
  await checkMarked(
    'yaml',
    '%YAML 1.2\n# prettier-ignore\n---\nx: [1,\n # kept\n 2]\n...\n---\n# delete\na: 1\n',
  );
});

test('protects embedded languages inside an ignored HTML node and cleans them outside it', async () => {
  const input =
    '<!-- prettier-ignore -->\n<section  id="keep"><script lang="ts">const n: number=1; /*ordinary*/</script><style>.a/*ordinary*/.b{color:red}</style><textarea><!--literal--></textarea><script type="text/plain">//literal</script></section>';
  for (const parser of ['html', 'lwc', 'angular', 'mjml']) {
    assert.equal(await clean(parser, input), `${input}\n`, parser);
    const unprotected = input.slice(input.indexOf('\n') + 1);
    const output = await preprocess(parser, unprotected);
    assert.equal(output, unprotected.replaceAll('/*ordinary*/', ''), parser);
  }
});

test('Angular preserves ignored components, properties and nested nodes', async () => {
  const input = `// prettier-ignore
@Component({template: \`<!-- keep -->\`, styles: \`/* keep */\`})
class First { /* keep */ }

@Component({
  // prettier-ignore
  template: \`<!-- keep -->\`,
  styles: [
    \`/* delete */p { color: teal; }\`,
    \`/* prettier-ignore */
    p { /* keep */ color:red }
    /* delete */\`,
  ],
})
class Second {}

@Component({
  template: \`<!-- prettier-ignore --><p><!-- keep --></p><!-- delete -->\`,
})
class Third {}
`;
  for (const parser of ['typescript', 'babel-ts']) await checkMarked(parser, input);
});

test('only the unprotected occurrence of an identical comment is reported and removed', async () => {
  const prefix =
    'const text = "/* delete */";\n// prettier-ignore\nconst a = [ 1, /* delete */ 2 ];\n';
  const input = `${prefix}const b = [1, /* delete */ 2];\n`;
  const expected = `${prefix}const b = [1, 2];\n`;
  const options = { parser: 'typescript' };
  assert.deepEqual(await findComments(input, options), [
    {
      start: { offset: prefix.length + 14, line: 4, column: 15 },
      end: { offset: prefix.length + 26, line: 4, column: 27 },
    },
  ]);
  await checkResult(input, expected, options);
});
