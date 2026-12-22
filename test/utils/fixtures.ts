import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { getFileInfo, getSupportInfo } from 'prettier';

const root = new URL('../fixtures/', import.meta.url);
const aliases: Record<string, string> = {
  Angular: 'angular-template',
  'JSON.stringify': 'json-stringify',
  'JSON with Comments': 'jsonc',
  'Lightning Web Components': 'lwc',
};

export const languageFixtures = new Map(
  (await getSupportInfo()).languages.map((language) => [
    `autofix-${aliases[language.name] ?? language.name.toLowerCase()}`,
    language,
  ]),
);

export type Fixture = Awaited<ReturnType<typeof loadFixture>>;

async function fixtureFiles(directory: string) {
  const folder = new URL(`${directory}/`, root);
  const files = await readdir(folder);
  const name = files.find((file) => file.startsWith('input.'));
  assert.ok(name, directory);
  assert.match(directory, /^(?:autofix|preserve)-.+$/u);
  const output = name.replace(/^input\./u, 'expected.');
  const preserve = directory.startsWith('preserve-');
  assert.deepEqual(files.sort(), preserve ? [name] : [output, name], directory);
  return { folder, name, output, preserve };
}

async function loadFixture(directory: string) {
  const { folder, name, output, preserve } = await fixtureFiles(directory);
  const input = await readFile(new URL(name, folder), 'utf8');
  const expected = preserve ? input : await readFile(new URL(output, folder), 'utf8');
  if (!preserve) assert.notEqual(input, expected, directory);

  const filepath = `${directory}/${name}`;
  const override = templateParser(directory, name);
  const { inferredParser } = await getFileInfo(filepath, {
    resolveConfig: false,
  });
  const parser = override ?? inferredParser;
  assert.ok(parser, filepath);
  return {
    directory,
    expected,
    input,
    name,
    options: { filepath, parser },
    override,
    preserve,
  };
}

function templateParser(directory: string, name: string) {
  if (name !== 'input.html') return undefined;
  const scenario = directory.slice(directory.indexOf('-') + 1);
  if (/^angular-template(?:-|$)/u.test(scenario)) return 'angular';
  if (/^lwc(?:-|$)/u.test(scenario)) return 'lwc';
  return undefined;
}

export const fixtures = await Promise.all(
  (await readdir(root, { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => loadFixture(entry.name)),
);
