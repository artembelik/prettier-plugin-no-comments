import type { TestContext } from 'node:test';

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripVTControlCharacters } from 'node:util';
import { format, getSupportInfo, type ParserOptions } from 'prettier';

import * as plugin from '../../src/index.ts';

const prettier = fileURLToPath(import.meta.resolve('prettier/bin/prettier.cjs'));
export const plugins = [fileURLToPath(new URL('../../dist/src/index.js', import.meta.url))];

const javascript = (await getSupportInfo()).languages.find(({ name }) => name === 'JavaScript');
assert.ok(javascript);
export const javascriptParsers = javascript.parsers;

export const clean = (parser: string, text: string, options: plugin.Config = {}) =>
  format(text, { parser, plugins: [plugin], ...options });

export async function createProject(
  context: TestContext,
  overrides: plugin.Config['overrides'] = [],
) {
  const cwd = await mkdtemp(path.join(tmpdir(), 'no-comments-prettier-'));
  context.after(() => rm(cwd, { force: true, recursive: true }));
  await writeFile(path.join(cwd, '.prettierrc.json'), JSON.stringify({ overrides, plugins }));
  return cwd;
}

export function preprocess(parser: string, input: string) {
  const handler = plugin.parsers[parser]?.preprocess;
  assert.ok(handler, parser);
  return handler(input, { parser } as ParserOptions);
}

export function runPrettier(
  cwd: string,
  [flag, ...files]: ['--check' | '--write', ...string[]],
  expected = 0,
) {
  const result = spawnSync(process.execPath, [prettier, flag, '--ignore-unknown', ...files], {
    cwd,
    encoding: 'utf8',
  });
  const output = stripVTControlCharacters(result.stderr + result.stdout);
  assert.equal(result.status, expected, output);
  return output;
}
