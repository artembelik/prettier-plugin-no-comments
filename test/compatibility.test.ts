import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getFileInfo, getSupportInfo } from 'prettier';

import * as plugin from '../src/index.ts';
import { fixtures, languageFixtures } from './utils/fixtures.ts';
import { plugins } from './utils/prettier.ts';

test('wraps each parser advertised by the installed Prettier', async () => {
  for (const language of (await getSupportInfo()).languages) {
    for (const parser of language.parsers) assert.ok(plugin.parsers[parser], parser);
  }
});

test("the plugin leaves Prettier's language registry and parser inference unchanged", async () => {
  const { languages } = await getSupportInfo();
  assert.deepEqual((await getSupportInfo({ plugins })).languages, languages);
  const names = new Set(['sample.lwc.html', 'sample.unknown']);
  for (const language of languages) {
    for (const ext of language.extensions ?? []) names.add(`sample${ext}`);
    for (const filename of language.filenames ?? []) names.add(filename);
  }
  for (const name of names) {
    const options = { resolveConfig: false };
    assert.deepEqual(
      await getFileInfo(name, { ...options, plugins }),
      await getFileInfo(name, options),
      name,
    );
  }
});

test('every built-in language has an autofix example using its default parser', () => {
  for (const [directory, language] of languageFixtures) {
    const fixture = fixtures.find((item) => item.directory === directory);
    assert.ok(fixture, directory);
    assert.equal(fixture.options.parser, language.parsers[0], directory);
  }
});
