import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { format } from 'prettier';
import ts from 'typescript';

import { fixtures } from './utils/fixtures.ts';
import { clean, javascriptParsers } from './utils/prettier.ts';

test('preserves the meaning of JS across all JS parsers', async () => {
  const input =
    '(() => { function get() { return /* ordinary\n end */ 9; } return [String(get()), typeof/*ordinary*/123, 1+/*ordinary*/+2, /\\/\\//.test("//"), `/*literal*/`].join(","); })()';
  for (const parser of javascriptParsers) {
    const output = await clean(parser, input);
    assert.ok(!output.includes('ordinary'), parser);
    assert.equal(vm.runInNewContext(output), vm.runInNewContext(input), parser);
  }
});

test('YAML keeps both block and quoted scalar values', async () => {
  const input = 'text: |\n  # literal\nquoted: "#literal" # ordinary\n';
  assert.equal(await clean('yaml', input), 'text: |\n  # literal\nquoted: "#literal"\n');
});

test('strict JSON preserves data and rejects protected comments', async () => {
  assert.deepEqual(JSON.parse(await clean('json-stringify', '{/*ordinary*/"text":"//literal"}')), {
    text: '//literal',
  });
  await assert.rejects(
    () => clean('json-stringify', '{/* prettier-ignore */"s":1}'),
    /Comment is not allowed/u,
  );
});

test('Glimmer whitespace control applies before removing comments', async () => {
  assert.equal((await clean('glimmer', 'A {{~!ordinary~}} B')).trim(), 'AB');
  assert.equal(
    await clean('glimmer', 'A {{!a~}} {{~!b}} B <X {{! ordinary }} @a={{1}}/>'),
    'A B <X @a={{1}} />',
  );
});

function emit(source: string, fileName: string) {
  const { outputText, diagnostics } = ts.transpileModule(source, {
    fileName,
    reportDiagnostics: true,
    compilerOptions: {
      allowJs: true,
      jsx: ts.JsxEmit.React,
      target: ts.ScriptTarget.ESNext,
      removeComments: true,
    },
  });
  assert.deepEqual(
    diagnostics?.map((item) => item.messageText),
    [],
  );
  return format(outputText, { parser: 'babel' });
}

for (const name of ['javascript', 'typescript', 'jsx', 'tsx']) {
  test(`preserves emitted JavaScript for ${name}`, async () => {
    const fixture = fixtures.find((item) => item.directory === `autofix-${name}`);
    assert.ok(fixture);
    const { input, options } = fixture;
    const output = await clean(options.parser, input, options);
    assert.equal(await emit(output, options.filepath), await emit(input, options.filepath));
  });
}
