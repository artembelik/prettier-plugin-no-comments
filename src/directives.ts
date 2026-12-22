import type { Options } from './options.ts';

export const directives = Object.freeze({
  ANGULAR_I18N: /^(?:i18n(?::.*)?|\/i18n)$/u,
  FLOW: /@(?:no)?flow\b/u,
  FLOW_TYPES: /^(?::\s*\S|flow-include\s+\S)/u,
  IE_CONDITIONAL_COMMENT: /^\[if\s[^\]]+\]>[\s\S]*<!\[endif\]$/iu,
  JSX: /^@(?:jsx|jsxFrag|jsxRuntime|jsxImportSource)(?=\s|$)/mu,
  LICENSE: /^(?:@license|@preserve|SPDX-License-Identifier:)(?=\s|$)/mu,
  PRETTIER: /^prettier-ignore(?:-(?:start|end)|-attribute(?:\s+\S+)*)?$/u,
  PRETTIER_PRAGMA: /^@(?:prettier|format|noprettier|noformat)(?=\s|$)/mu,
  PRETTIER_TEMPLATE: /^ (?:HTML|GraphQL) $/u,
  SPDX_COPYRIGHT: /^[ \t]*SPDX-(?:File|Snippet)CopyrightText:(?=\s|$)/mu,
  SPDX_SNIPPET: /^[ \t]*SPDX-Snippet(?:Begin|End)[ \t]*$/mu,
  TYPESCRIPT: /^@ts-(?:check|nocheck|ignore|expect-error)(?=\s|:|$)/mu,
  TYPESCRIPT_TRIPLE_SLASH: /^\/\s*<(?:reference|amd-module|amd-dependency)\s+[^>]+\/>$/u,
  VUE: /^@vue-(?:ignore|expect-error|skip|generic)(?=\s|$)/u,
} satisfies Record<string, RegExp>);

export type Keep = (value: string, local?: readonly RegExp[]) => boolean;

export function createKeep(options: Options): Keep {
  const prefixes = (options.noCommentsKeepPrefixes ?? [])
    .map((prefix) => prefix.trim())
    .filter(Boolean);
  const patterns = (options.noCommentsKeepPatterns ?? []).map((source, index) => {
    try {
      // eslint-disable-next-line require-unicode-regexp -- User patterns use JavaScript's default flags.
      return new RegExp(source);
    } catch (cause) {
      throw new Error(`Invalid noCommentsKeepPatterns[${index}]: ${cause}`, {
        cause,
      });
    }
  });

  return (value, local) => {
    const body = commentBody(value);
    return (
      directives.PRETTIER.test(body) ||
      directives.PRETTIER_PRAGMA.test(body) ||
      directives.LICENSE.test(body) ||
      directives.SPDX_COPYRIGHT.test(body) ||
      directives.SPDX_SNIPPET.test(body) ||
      local?.some((pattern) => pattern.test(body)) ||
      prefixes.some(
        (key) =>
          body.startsWith(key) &&
          (key.length === body.length || /[\s:]/u.test(body.charAt(key.length))),
      ) ||
      patterns.some((pattern) => pattern.test(body))
    );
  };
}

function commentBody(value: string) {
  return value
    .trim()
    .replace(/^!\s*/u, '')
    .replace(/^\s*\*+[ \t]?/gmu, '')
    .trim();
}
