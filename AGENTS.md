# AGENTS.md

Prettier plugin that removes comments from standalone and embedded code.

## Repository Structure

```text
.
├── src/             # Plugin entry point, comment analysis, and language handlers
│   ├── index.ts     # Wraps Prettier's built-in parsers and printers
│   ├── analyze.ts   # Collects edits in original source coordinates
│   └── embedded.ts  # Maps embedded code back to the source
└── test/            # Tests by behavior, fixtures, and shared helpers
```

## Development Workflow

1. Work directly on `main`. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and commit conventions.
2. Cover behavior changes with [regression tests](CONTRIBUTING.md#writing-tests). For comment handling, check both formatted output and diagnostic ranges.
3. Run `npm run check` before pushing.

Write code and documentation in English. Keep [README.md](README.md) focused on installation, configuration, running Prettier, and VS Code.

Use TypeScript for sources, tests, scripts, and supported tool configurations. Only add recognized tool directives as source comments. Fixture comments are test data.

### Comment handling

- Leave file detection and parser selection to Prettier and user configuration. Never register languages, file aliases, or parser overrides.
- Call the preceding parser's `preprocess` once before removing comments. Follow Prettier's embedded parser choices and skip fragments that cannot be mapped to the source.
- Exclude ignored nodes, attributes, and ranges from edits and diagnostics, including in embedded code.
- Keep the [directive registry](src/directives.ts) frozen and internal. Scope compiler annotations to their language. Third-party directives require opt-in.
- Preserve JSDoc unless the block is untagged and precedes a [listed control flow statement](src/javascript.ts). Preserve ambiguous cases.

### Public API

- Export only `options`, `parsers`, `printers`, and the types `Config` and `Options`.
- Prefix settings with `noComments`. Keep [src/options.ts](src/options.ts) and [schema.json](schema.json) in sync, including `overrides`.
- Keep Prettier as the only peer dependency. Add tools to the root `devDependencies`. Keep runtime dependencies empty.

## Release Process

1. Run `npm run release:preview` on a clean, up-to-date `main` to review the version and changelog.
2. Only run `npm run release` at the owner's request. Use npm 11.15.0 or later, an active npm login, and a `GITHUB_TOKEN` with contents write access.
3. The script stages `dist/` on npm, pushes the commit and tag, and creates a GitHub Release. The owner reviews the staged package and approves publication with 2FA.
