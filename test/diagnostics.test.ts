import assert from 'node:assert/strict';
import { test } from 'node:test';

import { checkHighlights, deletionMarkers, findComments, marks } from './utils/diagnostics.ts';
import { fixtures } from './utils/fixtures.ts';

for (const { directory, input, preserve, options } of fixtures) {
  test(`highlight ${directory}`, async () => {
    const targets = preserve ? [] : deletionMarkers(input, options);
    if (!preserve) assert.ok(targets.length, 'Missing delete marker');
    await checkHighlights(input, options, targets);
  });
}

test('CSS diagnostics count a supplementary character as two UTF-16 code units', async () => {
  const input = '.😀[href="x"]/*ordinary*/.button { color: red; }';
  assert.deepEqual(await findComments(input, { parser: 'css' }), [
    {
      start: { offset: 13, line: 1, column: 14 },
      end: { offset: 25, line: 1, column: 26 },
    },
  ]);
});

test('diagnostics point to original UTF-16 offsets across BOM, CRLF, JSX and nested quotes', async () => {
  const input = '\uFEFFconst x = "💡"; // note\r\nconst y = <p>{/* a */}</p>;\r\n';
  const ranges = await findComments(input, {
    parser: 'typescript',
    filepath: 'view.tsx',
  });
  assert.deepEqual(ranges, [
    {
      start: { offset: 17, line: 1, column: 17 },
      end: { offset: 24, line: 1, column: 24 },
    },
    {
      start: { offset: 40, line: 2, column: 15 },
      end: { offset: 47, line: 2, column: 22 },
    },
  ]);
  const md = '> ```js\r\n>   // note\r\n>   let a;\r\n> ```\r\n';
  assert.deepEqual(await marks(md, { parser: 'markdown' }), ['// note']);
  assert.deepEqual(await marks('a/* a *//* b */.x {color:red}', { parser: 'css' }), [
    '/* a */',
    '/* b */',
  ]);
});
