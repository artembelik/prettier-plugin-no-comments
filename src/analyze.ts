import type { Parser, ParserOptions } from 'prettier';

import { parsers as acorn } from 'prettier/plugins/acorn';
import { parsers as angular } from 'prettier/plugins/angular';
import { parsers as babel } from 'prettier/plugins/babel';
import { parsers as flow } from 'prettier/plugins/flow';
import { parsers as glimmer } from 'prettier/plugins/glimmer';
import { parsers as graphql } from 'prettier/plugins/graphql';
import { parsers as html } from 'prettier/plugins/html';
import { parsers as markdown } from 'prettier/plugins/markdown';
import { parsers as meriyah } from 'prettier/plugins/meriyah';
import { parsers as styles } from 'prettier/plugins/postcss';
import { parsers as typescript } from 'prettier/plugins/typescript';
import { parsers as yaml } from 'prettier/plugins/yaml';

import { angularComponentEdits } from './angular.ts';
import { createKeep, type Keep } from './directives.ts';
import { type Edit, mapOffsets, type Nested, replaceRanges, wholeCommentLines } from './edits.ts';
import { embeddedBlocks, inlineEdits } from './embedded.ts';
import { glimmerEdits } from './glimmer.ts';
import { graphqlEdits } from './graphql.ts';
import { htmlEdits } from './html.ts';
import { respectPrettierIgnore } from './ignore.ts';
import { expressionEdits, javascriptEdits } from './javascript.ts';
import { markdownEdits } from './markdown.ts';
import { type AnalysisOptions, isSyntaxError } from './options.ts';
import { styleEdits } from './styles.ts';
import { yamlEdits } from './yaml.ts';

export const builtin: Record<string, Parser> = {
  ...babel,
  ...acorn,
  ...flow,
  ...meriyah,
  ...typescript,
  ...html,
  ...angular,
  ...markdown,
  ...styles,
  ...yaml,
  ...graphql,
  ...glimmer,
};

export const jsonParsers = new Set(['json', 'json5', 'json-stringify', 'jsonc']);

export type CommentContext = {
  keep: Keep;
  language: string;
  nested: Nested;
  source: string;
};

export async function clean(source: string, options: AnalysisOptions) {
  if (options.parentParser) return source;
  const edits = await collectEdits(source, options);
  if (!edits.length) return source;
  const cleaned = replaceRanges(source, wholeCommentLines(source, edits));
  return cleaned.trim() ? cleaned : '';
}

export async function collectEdits(
  source: string,
  options: AnalysisOptions,
  keep = createKeep(options),
): Promise<Edit[]> {
  const language = options.parser;
  if (!/(?:\/\/|\/\*|<!--|#|\{\{~?!)/u.test(source)) return [];
  const trivia = triviaOnlyEdits(source, language, keep);
  if (trivia) return trivia;
  const { ast, parser } = await parse(source, options);
  const nested = nestedCollector(options, keep);
  const context = { keep, language, nested, source };
  const embeds = () => embeddedBlocks(source, options, parser);
  const inline = async () => inlineEdits(source, await embeds(), nested);

  if (Object.hasOwn(styles, language)) {
    const edits = styleEdits(ast, context);
    return ast.frontMatter ? edits.concat(await inline()) : edits;
  }
  if (Object.hasOwn(html, language)) return htmlEdits(ast, context, await inline());
  if (language === 'yaml') {
    if (options.filepath) {
      const blocks = await embeds();
      if (blocks.size) return inlineEdits(source, blocks, nested);
    }
    return yamlEdits(ast, keep);
  }

  async function printerEdits() {
    if (Object.hasOwn(markdown, language)) return markdownEdits(ast, context, await embeds());
    if (language === 'glimmer') return glimmerEdits(ast, source, keep).concat(await inline());
    if (language === 'graphql') return graphqlEdits(ast, keep);
    if (
      jsonParsers.has(language) ||
      (language.startsWith('__') && !['__js_expression', '__ts_expression'].includes(language))
    )
      return expressionEdits(ast, context);

    const edits = javascriptEdits(ast, context);
    if (source.includes('@') && source.includes('Component'))
      edits.push(...(await angularComponentEdits(source, await embeds(), nested)));
    return edits;
  }
  return respectPrettierIgnore(await printerEdits(), { ast, language, parser, source });
}

function nestedCollector(options: AnalysisOptions, keep: Keep): Nested {
  return async ({ filepath, parser, text }, offset = 0) => {
    if (!Object.hasOwn(builtin, parser)) return [];
    try {
      const edits = await collectEdits(
        text,
        { ...options, parser, ...(filepath === undefined ? {} : { filepath }) },
        keep,
      );
      if (!offset) return edits;
      return edits.map((edit) => mapOffsets(edit, (index) => index + offset));
    } catch (error) {
      if (!isSyntaxError(error)) throw error;
      return [];
    }
  };
}

async function parse(source: string, options: AnalysisOptions) {
  const language = options.parser;
  const parser = language === 'json-stringify' ? babel.json : builtin[language];
  if (!parser || !Object.hasOwn(builtin, language))
    throw new Error(`Unsupported parser: ${language}`);
  const ast = await parser.parse(source, { ...options } as ParserOptions);
  return { ast, parser };
}

function triviaOnlyEdits(source: string, language: string, keep: Keep) {
  const trivia = triviaPattern(language);
  if (!trivia) return undefined;
  const edits = [];
  while (trivia.lastIndex < source.length) {
    const token = trivia.exec(source);
    if (!token) return undefined;
    const comment = token.groups?.line ?? token.groups?.block;
    if (comment === undefined) continue;
    if (keep(comment)) return undefined;
    edits.push({ end: trivia.lastIndex, start: token.index });
  }
  return edits;
}

function triviaPattern(language: string) {
  if (language === 'graphql') return /\s+|#(?<line>[^\r\n]*)/guy;
  if (jsonParsers.has(language))
    return /\s+|\/\/(?<line>[^\r\n\u2028\u2029]*)|\/\*(?<block>[\s\S]*?)\*\//guy;
  return undefined;
}
