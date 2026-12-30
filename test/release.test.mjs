// What goes out with a version: the numbers agree, each catalog leads to a plugin that installs, and
// the workflow that writes the mirror for old installs still works with what there is to copy.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const json = (path) => JSON.parse(read(path));

const claude = json('plugins/vibeflow/.claude-plugin/plugin.json');
const codex = json('plugins/vibeflow/.codex-plugin/plugin.json');
const hermes = json('plugins/vibeflow/plugin.json');
const claudeCatalog = json('.claude-plugin/marketplace.json');
const codexCatalog = json('.agents/plugins/marketplace.json');

test('the plugin has one version in every manifest, in the catalog and at the top of the changelog', () => {
  const [, newest] = /^### v(\d+\.\d+\.\d+)\b/m.exec(read('CHANGELOG.md')) || [];
  assert.deepEqual(
    { claude: claude.version, codex: codex.version, hermes: hermes.version, catalog: claudeCatalog.version, metadata: claudeCatalog.metadata.version, plugin: claudeCatalog.plugins[0].version },
    { claude: newest, codex: newest, hermes: newest, catalog: newest, metadata: newest, plugin: newest },
  );
});

test('the installer has one version in its two files', () => {
  const lock = json('cli/package-lock.json');
  const { version } = json('cli/package.json');
  assert.deepEqual([lock.version, lock.packages[''].version], [version, version]);
});

test('the catalogs of Claude Code and Codex lead to the plugin, and the plugin of Codex to its skills', () => {
  for (const [path, manifest] of [[claudeCatalog.plugins[0].source, '.claude-plugin/plugin.json'], [codexCatalog.plugins[0].source.path, '.codex-plugin/plugin.json']]) {
    assert.ok(existsSync(join(ROOT, path, manifest)), join(path, manifest));
  }
  assert.ok(existsSync(join(ROOT, 'plugins/vibeflow', codex.skills, 'implement/SKILL.md')));
});

// Hermes refuses the whole plugin over one field it does not expect.
test('the manifest of Hermes has only the fields it accepts, in the form it accepts', () => {
  const { $schema, author, keywords, ...strings } = hermes;
  assert.equal($schema, 'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json');
  assert.deepEqual(Object.keys(strings).sort(), ['description', 'homepage', 'license', 'name', 'repository', 'version']);
  assert.deepEqual(Object.keys(author).filter((key) => !['name', 'email', 'url'].includes(key)), []);
  for (const value of [...Object.values(strings), ...Object.values(author), ...keywords]) assert.equal(typeof value, 'string');
});

test('the mirror gets the plugin as it is, by the steps of its workflow, and only after the suite passes', { skip: spawnSync('jq', ['--version']).status !== 0 && 'jq is not here' }, () => {
  const workflow = read('.github/workflows/sync-claude-code.yml');
  const [, step] = /- name: Sync files\n +run: \|\n((?: {10}.*\n|\n)+)/.exec(workflow);
  const folder = mkdtempSync(join(tmpdir(), 'vibeflow-mirror-'));
  try {
    symlinkSync(ROOT, join(folder, 'vibeflow'));
    mkdirSync(join(folder, 'vibeflow-claude/agents'), { recursive: true });
    writeFileSync(join(folder, 'vibeflow-claude/agents/architect.md'), 'from the version before');
    const run = spawnSync('bash', ['-e', '-c', step], { cwd: folder, encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    const mirror = join(folder, 'vibeflow-claude');
    assert.deepEqual(readdirSync(mirror).sort(), ['.claude-plugin', 'CHANGELOG.md', 'LICENSE', 'README.md', 'skills']);
    assert.deepEqual(readdirSync(join(mirror, 'skills')).sort(), readdirSync(join(ROOT, 'plugins/vibeflow/skills')).sort());
    const catalog = JSON.parse(readFileSync(join(mirror, '.claude-plugin/marketplace.json'), 'utf8'));
    assert.ok(existsSync(join(mirror, catalog.plugins[0].source, '.claude-plugin/plugin.json')), 'the catalog of the mirror leads to its own plugin');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
  assert.match(workflow, /\n {2}validate:\n {4}uses: \.\/\.github\/workflows\/validate-distributions\.yml\n[^]*\n {2}sync:\n {4}needs: validate\n/);
});
