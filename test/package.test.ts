import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createProject, runPrettier } from './utils/prettier.ts';

test('the packed plugin works with only Prettier installed', async (context) => {
  const cwd = await createProject(context);
  const [pkg]: [{ filename: string; files: { path: string }[]; name: string }] = JSON.parse(
    execFileSync(
      'npm',
      ['pack', './dist', '--ignore-scripts', '--json', '--pack-destination', cwd],
      { encoding: 'utf8' },
    ),
  );
  const files = pkg.files.map((file) => file.path);
  for (const file of ['src/index.js', 'src/index.d.ts', 'schema.json', 'LICENSE', 'README.md'])
    assert.ok(files.includes(file), file);
  assert.ok(!files.some((file) => /^(?:scripts|test)\//u.test(file)));

  const prettier = path.dirname(fileURLToPath(import.meta.resolve('prettier/package.json')));
  execFileSync(
    'npm',
    [
      'install',
      '--no-save',
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      prettier,
      path.join(cwd, pkg.filename),
    ],
    { cwd },
  );
  const manifest = JSON.parse(
    await readFile(path.join(cwd, 'node_modules', pkg.name, 'package.json'), 'utf8'),
  );
  assert.deepEqual(Object.keys(manifest.exports).sort(), ['.', './schema.json']);
  assert.deepEqual(Object.keys(manifest.peerDependencies), ['prettier']);
  assert.deepEqual(manifest.dependencies ?? {}, {});
  assert.equal(manifest.bin, undefined);
  assert.equal(manifest.private, undefined);
  await writeFile(path.join(cwd, '.prettierrc.json'), JSON.stringify({ plugins: [pkg.name] }));
  const file = path.join(cwd, 'index.ts');
  await writeFile(file, '// delete\nexport const id:number=42;');
  runPrettier(cwd, ['--write', 'index.ts']);
  assert.equal(await readFile(file, 'utf8'), 'export const id: number = 42;\n');
});
