import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { format, resolveConfig } from 'prettier';
import * as plugin from 'prettier-plugin-no-comments';
import ts from 'typescript';

import schema from '../schema.json' with { type: 'json' };

test('the repository config removes comments and keeps ESLint directives', async () => {
  const filepath = path.resolve('src/example.ts');
  const config = await resolveConfig(filepath);
  assert.ok(config);
  const expected = [
    '/* eslint-disable no-console */',
    'console.log(1);',
    '/* eslint-enable no-console */',
    '// eslint-disable-next-line no-console',
    'console.log(2);',
    'console.log(3); // eslint-disable-line no-console',
    '/** Public API */',
    'export const value = 42;',
    '',
  ].join('\n');
  const input = `// delete\n// eslint-disable-unrelated\n${expected}`;
  assert.equal(await format(input, { ...config, filepath }), expected);
});

test('the public entry point exposes only Prettier hooks at runtime', () => {
  assert.deepEqual(Object.keys(plugin).sort(), ['options', 'parsers', 'printers']);
  assert.deepEqual(Object.keys(plugin.options).sort(), [
    'noCommentsKeepPatterns',
    'noCommentsKeepPrefixes',
  ]);
});

test('JSON Schema mirrors the Prettier options at the root and in overrides', () => {
  const url = import.meta.resolve('prettier-plugin-no-comments/schema.json');
  assert.equal(url, new URL('../schema.json', import.meta.url).href);
  const nested = schema.properties.overrides.items.properties.options;
  assert.equal(nested.$ref, '#/definitions/noCommentsOptions');
  assert.ok(schema.allOf.some((item) => item.$ref === nested.$ref));
  const { properties } = schema.definitions.noCommentsOptions;
  assert.deepEqual(Object.keys(properties).sort(), Object.keys(plugin.options).sort());
  for (const [name, option] of Object.entries(plugin.options)) {
    const property = properties[name as keyof typeof properties];
    assert.equal(property.description, option.description);
    assert.equal(property.type, 'array');
    assert.equal(property.items.type, option.type);
    assert.deepEqual(property.default, option.default[0]?.value);
  }
});

test('noComments.Options completes plugin settings and noComments.Config adds Prettier settings', (context) => {
  const file = path.resolve('prettier.config.ts');
  const source = `import * as noComments from "prettier-plugin-no-comments";
const options = {} satisfies noComments.Options;
export default {
  ...options,
  plugins: [noComments],
  overrides: [{ files: "*.ts", options: { semi: true } }],
} satisfies noComments.Config;`;
  const service = ts.createLanguageService({
    ...ts.sys,
    useCaseSensitiveFileNames: () => ts.sys.useCaseSensitiveFileNames,
    getCompilationSettings: () => ({
      module: ts.ModuleKind.NodeNext,
      strict: true,
      types: [],
    }),
    getScriptFileNames: () => [file],
    getScriptVersion: () => '1',
    getScriptSnapshot(name) {
      const text = name === file ? source : ts.sys.readFile(name);
      return text === undefined ? undefined : ts.ScriptSnapshot.fromString(text);
    },
    getDefaultLibFileName: ts.getDefaultLibFilePath,
  });
  context.after(() => service.dispose());
  assert.deepEqual(
    service.getSemanticDiagnostics(file).map((diagnostic) => diagnostic.messageText),
    [],
  );
  function completionsAfter(marker: string) {
    const offset = source.indexOf(marker) + marker.length;
    const entries = service.getCompletionsAtPosition(file, offset, {})?.entries;
    assert.ok(entries);
    return entries.map(({ name }) => name);
  }
  const expected = Object.keys(plugin.options).sort();
  assert.deepEqual(completionsAfter('const options = {').sort(), expected);
  for (const marker of ['export default {', 'options: {']) {
    const names = completionsAfter(marker);
    assert.ok(names.includes('printWidth'));
    assert.deepEqual(names.filter((name) => name.startsWith('noComments')).sort(), expected);
  }
});
