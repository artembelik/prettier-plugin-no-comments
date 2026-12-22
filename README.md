# prettier-plugin-no-comments

[![npm version](https://img.shields.io/npm/v/prettier-plugin-no-comments?color=brightgreen)](https://www.npmjs.com/package/prettier-plugin-no-comments)

Remove comments as you format code in any language [Prettier](https://prettier.io/) supports out of the box. This includes embedded code such as TypeScript in Markdown.

## Install

```sh
npm install --save-dev prettier prettier-plugin-no-comments
```

## Configure

List the plugin last in the `plugins` array of `.prettierrc.json`.

```json
{
  "$schema": "./node_modules/prettier-plugin-no-comments/schema.json",
  "plugins": ["prettier-plugin-no-comments"],
  "noCommentsKeepPrefixes": ["TODO:"],
  "noCommentsKeepPatterns": ["^eslint-(disable|enable)\\b"]
}
```

<details>
<summary>TypeScript config with file overrides</summary>

This `prettier.config.ts` keeps `TODO:` comments in all files and applies the ESLint pattern only to `.ts` and `.tsx` files.

```ts
import * as noComments from 'prettier-plugin-no-comments';

export default {
  plugins: [noComments],
  noCommentsKeepPrefixes: ['TODO:'],
  overrides: [
    {
      files: ['*.ts', '*.tsx'],
      options: { noCommentsKeepPatterns: ['^eslint-(disable|enable)\\b'] },
    },
  ],
} satisfies noComments.Config;
```

Use `noComments.Config` for the full Prettier configuration and `noComments.Options` for the two plugin settings.

</details>

### Supported options

Use either option to keep additional comments, including third-party directives. Both default to `[]` and match the text inside comment delimiters. Matches are case-sensitive.

| Option                   | Matches                                                                     |
| ------------------------ | --------------------------------------------------------------------------- |
| `noCommentsKeepPrefixes` | Literal prefixes followed by whitespace, a colon or the end of the comment. |
| `noCommentsKeepPatterns` | JavaScript regular expressions without enclosing slashes or flags.          |

<details>
<summary>Which comments are kept by default?</summary>

- **Prettier directives** and all comments inside code protected by `prettier-ignore`.
- **Shebangs and language directives** such as `@ts-expect-error`, `@flow` and Angular `i18n`.
- **License notices** marked with `@license` or `@preserve`, along with [SPDX](https://spdx.github.io/spdx-spec/v2.3.1/file-tags/) license identifiers, copyright notices and snippet boundaries.
- **JSDoc** in JavaScript, TypeScript and Flow. The plugin removes untagged `/** … */` blocks only before control flow statements such as `if`, `return` and `throw`.

</details>

## Run Prettier

Check files without changing them.

```sh
npx prettier --check --ignore-unknown .
```

Remove comments and format files in place.

```sh
npx prettier --write --ignore-unknown .
```

## VSCode

Install the [Prettier extension](https://marketplace.visualstudio.com/items?itemName=esbenp.prettier-vscode). To remove comments on save, add these settings to `.vscode/settings.json`.

```json
{
  "editor.defaultFormatter": "esbenp.prettier-vscode",
  "editor.formatOnSave": true
}
```
