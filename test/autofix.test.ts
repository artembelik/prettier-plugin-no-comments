import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkFixture } from './utils/assertions.ts';
import { fixtures } from './utils/fixtures.ts';
import { clean } from './utils/prettier.ts';

for (const fixture of fixtures.filter((item) => !item.preserve))
  test(fixture.directory, () => checkFixture(fixture));

test('comment-only files reach the empty output on the first write', async () => {
  const inputs = {
    babel: '// ordinary',
    typescript: '/* ordinary */',
    css: '/* ordinary */',
    html: '<!-- ordinary -->',
    markdown: '<!-- ordinary -->',
    mdx: '{/* ordinary */}',
    graphql: '# ordinary',
    yaml: '# ordinary',
    glimmer: '{{! ordinary }}',
    json: '// ordinary',
    json5: '/* ordinary */',
    jsonc: '// ordinary',
    'json-stringify': '/* ordinary */',
  };
  for (const [parser, source] of Object.entries(inputs)) {
    assert.equal(await clean(parser, `${source}\n`), '', parser);
  }
});

test('large files keep every declaration in order after removing adjacent comments', async (context) => {
  const lines = Array.from(
    { length: 1000 },
    (_value, index) => `const value${index} = ${index};\n`,
  );
  const input = lines.map((line) => `// delete\n/* delete */\n${line}`).join('');
  const start = performance.now();
  const output = await clean('typescript', input);
  context.diagnostic(`Removed 2000 comments in ${Math.round(performance.now() - start)} ms`);
  assert.equal(output, lines.join(''));
});
