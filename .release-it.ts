import type { Config } from 'release-it';

export default {
  /* eslint-disable no-template-curly-in-string -- release-it expands the version placeholders. */
  git: {
    commitMessage: 'chore: release ${version}',
    pushArgs: ['--follow-tags', '--atomic'],
    requireBranch: 'main',
    tagName: 'v${version}',
  },
  /* eslint-enable no-template-curly-in-string */
  hooks: { 'before:git:release': 'npm run build' },
  npm: { publish: false },
  plugins: {
    '@release-it/conventional-changelog': { infile: 'CHANGELOG.md', preset: 'conventionalcommits' },
  },
} satisfies Config;
