import type { Parser, Printer } from 'prettier';

import { printers as estreePrinters } from 'prettier/plugins/estree';
import { printers as graphqlPrinters } from 'prettier/plugins/graphql';
import { printers as htmlPrinters } from 'prettier/plugins/html';
import { printers as markdownPrinters } from 'prettier/plugins/markdown';
import { printers as yamlPrinters } from 'prettier/plugins/yaml';

import { builtin, clean, jsonParsers } from './analyze.ts';

export { type Config, type Options, options } from './options.ts';

type PluginParser = (() => Parser | Promise<Parser>) | Parser;

export const parsers: Record<string, Parser> = Object.fromEntries(
  Object.entries(builtin)
    .filter(([name]) => !name.startsWith('__'))
    .map(([name, parser]): [string, Parser] => [
      name,
      {
        ...parser,
        parse(text, options) {
          if (!text && jsonParsers.has(name))
            return {
              comments: [],
              node: null,
              range: [0, 0],
              type: 'JsonRoot',
            };
          if (!text && name === 'graphql')
            return {
              definitions: [],
              kind: 'Document',
              loc: { end: 0, start: 0 },
            };
          return parser.parse(text, options);
        },
        async preprocess(input, options) {
          const previous: PluginParser | undefined = (
            options.plugins as undefined | { parsers?: Record<string, PluginParser> }[]
          )?.findLast((plugin) => plugin.parsers?.[name] && plugin.parsers[name] !== parsers[name])
            ?.parsers?.[name];
          const inputParser =
            typeof previous === 'function' ? await previous() : (previous ?? parser);
          const source = inputParser.preprocess
            ? await inputParser.preprocess(input, options)
            : input;
          return clean(source, { ...options, parser: name });
        },
      },
    ]),
);

export const printers: Record<string, Printer> = Object.fromEntries(
  Object.entries({
    ...htmlPrinters,
    ...yamlPrinters,
    ...graphqlPrinters,
    ...estreePrinters,
    ...markdownPrinters,
  }).map(([name, printer]): [string, Printer] => [
    name,
    {
      ...printer,
      print(path, options, ...args) {
        if (path.isRoot && options.originalText === '') return '';
        if (name === 'mdast' && path.node.type === 'esComment') {
          const { end, start } = path.node.position;
          const original = options.originalText.slice(start.offset, end.offset);
          if (/^\{\s*\/\*\*/u.test(original)) return original;
        }
        return printer.print(path, options, ...args);
      },
    },
  ]),
);
