import type { CommentContext } from './analyze.ts';

import { directives } from './directives.ts';
import { type Edit, type Position, type Span, span } from './edits.ts';
import { outsideIgnored } from './ignore.ts';

type Node = {
  attrs?: { name: string; sourceSpan: Position }[];
  children?: Node[];
  kind: string;
  name?: string;
  sourceSpan: Position;
  startTagComments?: Node[];
  value: string;
};

export function htmlEdits(ast: Node, { keep, language }: CommentContext, embedded: Edit[]) {
  const edits: Edit[] = [];
  const ignored: Span[] = [];
  const localDirectives = [directives.IE_CONDITIONAL_COMMENT];
  if (language === 'vue') localDirectives.push(directives.VUE);
  if (language === 'angular') localDirectives.push(directives.ANGULAR_I18N);
  function visit(node: Node, precedingComment?: string) {
    if (precedingComment === 'prettier-ignore') {
      ignored.push(span(node.sourceSpan));
      return;
    }
    if (node.kind === 'comment' && !keep(node.value, localDirectives)) {
      edits.push(span(node.sourceSpan));
      return;
    }
    if (embedded.length) ignoreAttributes(node, precedingComment);
    let previous = '';
    for (const child of node.children ?? []) {
      if (child.kind === 'text' && !child.value.trim()) continue;
      visit(child, previous);
      previous = child.kind === 'comment' ? child.value.trim() : '';
    }
    for (const comment of node.startTagComments ?? []) visit(comment);
  }
  function ignoreAttributes(node: Node, precedingComment?: string) {
    if (!node.attrs?.length) return;
    const attributeIgnore = /^prettier-ignore-attribute(?:\s+(?<names>.+))?$/su.exec(
      precedingComment ?? '',
    );
    const names = attributeIgnore?.groups?.names?.split(/\s+/u);
    for (const attr of node.attrs) {
      if (attributeIgnore && (!names || names.includes(attr.name)))
        ignored.push(span(attr.sourceSpan));
      if (
        (language === 'vue' && attr.name === 'v-pre') ||
        (language === 'angular' && attr.name.toLowerCase() === 'ngnonbindable')
      ) {
        ignored.push(span(node.sourceSpan));
        return;
      }
    }
  }
  visit(ast);
  return edits.concat(outsideIgnored(embedded, ignored));
}
