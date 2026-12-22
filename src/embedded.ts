import { format, type Parser, type Printer } from 'prettier';

import type { Edit, Nested, Span } from './edits.ts';
import type { AnalysisOptions } from './options.ts';

import { isComponentLiteral } from './angular.ts';

export type Embedded = Span & {
  filepath: string | undefined;
  parser: string;
  text: string;
};
export type Embeds = Map<number, Embedded[]>;

type Embed = NonNullable<Printer['embed']>;

export async function embeddedBlocks(source: string, options: AnalysisOptions, parser: Parser) {
  const blocks: Embeds = new Map();
  if (options.embeddedLanguageFormatting === 'off') return blocks;
  const observer: Parser = {
    ...parser,
    parse(text, runtime) {
      const printer = runtime.printer as Printer;
      if (!runtime.parentParser && printer?.embed)
        runtime.printer = {
          ...printer,
          embed: observe(printer.embed, parser, blocks),
        };
      return parser.parse(text, runtime);
    },
  };
  const languagePlugins = (options.plugins ?? []).flatMap((plugin) =>
    typeof plugin === 'object' && 'languages' in plugin ? [{ languages: plugin.languages }] : [],
  );
  await format(source, {
    parser: options.parser,
    ...(options.filepath === undefined ? {} : { filepath: options.filepath }),
    plugins: [...languagePlugins, { parsers: { [options.parser]: observer } }],
  });
  return blocks;
}

export async function inlineEdits(source: string, blocks: Embeds, nested: Nested) {
  const edits: Edit[] = [];
  for (const group of blocks.values()) {
    for (const block of group) {
      const { end, parser, start, text } = block;
      if (!text || text.length > end - start) continue;
      const offset = source.slice(start, end).indexOf(text);
      if (offset < 0) continue;
      if (parser.startsWith('__') && /&(?:#\d+|#x[0-9a-f]+|[a-z]+);/iu.test(text)) continue;
      edits.push(...(await nested({ parser, text }, start + offset)));
    }
  }
  return edits;
}

function observe(embed: Embed, parser: Parser, blocks: Embeds): Embed {
  const capture: Embed = (path, options) => {
    const print = embed(path, options);
    if (typeof print !== 'function') return print;
    const { node } = path;
    if (node.type === 'TemplateLiteral' && !isComponentLiteral(path)) return print;
    return (textToDoc, ...args) =>
      print(
        async (text, next) => {
          const doc = await textToDoc(text, next);
          if (typeof next.parser === 'string') {
            const start = parser.locStart(node);
            const end = parser.locEnd(node);
            const group = blocks.get(start) ?? [];
            group.push({
              end,
              filepath: next.filepath,
              parser: next.parser,
              start,
              text,
            });
            blocks.set(start, group);
          }
          return doc;
        },
        ...args,
      );
  };
  return Object.assign(capture, {
    getVisitorKeys: Reflect.get(embed, 'getVisitorKeys'),
  });
}
