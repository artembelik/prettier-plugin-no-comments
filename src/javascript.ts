import type { CommentContext } from './analyze.ts';

import { directives } from './directives.ts';
import { type Edit, jsSeparator, type Span, walk } from './edits.ts';

type Comment = Located & { value: string };
type JsxNode = Located & { expression?: { type: string }; type: string };
type Located = Span | { range: [number, number] };
type Program = { body?: Located[] };
type Root = Program & {
  comments?: Comment[];
  program?: Program;
};

const startOf = (node: Located) => ('range' in node ? node.range[0] : node.start);
const endOf = (node: Located) => ('range' in node ? node.range[1] : node.end);

const controlFlow = new Set([
  'BreakStatement',
  'ContinueStatement',
  'DoWhileStatement',
  'ForInStatement',
  'ForOfStatement',
  'ForStatement',
  'IfStatement',
  'ReturnStatement',
  'SwitchStatement',
  'ThrowStatement',
  'TryStatement',
  'WhileStatement',
]);

export function expressionEdits(ast: Root, { keep, language, source }: CommentContext) {
  const edits: Edit[] = [];
  const isJsdoc = createJsdocCheck(ast, source);
  for (const comment of ast.comments ?? []) {
    const start = startOf(comment);
    const end = endOf(comment);
    if (keep(comment.value) || (language.startsWith('__vue_') && isJsdoc(start, end))) continue;
    edits.push({ end, replacement: jsSeparator(source, start, end), start });
  }
  return edits;
}

export function javascriptEdits(ast: Root, { keep, language, source }: CommentContext) {
  const comments = ast.comments ?? [];
  const isJsdoc = createJsdocCheck(ast, source);
  const edits: Edit[] = [];
  const kept = new Set<number>();
  const typescript = language === 'typescript' || language === 'babel-ts';
  const firstStatement = (ast.program ?? ast).body?.[0];
  const headerEnd = firstStatement ? startOf(firstStatement) : source.length;
  const localDirectives = [directives.TYPESCRIPT, directives.JSX];
  for (const [index, comment] of comments.entries()) {
    const start = startOf(comment);
    const end = endOf(comment);
    if (
      isJsdoc(start, end) ||
      keep(comment.value, localDirectives) ||
      (!typescript && start < headerEnd && directives.FLOW.test(comment.value)) ||
      isSyntaxComment(comment, source, typescript) ||
      (directives.PRETTIER_TEMPLATE.test(comment.value) &&
        source.startsWith('/*', start) &&
        precedesTemplate(index + 1, end))
    )
      kept.add(start);
    else edits.push({ end, replacement: jsSeparator(source, start, end), start });
  }
  if (edits.length && source.includes('{') && source.includes('<')) walk<JsxNode>(ast, addJsxEdit);
  return edits;

  function addJsxEdit(node: JsxNode) {
    if (node.type !== 'JSXExpressionContainer' || node.expression?.type !== 'JSXEmptyExpression')
      return;
    const start = startOf(node);
    const end = endOf(node);
    if (hasOnlyRemovableComments({ end, start }, comments, kept))
      edits.push(jsxCommentEdit(source, start, end));
  }

  function precedesTemplate(index: number, end: number) {
    let next = end;
    for (let cursor = index; ; cursor += 1) {
      while (/[\s(]/u.test(source.charAt(next))) next += 1;
      const following = comments[cursor];
      if (!following || startOf(following) !== next) return source[next] === '`';
      next = endOf(following);
    }
  }
}

function controlFlowOffsets(ast: Root, source: string) {
  const offsets = new Set<number>();
  walk<Located & { type: string }>(ast, (node) => {
    if (controlFlow.has(node.type)) offsets.add(startOf(node));
  });
  for (const comment of ast.comments?.toReversed() ?? []) {
    let next = endOf(comment);
    while (/\s/u.test(source.charAt(next))) next += 1;
    if (offsets.has(next)) offsets.add(startOf(comment));
  }
  return offsets;
}

function createJsdocCheck(ast: Root, source: string) {
  let beforeControlFlow: null | Set<number> = null;
  return (start: number, end: number) => {
    if (!source.startsWith('/**', start) || end - start <= '/**/'.length) return false;
    if (/[\s*{]@[\p{L}_]/u.test(source.slice(start, end))) return true;
    if (source.startsWith('/***', start)) return false;
    beforeControlFlow ??= controlFlowOffsets(ast, source);
    return !beforeControlFlow.has(start);
  };
}

function hasOnlyRemovableComments({ end, start }: Span, comments: Comment[], kept: Set<number>) {
  let lo = 0;
  let hi = comments.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const comment = comments[mid];
    if (comment && startOf(comment) <= start) lo = mid + 1;
    else hi = mid;
  }
  for (let index = lo; ; index += 1) {
    const comment = comments[index];
    if (!comment || endOf(comment) >= end) return index > lo;
    if (kept.has(startOf(comment))) return false;
  }
}

function isSyntaxComment(comment: Comment, source: string, typescript: boolean) {
  const start = startOf(comment);
  const { value } = comment;
  if (source.startsWith('#!', start)) return true;
  if (source.startsWith('///', start))
    return typescript && directives.TYPESCRIPT_TRIPLE_SLASH.test(value.trimEnd());
  return source.startsWith('/*', start) && !typescript && directives.FLOW_TYPES.test(value.trim());
}

function jsxCommentEdit(source: string, start: number, end: number): Edit {
  let left = start;
  let right = end;
  while (source[left - 1] === ' ' || source[left - 1] === '\t') left -= 1;
  while (source[right] === ' ' || source[right] === '\t') right += 1;

  const startsLine = /[\r\n]/u.test(source.charAt(left - 1));
  const endsLine = /[\r\n]/u.test(source.charAt(right));
  if (startsLine === endsLine) return { end, highlights: [], start };

  const spaces = startsLine ? right - end : start - left;
  return {
    end: endsLine ? end : right,
    highlights: [],
    replacement: spaces ? `{"${' '.repeat(spaces)}"}` : '',
    start: startsLine ? start : left,
  };
}
