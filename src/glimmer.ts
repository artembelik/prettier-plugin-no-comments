import type { Keep } from './directives.ts';

import { type Edit, type Position, span, walk } from './edits.ts';

export function glimmerEdits(ast: unknown, source: string, keep: Keep) {
  const edits: Edit[] = [];
  walk<{ loc: Position; type: string; value: string }>(
    ast,
    (node) => {
      if (!['CommentStatement', 'MustacheCommentStatement'].includes(node.type) || keep(node.value))
        return;
      const comment = span(node.loc);
      let { end, start } = comment;
      const raw = source.slice(start, end);
      if (raw.startsWith('{{~'))
        while (start > 0 && /\s/u.test(source.charAt(start - 1))) start -= 1;
      if (raw.endsWith('~}}'))
        while (end < source.length && /\s/u.test(source.charAt(end))) end += 1;
      edits.push({ end, highlights: [comment], start });
    },
    true,
  );
  return edits;
}
