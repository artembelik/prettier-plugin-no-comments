import type { Keep } from './directives.ts';

import { type Edit, type Position, type Span, span, walk } from './edits.ts';
import { outsideIgnored } from './ignore.ts';

type Node = {
  children?: Node[];
  endComments?: Node[];
  leadingComments?: Node[];
  position: Position;
  type: string;
  value: string;
};

export function yamlEdits(ast: unknown, keep: Keep) {
  const edits: Edit[] = [];
  const ignored: Span[] = [];
  walk<Node>(ast, (node) => {
    if (node.type === 'comment' && !keep(node.value)) edits.push(span(node.position));
    if (node.leadingComments?.at(-1)?.value.trim() === 'prettier-ignore')
      ignored.push(span(node.position));
    if (node.type === 'document' && node.children) {
      const [head, body] = node.children;
      if (body && head?.endComments?.at(-1)?.value.trim() === 'prettier-ignore')
        ignored.push(span(body.position));
    }
  });
  return outsideIgnored(edits, ignored);
}
