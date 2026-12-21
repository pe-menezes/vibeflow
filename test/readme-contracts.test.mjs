// Contracts of the documents a newcomer and a contributor read first: the root
// README, CONTRIBUTING.md, the CLI's README (the npm page) and docs/.
// - every local link and every anchor in them leads somewhere that exists, and
//   none of these files, nor a file they link to, is ignored by git;
// - the README gives an install command before any reference section, and its
//   first commands are analyze, gen-spec, implement and audit, in that order;
// - the README's command table names exactly the shared skills;
// - each agent's install command is the same in the README, in
//   docs/install.md and in the edition's own README;
// - no document that teaches the pipeline puts discover before analyze.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

function walk(dir) {
  const abs = join(ROOT, dir);
  if (!existsSync(abs)) return [];
  return readdirSync(abs, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(path);
    return [path];
  });
}

const DOCS = () => ['README.md', 'CONTRIBUTING.md', 'cli/README.md', ...walk('docs').filter((path) => path.endsWith('.md'))];

// Markdown with fenced blocks and inline code taken out, so a link written as an
// example inside code is not read as a link.
function prose(text) {
  return text
    .replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, '')
    .replace(/`[^`\n]*`/g, '');
}

function links(text) {
  const body = prose(text);
  const found = [];
  for (const match of body.matchAll(/\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) found.push(match[1]);
  for (const match of body.matchAll(/^\s*\[[^\]]+\]:\s*<?(\S+?)>?(?:\s+"[^"]*")?\s*$/gm)) found.push(match[1]);
  for (const match of body.matchAll(/\shref="([^"]+)"/g)) found.push(match[1]);
  return found;
}

// GitHub's heading anchors: lowercase, punctuation dropped (letters, digits,
// spaces, hyphens and underscores stay), spaces to hyphens, and -1, -2 on repeats.
function anchors(text) {
  const seen = new Map();
  const out = new Set();
  const body = text.replace(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[^\n]*$/gm, '');
  for (const match of body.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const base = match[1]
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    out.add(count ? `${base}-${count}` : base);
  }
  for (const match of body.matchAll(/<a\s+(?:name|id)="([^"]+)"/g)) out.add(match[1]);
  return out;
}

const isExternal = (target) => /^[a-z][a-z0-9+.-]*:/i.test(target);

// git check-ignore with --no-index judges the ignore rules themselves, so a file
// that is tracked but would be ignored as a new file still counts as ignored.
// Only the repository's own rules count: no global or system config.
function ignored(paths) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) if (!key.startsWith('GIT_')) env[key] = value;
  env.GIT_CONFIG_GLOBAL = '/dev/null';
  env.GIT_CONFIG_NOSYSTEM = '1';
  const result = spawnSync('git', ['-C', ROOT, 'check-ignore', '--no-index', '--verbose', '--', ...paths], { env, encoding: 'utf8' });
  assert.ok(result.status === 0 || result.status === 1, `git check-ignore failed: ${result.stderr}`);
  return result.stdout.split('\n').filter(Boolean);
}

function section(text, heading) {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.trim() === heading);
  assert.ok(start >= 0, `heading ${heading}`);
  const level = heading.match(/^#+/)[0].length;
  const end = lines.findIndex((line, i) => i > start && new RegExp(`^#{1,${level}}\\s`).test(line));
  return lines.slice(start + 1, end < 0 ? lines.length : end).join('\n');
}

// The README's install table: agent name to its commands, in order.
function installTable() {
  const rows = new Map();
  for (const line of section(read('README.md'), '## Install').split('\n')) {
    const cells = line.split('|').map((cell) => cell.trim());
    const agent = /^\*\*(.+)\*\*$/.exec(cells[1] ?? '');
    if (!agent) continue;
    const commands = [...cells[2].matchAll(/`([^`]+)`/g)].map((match) => match[1]);
    rows.set(agent[1], commands);
  }
  return rows;
}

// Lines of the fenced blocks of a file.
function fencedLines(text) {
  const out = [];
  for (const match of text.matchAll(/^(```|~~~)[^\n]*\n([\s\S]*?)^\1[^\n]*$/gm)) {
    for (const line of match[2].split('\n')) if (line.trim()) out.push(line.trim());
  }
  return out;
}

const INSTALL_PREFIX = /^(npx setup-vibeflow|codex plugin|hermes plugins|claude plugin|\/plugin )/;

test('every local link and anchor of the README, CONTRIBUTING.md, cli/README.md and docs/ exists', () => {
  const files = DOCS();
  assert.ok(files.includes('docs/install.md') && files.includes('docs/loop.md'), `docs/install.md and docs/loop.md exist: ${files.join(', ')}`);
  const broken = [];
  let checked = 0;
  for (const file of files) {
    for (const target of links(read(file))) {
      if (isExternal(target)) continue;
      checked += 1;
      const [rawPath, fragment] = target.split('#');
      const path = rawPath ? normalize(join(dirname(file), decodeURIComponent(rawPath))) : file;
      if (relative(ROOT, join(ROOT, path)).startsWith('..') || !existsSync(join(ROOT, path))) {
        broken.push(`${file}: ${target} (no ${path})`);
        continue;
      }
      if (fragment !== undefined) {
        if (!path.endsWith('.md')) {
          broken.push(`${file}: ${target} (anchor into a file that is not Markdown)`);
        } else if (!anchors(read(path)).has(fragment)) {
          broken.push(`${file}: ${target} (no heading #${fragment} in ${path})`);
        }
      }
    }
  }
  assert.deepEqual(broken, []);
  assert.ok(checked >= 10, `expected the local links of the documents, found ${checked}`);
});

test('none of those documents, nor a local file they link to, is ignored by git', () => {
  const files = DOCS();
  const targets = new Set(files);
  for (const file of files) {
    for (const target of links(read(file))) {
      if (isExternal(target)) continue;
      const rawPath = target.split('#')[0];
      if (!rawPath) continue;
      const path = normalize(join(dirname(file), decodeURIComponent(rawPath)));
      if (!existsSync(join(ROOT, path))) continue;
      if (statSync(join(ROOT, path)).isDirectory()) {
        for (const inner of walk(path.replace(/\/$/, ''))) targets.add(inner);
      } else {
        targets.add(path);
      }
    }
  }
  assert.deepEqual(ignored([...targets]), [], 'git ignores a document or a file a document links to');
  // The check would pass on an empty list: prove it sees an ignored path.
  assert.equal(ignored(['node_modules/x']).length, 1, 'git check-ignore sees the repository rules');
});

test('the README gives an install command before any reference section', () => {
  const lines = read('README.md').split('\n');
  const headings = lines.map((line, i) => [line, i]).filter(([line]) => /^## /.test(line));
  assert.equal(headings[0]?.[0], '## Install', 'the first section is Install');
  const firstCommand = lines.findIndex((line) => /`(npx setup-vibeflow|claude plugin install|codex plugin|hermes plugins)[^`]*`/.test(line) || INSTALL_PREFIX.test(line.trim()));
  assert.ok(firstCommand > headings[0][1], 'an install command exists');
  assert.ok(firstCommand < headings[1][1], `the first install command (line ${firstCommand + 1}) comes before the second section (${headings[1][0]}, line ${headings[1][1] + 1})`);
});

test('the README\'s first commands are analyze, gen-spec, implement and audit, in that order', () => {
  const text = read('README.md');
  const first = [...text.matchAll(/^(```|~~~)[^\n]*\n([\s\S]*?)^\1[^\n]*$/gm)]
    .map((match) => match[2])
    .find((block) => /\/vibeflow[:-]/.test(block));
  assert.ok(first, 'a code block with Vibeflow commands');
  const commands = first.split('\n').filter((line) => line.trim()).map((line) => /^\/vibeflow[:-]([a-z-]+)/.exec(line.trim())?.[1]);
  assert.deepEqual(commands, ['analyze', 'gen-spec', 'implement', 'audit']);
  // Nothing earlier in the README calls a command.
  assert.doesNotMatch(text.slice(0, text.indexOf(first)), /\/vibeflow[:-][a-z]/, 'no command is called before that block');
});

test('the README\'s command table names exactly the shared skills', () => {
  const skills = readdirSync(join(ROOT, 'plugins/vibeflow/skills'), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  const rows = section(read('README.md'), '## Commands')
    .split('\n')
    .map((line) => /^\|\s*`([a-z-]+)`\s*\|/.exec(line)?.[1])
    .filter(Boolean);
  assert.equal(new Set(rows).size, rows.length, 'no command twice');
  assert.deepEqual([...rows].sort(), skills);
});

const EDITION_README = {
  Codex: 'plugins/vibeflow/README.md',
  'Hermes Agent': 'plugins/vibeflow/README.md',
  Cursor: 'cursor/README.md',
  'GitHub Copilot': 'copilot/README.md',
  OpenCode: 'opencode/README.md',
};

test('each agent\'s install command is the same in the README, docs/install.md and the edition\'s README', () => {
  const table = installTable();
  assert.deepEqual([...table.keys()].sort(), ['Claude Code', 'Codex', 'Cursor', 'GitHub Copilot', 'Hermes Agent', 'OpenCode']);
  const install = read('docs/install.md');
  const installBlocks = fencedLines(install);
  for (const [agent, commands] of table) {
    assert.ok(commands.length > 0, `${agent}: a command in the README`);
    const agentSection = section(install, `## ${agent}`);
    const sectionBlocks = fencedLines(agentSection);
    for (const command of commands) {
      assert.ok(sectionBlocks.includes(command), `${agent}: docs/install.md, section "## ${agent}", gives \`${command}\``);
    }
    const editionReadme = EDITION_README[agent];
    if (editionReadme) {
      const lines = fencedLines(read(editionReadme));
      for (const command of commands) assert.ok(lines.includes(command), `${agent}: ${editionReadme} gives \`${command}\``);
    }
  }
  // Every install command an edition README gives is one docs/install.md gives too,
  // except an install from a local checkout (an argument that is a path), which is
  // for developing the plugin.
  const fromCheckout = (line) => line.split(/\s+/).slice(1).some((arg) => /^(\/|\.{1,2}\/|~)/.test(arg));
  for (const file of new Set(Object.values(EDITION_README))) {
    for (const line of fencedLines(read(file)).filter((l) => INSTALL_PREFIX.test(l) && !fromCheckout(l))) {
      assert.ok(installBlocks.includes(line), `${file}: \`${line}\` is in docs/install.md`);
    }
  }
});

// Files that teach how to use Vibeflow. proposals/ and CHANGELOG.md are history:
// they quote what a file said at the time.
function teachingFiles() {
  const roots = ['README.md', 'MANUAL.md', 'CONTRIBUTING.md', 'cli/README.md'];
  const dirs = ['docs', 'cursor', 'copilot', 'opencode', 'plugins/vibeflow', 'site/src/i18n'];
  return [...roots, ...dirs.flatMap(walk)].filter((path) => /\.(md|mdc|ts)$/.test(path) && existsSync(join(ROOT, path)));
}

const STEP = '(?:`?/?(?:vibeflow[-:])?[a-z-]+`?)';
const CHAIN = new RegExp(`${STEP}(?:\\s*(?:→|->)\\s*${STEP})+`, 'g');

test('no document teaches discover before analyze', () => {
  const offenders = [];
  let chains = 0;
  for (const file of teachingFiles()) {
    read(file).split('\n').forEach((line, i) => {
      for (const match of line.matchAll(CHAIN)) {
        const steps = match[0].split(/\s*(?:→|->)\s*/).map((step) => step.replace(/[`/]/g, '').replace(/^vibeflow[-:]/, ''));
        const a = steps.indexOf('analyze');
        const d = steps.indexOf('discover');
        if (a >= 0 && d >= 0) chains += 1;
        if (d >= 0 && (a < 0 ? false : d < a)) offenders.push(`${file}:${i + 1}: ${match[0]}`);
      }
    });
  }
  assert.deepEqual(offenders, []);
  assert.ok(chains >= 6, `expected the pipeline lines of the editions, found ${chains}`);
});
