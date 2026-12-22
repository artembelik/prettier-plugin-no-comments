import type { CommentContext } from './analyze.ts';
import type { Edit } from './edits.ts';

type Node = {
  nodes?: Node[];
  source: { endOffset: number; startOffset: number };
  text?: string;
  type: string;
};

const hexRadix = 16;
const maxCodePoint = 0x10ffff;
const htmlCommentLookaround = '<!--'.length - 1;
const nameCharacter = /[\w\-\\\u0080-\uFFFF]/u;

export function styleEdits(ast: Node, { keep, language, source }: CommentContext) {
  const edits: Edit[] = [];
  function add(start: number, end: number) {
    const raw = source.slice(start, end);
    const block = raw.startsWith('/*');
    if ((!block && !raw.startsWith('//')) || keep(raw.slice(2, block ? -2 : undefined))) return;
    const previous = edits.at(-1);
    if (previous?.end === start) {
      previous.highlights ??= [{ end: previous.end, start: previous.start }];
      previous.highlights.push({ end, start });
      previous.end = end;
    } else edits.push({ end, start });
  }

  function visit(node: Node) {
    const { endOffset: end, startOffset: start } = node.source;
    if (node.type === 'css-comment') add(start, end);
    else if (['css-atrule', 'css-decl', 'css-rule'].includes(node.type)) {
      const headerEnd = node.nodes?.[0]?.source.startOffset ?? end;
      rawComments(source.slice(start, headerEnd), language, (from, to) =>
        add(start + from, start + to),
      );
    }
    const children = node.nodes ?? [];
    for (const [index, child] of children.entries()) {
      const previous = children[index - 1];
      if (previous?.type === 'css-comment' && previous.text?.trim() === 'prettier-ignore') continue;
      visit(child);
    }
  }
  visit(ast);
  for (const edit of edits) edit.replacement = separator(source, edit.start, edit.end);
  return edits;
}

function cssName(value: string) {
  return value
    .replace(/\\(?:(?<hex>[\da-f]{1,6})[ \t\r\n\f]?|(?<char>.))/giu, (_match, hex, char) =>
      hex ? String.fromCodePoint(Math.min(parseInt(hex, hexRadix), maxCodePoint)) : char,
    )
    .toLowerCase();
}

function lineCommentEnd(raw: string, start: number) {
  const end = raw.slice(start).search(/[\r\n]/u);
  return end < 0 ? raw.length : start + end;
}

function rawComments(raw: string, language: string, add: (start: number, end: number) => void) {
  function quoted(start: number, quote: string): number {
    const boundaries = /\\[\s\S]|#\{|["']/gu;
    boundaries.lastIndex = start;
    for (let match; (match = boundaries.exec(raw));) {
      if (match[0] === quote) return boundaries.lastIndex;
      if (language === 'scss' && match[0] === '#{')
        boundaries.lastIndex = scan(boundaries.lastIndex, true);
    }
    return raw.length;
  }

  function scan(from: number, interpolation: boolean): number {
    const tokens =
      /(?:[\w\u0080-\uFFFF-]|\\(?:[\da-f]{1,6}[ \t\r\n\f]?|[\s\S]))+|\/\*|\/\/|["'`{}]/giu;
    tokens.lastIndex = from;
    let depth = 1;
    for (let match; (match = tokens.exec(raw));) {
      const [token] = match;
      const start = match.index;
      if (token === '"' || token === "'") {
        tokens.lastIndex = quoted(tokens.lastIndex, token);
      } else if (interpolation && token === '{') {
        depth += 1;
      } else if (interpolation && token === '}') {
        depth -= 1;
        if (depth === 0) return tokens.lastIndex;
      } else if (token === '/*') {
        const close = raw.indexOf('*/', tokens.lastIndex);
        if (close < 0) break;
        tokens.lastIndex = close + 2;
        add(start, tokens.lastIndex);
      } else if (token === '//' && language !== 'css' && raw[start - 1] !== ':') {
        tokens.lastIndex = lineCommentEnd(raw, tokens.lastIndex);
        add(start, tokens.lastIndex);
      } else if (token === '`' && language === 'less') {
        tokens.lastIndex = skipLessExpression(raw, tokens.lastIndex);
      } else if (raw[tokens.lastIndex] === '(' && cssName(token) === 'url') {
        tokens.lastIndex = skipUrl(raw, tokens.lastIndex);
      }
    }
    return raw.length;
  }
  scan(0, false);
}

function separator(source: string, start: number, end: number) {
  const left = source[start - 1];
  const right = source[end];
  if (!left || !right) return '';
  if (nameCharacter.test(right) && (nameCharacter.test(left) || left === '#' || left === '@'))
    return ' ';
  if (nameCharacter.test(left) && right === '(') return ' ';
  if (/[\d+.-]/u.test(left) && /^(?:\d|\.\d)/u.test(source.slice(end, end + 2))) return ' ';
  if (/\d/u.test(left) && right === '%') return ' ';
  if (left === '/' && (right === '*' || right === '/')) return ' ';
  if (
    (
      source.slice(Math.max(0, start - htmlCommentLookaround), start) +
      source.slice(end, end + htmlCommentLookaround)
    ).includes('<!--') ||
    (left === '-' && right === '>')
  )
    return ' ';
  return '';
}

function skipLessExpression(raw: string, start: number) {
  const body = /(?:\\[\s\S]|[^`\\])*`/uy;
  body.lastIndex = start;
  return body.exec(raw) ? body.lastIndex : raw.length;
}

function skipUrl(raw: string, start: number) {
  const url = /\([ \t\r\n\f]*(?![ \t\r\n\f"'])(?:\\[\s\S]|[^)\\])*\)/uy;
  url.lastIndex = start;
  return url.exec(raw) ? url.lastIndex : start;
}
