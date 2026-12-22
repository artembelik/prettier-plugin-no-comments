import type { Keep } from './directives.ts';
import type { Span } from './edits.ts';

export function graphqlEdits(ast: { comments: (Span & { value: string })[] }, keep: Keep) {
  return ast.comments
    .filter((comment) => !keep(comment.value))
    .map(({ end, start }) => ({ end, start }));
}
