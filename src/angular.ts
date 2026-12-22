import type { AstPath } from 'prettier';

import type { Embeds } from './embedded.ts';

import { type Edit, mapOffsets, type Nested, replaceRanges } from './edits.ts';

export async function angularComponentEdits(source: string, blocks: Embeds, nested: Nested) {
  const edits: Edit[] = [];
  for (const group of blocks.values()) {
    for (const { end, parser, start, text } of group) {
      if (source.slice(start + 1, end - 1) !== text || text.includes('\\')) continue;
      const changes = await nested({ parser, text });
      if (text.includes('$') && replaceRanges(text, changes).includes('${')) continue;
      for (const edit of changes) edits.push(mapOffsets(edit, (index) => start + 1 + index));
    }
  }
  return edits;
}

export function isComponentLiteral(path: AstPath) {
  if (path.node.expressions.length) return false;
  const offset = path.parent?.type === 'ArrayExpression' ? 1 : 0;
  const property = path.getParentNode(offset);
  const callDepth = offset + 2;
  const call = path.getParentNode(callDepth);
  return (
    (property?.type === 'Property' || property?.type === 'ObjectProperty') &&
    !property.computed &&
    ['styles', 'template'].includes(property.key.name ?? property.key.value) &&
    call?.type === 'CallExpression' &&
    call.callee.name === 'Component' &&
    path.getParentNode(callDepth + 1)?.type === 'Decorator'
  );
}
