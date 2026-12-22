import assert from 'node:assert/strict';
import { format } from 'prettier';

import type { Config } from '../../src/index.ts';
import type { AnalysisOptions } from '../../src/options.ts';
import type { Fixture } from './fixtures.ts';

import { checkHighlights, deletionMarkers, findComments, markerPattern } from './diagnostics.ts';
import { clean } from './prettier.ts';

export async function checkFixture({ expected, input, options }: Fixture) {
  if (options.parser !== 'json-stringify')
    assert.equal(await format(input, options), input, 'Format the input with plain Prettier');
  await checkResult(input, expected, options);
}

export async function checkMarked(parser: string, input: string, overrides: Config = {}) {
  const options = { ...overrides, parser };
  const targets = deletionMarkers(input, options);
  await checkHighlights(input, options, targets);
  const removed = new Set(targets.map(([text]) => text));
  const expected = input
    .replaceAll('{/* delete */}', '/* delete */')
    .split('\n')
    .filter((line) => !removed.has(line.replace(/^> /u, '').trim()))
    .join('\n')
    .replace(markerPattern, (text) => (removed.has(text) ? '' : text));
  return checkResult(input, await format(expected, options), options);
}

export async function checkResult(input: string, expected: string, options: AnalysisOptions) {
  const { parser } = options;
  const output = await clean(parser, input, options);
  assert.equal(output, expected, parser);
  assert.deepEqual(await findComments(output, options), [], parser);
  assert.equal(await clean(parser, output, options), output, parser);
  return output;
}
