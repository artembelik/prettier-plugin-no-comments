# Contributing

## Setup

Install the Node.js version from [`.nvmrc`](.nvmrc) and the project dependencies.

```sh
nvm install
npm ci
```

## Checks

- `npm run check` runs ESLint, TypeScript, Prettier, the build, and all tests. Run it before submitting a PR.
- `npm test` rebuilds the plugin and runs all tests.
- `npm run format:check` checks formatting without writing files. Both `npm run format` and the pre-commit hook use the [local plugin](prettier.config.ts) and remove ordinary comments.

## Writing tests

Group tests by behavior. The suite discovers examples in [test/fixtures](test/fixtures) automatically. Keep each example small and use the original file extension.

| Expected behavior | Directory                                                                    | Files                                           |
| ----------------- | ---------------------------------------------------------------------------- | ----------------------------------------------- |
| Comments removed  | [`autofix-<format>[-<scenario>]`](test/fixtures/autofix-vue)                 | `input.<ext>` and the complete `expected.<ext>` |
| File unchanged    | [`preserve-<format>-<scenario>`](test/fixtures/preserve-javascript-literals) | `input.<ext>` only                              |

In [autofix fixtures](test/fixtures/autofix-vue/input.vue), mark comments with `delete` in the host language and `delete embedded` in embedded code. Use `keep` inside ignored regions. With `embeddedLanguageFormatting: "off"`, only host comments should be reported and removed.

To check one fixture's output and diagnostics, filter by directory name.

```sh
node --test --test-name-pattern="autofix-vue" "test/*.test.ts"
```

### Changing comment handling

- Test ignored and removable comments side by side. If identical comments make highlights ambiguous, [assert exact ranges](test/ignore.test.ts).
- Preserve literals, token boundaries, and significant whitespace. Remove a standalone comment's entire line and keep existing blank lines.
- Cover each new built-in directive in [directives.test.ts](test/directives.test.ts). Test third-party directives with and without the [keep options](README.md#configure).

## Test a local build

From the plugin root, build and install into a neighboring project that uses Prettier.

```sh
npm run build
cd ../your-project
npm install --no-save --install-links ../prettier-plugin-no-comments/dist
npx prettier --plugin prettier-plugin-no-comments --check --ignore-unknown .
```

## Pull requests

Target `main`. Write commit subjects and PR titles in English using `feat`, `fix`, or `chore` without a scope, for example `fix: preserve ignored attributes`. Add `!` before the colon for breaking changes.
