import assert from 'node:assert/strict';

import type { AnalysisOptions } from '../../src/options.ts';

import { collectEdits } from '../../src/analyze.ts';

export async function findComments(input: string, options: AnalysisOptions) {
  const bom = Number(input.startsWith('\uFEFF'));
  const source = input.slice(bom).replace(/\r\n?/gu, '\n');
  const original = [bom];
  for (const match of input.matchAll(/\r\n?|\n/gu)) original.push(match.index + match[0].length);
  const lines = [0];
  for (const match of source.matchAll(/\n/gu)) lines.push(match.index + 1);
  function point(index: number) {
    const line = lines.findLastIndex((start) => start <= index);
    const start = lines[line];
    const raw = original[line];
    assert.ok(start !== undefined && raw !== undefined);
    const offset = raw + index - start;
    return { column: index - start + 1, line: line + 1, offset };
  }
  const edits = await collectEdits(source, options);
  return edits
    .flatMap((edit) => edit.highlights ?? [edit])
    .sort((left, right) => left.start - right.start)
    .map(({ end, start }) => ({ end: point(end), start: point(start) }));
}

export async function marks(source: string, options: AnalysisOptions) {
  return (await findComments(source, options)).map(({ end, start }) =>
    source.slice(start.offset, end.offset),
  );
}

export const markerPattern =
  /<!-- delete(?: embedded)? -->|\{\{! delete \}\}|\/\*\*? delete(?: embedded)? \*\/|\/\/ delete(?: embedded)?|# delete(?: embedded)?/gu;

export async function checkHighlights(
  input: string,
  options: AnalysisOptions,
  targets: RegExpExecArray[],
) {
  function point(offset: number) {
    const before = input.slice(0, offset);
    return {
      column: offset - before.lastIndexOf('\n'),
      line: before.split('\n').length,
      offset,
    };
  }
  assert.deepEqual(
    await findComments(input, options),
    targets.map((match) => ({
      end: point(match.index + match[0].length),
      start: point(match.index),
    })),
  );
}

export function deletionMarkers(input: string, options: AnalysisOptions) {
  return [...input.matchAll(markerPattern)].filter(
    ([text]) => options.embeddedLanguageFormatting !== 'off' || !text.includes('embedded'),
  );
}
