import type * as Prettier from 'prettier';

export type AnalysisOptions = Options & Prettier.Options & { parser: string };

export type Config = Options &
  Prettier.Options & {
    overrides?: (PrettierOverride & { options?: Options })[];
  };

export type Options = {
  noCommentsKeepPatterns?: string[];
  noCommentsKeepPrefixes?: string[];
};

type PrettierOverride = NonNullable<Prettier.Config['overrides']>[number];

export const options = {
  noCommentsKeepPatterns: {
    array: true,
    category: 'Other',
    default: [{ value: [] }],
    description:
      'Preserve comments matching a JavaScript regular expression without delimiters or flags.',
    type: 'string',
  },
  noCommentsKeepPrefixes: {
    array: true,
    category: 'Other',
    default: [{ value: [] }],
    description: 'Preserve comments beginning with this literal word or phrase.',
    type: 'string',
  },
} satisfies Prettier.SupportOptions;

export function isSyntaxError(error: unknown) {
  return (
    error instanceof SyntaxError || (error !== null && typeof error === 'object' && 'loc' in error)
  );
}
