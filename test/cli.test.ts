import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { getFileInfo } from 'prettier';

import { marks } from './utils/diagnostics.ts';
import { fixtures, languageFixtures } from './utils/fixtures.ts';
import { createProject, runPrettier } from './utils/prettier.ts';

test('Prettier checks and writes every supported file type', async (context) => {
  const overrides = fixtures
    .filter((item) => item.override)
    .map(({ directory, options }) => ({
      files: `${directory}/*.html`,
      options: { parser: options.parser },
    }));
  const cwd = await createProject(context, overrides);
  const skipped = [
    ['ignored.js', '// ordinary'],
    ['unknown.unknown', '// ordinary'],
    ['data.xml', '<root><!-- ordinary --></root>'],
    ['icon.svg', '<svg><!-- ordinary --></svg>'],
    ['view.svelte', '<!-- ordinary --><p>Text</p>'],
    ['style.sass', '// ordinary\na\n  color: red'],
  ] as const;
  const files = new Map<string, { expected: string; input: string }>();
  await writeFile(path.join(cwd, '.prettierignore'), 'ignored.js\n');
  for (const [name, input] of skipped) {
    await writeFile(path.join(cwd, name), input);
    files.set(name, { input, expected: input });
  }

  for (const { directory, name, input, expected, options } of fixtures) {
    await mkdir(path.join(cwd, directory));
    const language = languageFixtures.get(directory);
    const names = new Set([name, ...(language?.extensions ?? []).map((ext) => `sample${ext}`)]);
    if (language?.name === 'JSON.stringify') names.add('package.json');
    if (input.startsWith('#!/usr/bin/env node')) names.add('start');
    for (const filename of names) {
      const target = `${directory}/${filename}`;
      await writeFile(path.join(cwd, target), input);
      const { inferredParser } = await getFileInfo(path.join(cwd, target), {
        resolveConfig: true,
      });
      if (filename === name || filename === 'start')
        assert.equal(inferredParser, options.parser, target);
      files.set(target, { input, expected: inferredParser ? expected : input });
    }
  }

  const targets = [...files.keys()];
  const diagnostics = runPrettier(cwd, ['--check', ...targets], 1).split(/\r?\n/u);
  for (const [name, { input, expected }] of files) {
    assert.equal(diagnostics.includes(`[warn] ${name}`), input !== expected, name);
    assert.equal(await readFile(path.join(cwd, name), 'utf8'), input, name);
  }
  runPrettier(cwd, ['--write', ...targets]);
  for (const [name, { expected }] of files)
    await context.test(name, async () => {
      assert.equal(await readFile(path.join(cwd, name), 'utf8'), expected);
    });
  runPrettier(cwd, ['--check', ...targets]);
  runPrettier(cwd, ['--write', ...targets]);
  for (const [name, { expected }] of files)
    assert.equal(await readFile(path.join(cwd, name), 'utf8'), expected, name);
});

test('strict import maps reject prettier-ignore without a partial write', async (context) => {
  const cwd = await createProject(context);
  const name = 'input.importmap';
  const file = path.join(cwd, name);
  const input = `{
  // prettier-ignore
  "imports": { /* kept */ "app": "./app.js" },
  /* delete */
  "scopes": {}
}
`;
  await writeFile(file, input);
  assert.deepEqual(await marks(input, { parser: 'json-stringify' }), ['/* delete */']);
  assert.match(runPrettier(cwd, ['--write', name], 2), /Comment is not allowed in JSON/u);
  assert.equal(await readFile(file, 'utf8'), input);
});

test('Prettier checks without writing, applies YAML overrides and reports invalid syntax', async (context) => {
  const cwd = await createProject(context, [
    {
      files: '*.yml',
      options: {
        noCommentsKeepPrefixes: ['release'],
        noCommentsKeepPatterns: ['^todo .*#\\d+$'],
      },
    },
  ]);
  const file = path.join(cwd, 'sample.yml');
  const source = '# release: v1\n# todo should be resolved in #123\nkey: 1 # note\n';
  await writeFile(file, source);
  assert.match(runPrettier(cwd, ['--check', 'sample.yml'], 1), /\[warn\] sample\.yml/u);
  assert.equal(await readFile(file, 'utf8'), source);
  runPrettier(cwd, ['--write', '.']);
  assert.equal(await readFile(file, 'utf8'), source.replace(' # note', ''));
  await writeFile(path.join(cwd, 'bad.js'), 'const = ; // hi');
  assert.match(runPrettier(cwd, ['--check', 'bad.js'], 2), /bad\.js/u);
});

test('invalid keep expressions identify the option and leave the file untouched', async (context) => {
  const cwd = await createProject(context, [
    { files: '*.js', options: { noCommentsKeepPatterns: ['^todo', '['] } },
  ]);
  const file = path.join(cwd, 'main.js');
  const source = 'let a=1';
  await writeFile(file, source);
  assert.match(runPrettier(cwd, ['--write', 'main.js'], 2), /noCommentsKeepPatterns\[1\]/u);
  assert.equal(await readFile(file, 'utf8'), source);
});
