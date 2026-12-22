export type Edit = Span & {
  highlights?: Span[] | undefined;
  quoteDepth?: number;
  replacement?: string;
  wholeLine?: boolean;
};
export type Nested = (
  block: { filepath?: string | undefined; parser: string; text: string },
  offset?: number,
) => Promise<Edit[]>;
export type Position = { end: { offset: number }; start: { offset: number } };

export type Span = { end: number; start: number };

export function jsSeparator(source: string, start: number, end: number) {
  const breaks = source.slice(start, end).match(/[\r\n\u2028\u2029]/gu);
  if (breaks) return breaks.join('');
  if (!start || end === source.length) return '';
  const left = source.charAt(start - 1);
  const right = source.charAt(end);
  return /[\s({}[\],;]/u.test(left) || /[\s(){}[\],;]/u.test(right) ? '' : ' ';
}

export function mapOffsets(
  edit: Edit,
  offset: (index: number, wholeLine?: boolean) => number,
): Edit {
  return {
    ...edit,
    end: offset(edit.end, edit.wholeLine),
    highlights: edit.highlights?.map(({ end, start }) => ({
      end: offset(end),
      start: offset(start),
    })),
    start: offset(edit.start, edit.wholeLine),
  };
}

export function replaceRanges(source: string, edits: Edit[]) {
  const chunks = [];
  let cursor = 0;
  for (const { end, replacement = '', start } of edits.sort(compareRanges)) {
    if (start < cursor) {
      if (!replacement) cursor = Math.max(cursor, end);
      continue;
    }
    chunks.push(source.slice(cursor, start), replacement);
    cursor = end;
  }
  chunks.push(source.slice(cursor));
  return chunks.join('');
}

export function span({ end, start }: Position): Span {
  return { end: end.offset, start: start.offset };
}

export function walk<T extends { type: string }>(
  node: unknown,
  visit: (node: T) => void,
  includeComments = false,
) {
  if (!node || typeof node !== 'object' || !('type' in node)) return;
  visit(node as T);
  for (const [key, child] of Object.entries(node)) {
    if (
      ['data', 'loc', 'position', 'tokens'].includes(key) ||
      (key === 'comments' && !includeComments)
    )
      continue;
    if (Array.isArray(child)) {
      for (const item of child) walk(item, visit, includeComments);
    } else walk(child, visit, includeComments);
  }
}

export function wholeCommentLines(source: string, edits: Edit[]) {
  const result: Edit[] = [];
  const group: Edit[] = [];
  let groupEnd = 0;
  function flush() {
    const [first] = group;
    if (!first) return;
    const start = lineStart(source, first);
    const end = lineEnd(source, groupEnd);
    if (start === undefined || end === undefined) {
      for (const edit of group) result.push(edit);
    } else {
      result.push({
        end,
        highlights: group.flatMap((edit) => edit.highlights ?? [edit]),
        start,
        wholeLine: true,
      });
    }
    group.length = 0;
    groupEnd = 0;
  }
  for (const edit of edits.toSorted(compareRanges)) {
    if (edit.wholeLine) {
      flush();
      result.push(edit);
      continue;
    }
    if (
      group.length &&
      edit.start > groupEnd &&
      !/^[ \t]*$/u.test(source.slice(groupEnd, edit.start))
    )
      flush();
    groupEnd = Math.max(groupEnd, edit.end);
    group.push(edit);
  }
  flush();
  return result;
}

function compareRanges(left: Span, right: Span) {
  return left.start - right.start || right.end - left.end;
}

function lineEnd(source: string, offset: number) {
  let end = offset;
  while (source[end] === ' ' || source[end] === '\t') end += 1;
  if (end < source.length && !/[\r\n]/u.test(source.charAt(end))) return undefined;
  if (source[end] === '\r') end += 1;
  if (source[end] === '\n') end += 1;
  return end;
}

function lineStart(source: string, edit: Edit) {
  let { quoteDepth = 0, start } = edit;
  while (start > 0) {
    const char = source[start - 1];
    if (char === '>' && quoteDepth > 0) quoteDepth -= 1;
    else if (char !== ' ' && char !== '\t') break;
    start -= 1;
  }
  return start === 0 || /[\r\n]/u.test(source.charAt(start - 1)) ? start : undefined;
}
