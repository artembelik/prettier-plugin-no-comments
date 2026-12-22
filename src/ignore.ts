import type { Parser, Printer } from 'prettier';

import { printers as estree } from 'prettier/plugins/estree';
import { printers as glimmer } from 'prettier/plugins/glimmer';
import { printers as graphql } from 'prettier/plugins/graphql';
import { printers as markdown } from 'prettier/plugins/markdown';
import { format } from 'prettier/standalone';

import type { Edit, Span } from './edits.ts';

type ParsedSource = { ast: unknown; language: string; parser: Parser; source: string };

const printers: Record<string, Printer> = {
  ...estree,
  ...glimmer,
  ...graphql,
  ...markdown,
};

export function outsideIgnored(edits: Edit[], ranges: Span[]) {
  if (!ranges.length) return edits;
  ranges.sort((left, right) => left.start - right.start);
  edits.sort((left, right) => left.start - right.start);
  let index = 0;
  return edits.filter(({ end, start }) => {
    let range = ranges[index];
    while (range && range.end <= start) {
      index += 1;
      range = ranges[index];
    }
    return !range || end <= range.start;
  });
}

export async function respectPrettierIgnore(
  edits: Edit[],
  { ast, language, parser, source }: ParsedSource,
) {
  const printer = printers[parser.astFormat];
  if (!edits.length || !source.includes('prettier-ignore') || !printer?.hasPrettierIgnore)
    return edits;

  const ranges: Span[] = [];
  const capture: Printer = {
    ...printer,
    printPrettierIgnored({ node }) {
      const start = parser.locStart(node);
      const end = parser.locEnd(node);
      ranges.push({ end, start });
      return source.slice(start, end);
    },
  };
  await format(source, {
    embeddedLanguageFormatting: 'off',
    parser: language,
    plugins: [
      {
        parsers: { [language]: { ...parser, parse: () => ast } },
        printers: { [parser.astFormat]: capture },
      },
    ],
  });
  return outsideIgnored(edits, ranges);
}
