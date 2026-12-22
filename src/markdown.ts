import type { CommentContext } from './analyze.ts';
import type { Keep } from './directives.ts';
import type { Embedded, Embeds } from './embedded.ts';

import { type Edit, mapOffsets, type Position, span, wholeCommentLines } from './edits.ts';

type FenceLine = { content: number; logical: number; raw: number };

type Node = {
  children?: Node[];
  position: Position;
  type: string;
  value: string;
};

export async function markdownEdits(ast: Node, context: CommentContext, blocks: Embeds) {
  const { keep, nested, source } = context;
  const edits: Edit[] = [];
  function nodeEdits(node: Node) {
    const { end, start } = span(node.position);
    if (node.type === 'html') return htmlComments(source.slice(start, end), start, keep);
    if (node.type === 'esComment') {
      const line = source.slice(source.lastIndexOf('\n', start - 1) + 1, start);
      if (/<[\w$.:-]+\s[^<>]*$/u.test(line)) return [];
      return mdxComments(source.slice(start, end), start, keep);
    }
    if (node.type === 'link' && source[start] !== '[') return [];
    const block = blocks.get(start)?.find((item) => item.end === end);
    if (!block) return undefined;
    if (node.type === 'code') return fenceEdits(node, context, block);
    const { parser, text } = block;
    if (node.type === 'jsx') {
      const offset = text.indexOf(source.slice(start, end));
      return offset < 0 ? [] : nested({ parser, text }, start - offset);
    }
    if (['export', 'frontMatter', 'import'].includes(node.type)) {
      const offset = source.slice(start, end).indexOf(text);
      return offset < 0 ? [] : nested({ parser, text }, start + offset);
    }
    return undefined;
  }
  async function visit(node: Node, quoteDepth = 0) {
    const changes = nodeEdits(node);
    if (changes) {
      for (const edit of await changes) {
        if (quoteDepth) edit.quoteDepth = quoteDepth;
        edits.push(edit);
      }
      return;
    }
    for (const child of node.children ?? [])
      await visit(child, quoteDepth + Number(node.type === 'blockquote'));
  }
  for (const block of unignoredBlocks(ast.children ?? [])) await visit(block);
  return edits;
}

async function fenceEdits(node: Node, { nested, source }: CommentContext, block: Embedded) {
  if (!node.value || block.text !== node.value) return [];
  const fence = fencePositions(node, source);
  if (!fence) return [];
  const { body, positions } = fence;
  const edits = wholeCommentLines(body, await nested({ ...block, text: body }));
  return edits.map((edit) =>
    mapOffsets(edit, (offset, includePrefix) => sourceOffset(positions, offset, includePrefix)),
  );
}

function fencePositions(node: Node, source: string) {
  const { end, start } = span(node.position);
  const lines = source.slice(start, end).split('\n');
  const [opening] = lines;
  if (!opening || !/^\s*(?:`{3,}|~{3,})/u.test(opening)) return undefined;
  const values = node.value.split('\n');
  const positions: FenceLine[] = [];
  let raw = start + opening.length + 1;
  let logical = 0;
  for (const [index, value] of values.entries()) {
    const line = lines[index + 1];
    if (line === undefined || !line.endsWith(value)) return undefined;
    positions.push({ content: raw + line.length - value.length, logical, raw });
    logical += value.length + 1;
    raw += line.length + 1;
  }

  const endsWithNewline = lines.length > values.length + 1;
  const body = node.value + (endsWithNewline ? '\n' : '');
  if (endsWithNewline) positions.push({ content: raw, logical, raw });
  return { body, positions };
}

function htmlComments(raw: string, start: number, keep: Keep) {
  const edits: Edit[] = [];
  for (const match of raw.matchAll(/\s*<!--(?<body>[\s\S]*?)-->/guy)) {
    if (keep(match.groups?.body ?? '')) continue;
    const offset = start + match.index;
    edits.push({
      end: offset + match[0].length,
      start: offset + match[0].indexOf('<!--'),
    });
  }
  return edits;
}

function mdxComments(raw: string, start: number, keep: Keep) {
  const edits: Edit[] = [];
  for (const match of raw.matchAll(/\{\/\*(?<body>[\s\S]*?)\*\/\}/gu)) {
    const body = match.groups?.body ?? '';
    if (body.startsWith('*') || keep(body)) continue;
    const left = start + match.index;
    const right = left + match[0].length;
    edits.push({
      end: right,
      highlights: [{ end: right - 1, start: left + 1 }],
      start: left,
    });
  }
  return edits;
}

function rangeMarker(node: Node) {
  if (node.type === 'html')
    return /^<!--\s*prettier-ignore-(?<marker>start|end)\s*-->$/u.exec(node.value)?.groups?.marker;
  const comment =
    node.type === 'paragraph' && node.children?.length === 1 ? node.children[0] : node;
  if (comment?.type === 'esComment')
    return /^prettier-ignore-(?<marker>start|end)$/u.exec(comment.value)?.groups?.marker;
  return undefined;
}

function sourceOffset(positions: FenceLine[], offset: number, includePrefix?: boolean) {
  let lo = 0;
  let hi = positions.length;
  while (lo + 1 < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const middle = positions[mid];
    if (middle && middle.logical <= offset) lo = mid;
    else hi = mid;
  }
  const line = positions[lo];
  if (!line) return offset;
  if (includePrefix && offset === line.logical) return line.raw;
  return line.content + offset - line.logical;
}

function unignoredBlocks(blocks: Node[]) {
  const result: Node[] = [];
  let start: null | number = null;
  for (const [index, block] of blocks.entries()) {
    const marker = rangeMarker(block);
    if (marker === 'start') start ??= index;
    else if (marker === 'end' && start !== null) start = null;
    else if (start === null) result.push(block);
  }
  if (start !== null) result.push(...blocks.slice(start));
  return result;
}
