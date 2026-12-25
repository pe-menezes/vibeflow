// The team mode of the installer. In a team the knowledge base goes to git and the
// papers of each feature stay out; alone, everything of Vibeflow stays out. Without --team the
// first install writes the .gitignore block it always wrote. With --team no block is written: a
// block already there loses `.vibeflow/` and this edition's lines (another edition's stay, and the
// marker line goes when nothing is left), `.vibeflow/.gitignore` is written with the text below when
// it is missing, and no other byte of the user's .gitignore changes. An edition that was installed
// already never gets back lines the user, or --team, took out of the block.
//
// Two layers, as in test/cli-gitignore-reinstall.test.mjs: the pure function taken out of
// cli/index.js, and the real CLI against a local server, with real git where the contract is
// about what git sees.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { hermeticEnv } from './loop-helpers.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BASE_ENV = 'VIBEFLOW_BASE_URL';
const CLI_SRC = readFileSync(join(ROOT, 'cli/index.js'), 'utf8');

// The text of `.vibeflow/.gitignore`, written out here in full: the installer's text and the one
// `analyze` writes must both be this one.
const VIBEFLOW_GITIGNORE = [
  '# Vibeflow: the knowledge base is versioned; the papers of one feature are not.',
  '/*',
  '!/.gitignore',
  '!/index.md',
  '!/conventions.md',
  '!/decisions.md',
  '!/rules.md',
  '!/patterns/',
  '!/hotfixes/',
  '!/loop/',
  '/loop/*',
  '!/loop/config.md',
  '!/install.json',
  '',
].join('\n');

const MARKER = '# Vibeflow — installed + generated (remove to track in git)';
const WORKFLOWS = ['analyze', 'audit', 'discover', 'gen-spec', 'hotfix', 'implement', 'prompt-pack', 'quick', 'stats', 'teach'];
const OWN = {
  copilot: ['.github/prompts/vibeflow-*.prompt.md', '.github/agents/vibeflow-architect.agent.md', '.github/instructions/vibeflow/', '.github/vibeflow/'],
  cursor: ['.cursor/rules/vibeflow.mdc', '.cursor/rules/vibeflow-architect.mdc', '.cursor/skills/vibeflow-*/'],
  opencode: [
    '.opencode/agents/architect.md',
    '.opencode/agents/executor.md',
    '.opencode/agents/auditor.md',
    '.opencode/commands/vibeflow-*.md',
    ...WORKFLOWS.map((name) => `.opencode/skills/${name}/`),
  ],
};
// Today's block of each edition, byte for byte, as a first install writes it.
const BLOCK = Object.fromEntries(Object.entries(OWN).map(([edition, own]) => [edition, [MARKER, '.vibeflow/', ...own].join('\n') + '\n']));
const EDITION_DIR = { copilot: '.github', cursor: '.cursor', opencode: '.opencode' };

// --- the pure function ---

function functionOf(name) {
  const begin = CLI_SRC.indexOf(`\nfunction ${name}(`);
  assert.ok(begin >= 0, `cli/index.js has function ${name}`);
  const end = CLI_SRC.indexOf('\n}\n', begin + 1);
  // eslint-disable-next-line no-new-func
  return new Function(`'use strict';${CLI_SRC.slice(begin, end + 3)}\nreturn ${name};`)();
}

function constOf(name, close) {
  const begin = CLI_SRC.indexOf(`\nconst ${name} = `);
  assert.ok(begin >= 0, `cli/index.js has const ${name}`);
  const end = CLI_SRC.indexOf(close, begin + 1);
  return CLI_SRC.slice(begin, end + close.length);
}

test('the .vibeflow/.gitignore the installer writes is the expected text, the one analyze writes', () => {
  // eslint-disable-next-line no-new-func
  const text = new Function(`${constOf('VIBEFLOW_GITIGNORE', ';\n')}\nreturn VIBEFLOW_GITIGNORE;`)();
  assert.equal(text, VIBEFLOW_GITIGNORE);
});

const dropFor = (existing, edition) => functionOf('dropGitignoreLines')(existing, `\n${BLOCK[edition]}`, { marker: MARKER });

test('dropGitignoreLines takes .vibeflow/ and the edition\'s lines out of the block, keeps another edition\'s and every other byte', () => {
  for (const eol of ['\n', '\r\n']) {
    const mine = ['node_modules/  ', '', ''];
    const input = [...mine, MARKER, '.vibeflow/', ...OWN.copilot, ...OWN.cursor, '', '# mine', 'dist/'].join(eol);
    const result = dropFor(input, 'copilot');
    assert.equal(result.content, [...mine, MARKER, ...OWN.cursor, '', '# mine', 'dist/'].join(eol), JSON.stringify(result.content));
    assert.equal(result.action, 'dropped');
    assert.deepEqual(result.removed, ['.vibeflow/', ...OWN.copilot]);
  }
});

test('dropGitignoreLines takes the marker line out when nothing is left in the block, and keeps the line ends around it', () => {
  for (const eol of ['\n', '\r\n']) {
    for (const [tail, expected] of [
      [`${eol}${eol}.env${eol}`, `a${eol}${eol}.env${eol}`],
      [eol, `a${eol}`],
      ['', `a${eol}`],
    ]) {
      const input = `a${eol}${[MARKER, '.vibeflow/', ...OWN.cursor].join(eol)}${tail}`;
      const result = dropFor(input, 'cursor');
      assert.equal(result.content, expected, JSON.stringify({ input, out: result.content }));
    }
  }
});

test('dropGitignoreLines leaves a file without the block, a block without the edition\'s lines and the lines outside the block as they are', () => {
  const none = 'node_modules/\r\n.vibeflow/\r\n';
  assert.deepEqual(dropFor(none, 'cursor'), { content: none, action: 'absent', removed: [] });
  const other = [MARKER, ...OWN.cursor, ''].join('\n');
  assert.deepEqual(dropFor(other, 'copilot'), { content: other, action: 'present', removed: [] });
  const outside = ['.cursor/rules/vibeflow.mdc', '', MARKER, '.vibeflow/', ...OWN.cursor, ''].join('\n');
  assert.equal(dropFor(outside, 'cursor').content, '.cursor/rules/vibeflow.mdc\n\n');
});

test('dropGitignoreLines keeps the BOM in front of a block it empties at the head of the file, and leaves no BOM where there was none', () => {
  for (const eol of ['\n', '\r\n']) {
    const block = [MARKER, '.vibeflow/', ...OWN.cursor].join(eol);
    assert.equal(dropFor(`\uFEFF${block}${eol}${eol}node_modules/${eol}`, 'cursor').content, `\uFEFF${eol}node_modules/${eol}`);
    assert.equal(dropFor(`\uFEFF${block}`, 'cursor').content, '\uFEFF');
    assert.equal(dropFor(`${block}${eol}${eol}node_modules/${eol}`, 'cursor').content, `${eol}node_modules/${eol}`);
    // with lines left under it, the marker line stays, and its BOM with it
    assert.equal(dropFor(`\uFEFF${MARKER}${eol}${OWN.copilot[0]}${eol}${OWN.cursor[0]}${eol}`, 'cursor').content, `\uFEFF${MARKER}${eol}${OWN.copilot[0]}${eol}`);
  }
});

test('dropGitignoreLines keeps the hotfix carve-out the user wrote in the block', () => {
  const input = [MARKER, '.vibeflow/*', '!.vibeflow/hotfixes/', ...OWN.cursor, ''].join('\n');
  assert.equal(dropFor(input, 'cursor').content, [MARKER, '.vibeflow/*', '!.vibeflow/hotfixes/', ''].join('\n'));
});

// --- the CLI ---

async function startServer() {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://local').pathname).replace(/^\/+/, '');
    const full = normalize(join(ROOT, path));
    if (!full.startsWith(ROOT + sep) || !existsSync(full) || lstatSync(full).isDirectory()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(readFileSync(full));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

function makeWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-team-'));
  const cli = join(root, 'cli');
  const fakeColors = join(cli, 'node_modules/picocolors');
  mkdirSync(fakeColors, { recursive: true });
  copyFileSync(join(ROOT, 'cli/index.js'), join(cli, 'index.js'));
  copyFileSync(join(ROOT, 'cli/package.json'), join(cli, 'package.json'));
  writeFileSync(join(fakeColors, 'package.json'), JSON.stringify({ name: 'picocolors', main: 'index.js' }));
  writeFileSync(join(fakeColors, 'index.js'), 'module.exports = new Proxy({}, { get: () => (s) => String(s) });\n');
  const home = join(root, 'home');
  mkdirSync(home);
  const project = join(root, 'project');
  mkdirSync(project);
  return { root, home, project, cliPath: join(cli, 'index.js'), cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

function runCli(workspace, server, args) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [workspace.cliPath, ...args], {
      cwd: workspace.project,
      env: hermeticEnv(workspace.home, { [BASE_ENV]: server ? server.url : undefined }),
    });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 20_000);
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, out });
    });
  });
}

function writeIn(project, path, body) {
  mkdirSync(dirname(join(project, path)), { recursive: true });
  writeFileSync(join(project, path), body);
}

const gitignoreOf = (project) => readFileSync(join(project, '.gitignore'), 'utf8');

async function withProject(run) {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    await run(workspace, (args) => runCli(workspace, server, args));
  } finally {
    workspace.cleanup();
    await server.close();
  }
}

for (const edition of Object.keys(OWN)) {
  test(`--${edition} without --team writes today's block, byte for byte, into a new and into an existing .gitignore, and says it installed alone`, async () => {
    await withProject(async (workspace, cli) => {
      const result = await cli([`--${edition}`]);
      assert.equal(result.status, 0, result.out);
      assert.equal(gitignoreOf(workspace.project), BLOCK[edition]);
      assert.ok(!existsSync(join(workspace.project, '.vibeflow/.gitignore')), 'no .vibeflow/.gitignore alone');
      assert.match(result.out, /Mode: alone/, result.out);
      assert.match(result.out, /--team/, result.out);
    });
    await withProject(async (workspace, cli) => {
      writeIn(workspace.project, '.gitignore', 'node_modules/\n');
      const result = await cli([`--${edition}`]);
      assert.equal(result.status, 0, result.out);
      assert.equal(gitignoreOf(workspace.project), `node_modules/\n${BLOCK[edition]}`);
    });
  });

  test(`--${edition} --team writes no block, writes .vibeflow/.gitignore with the expected text, and says what to commit`, async () => {
    await withProject(async (workspace, cli) => {
      writeIn(workspace.project, '.gitignore', 'node_modules/\r\n.env');
      const result = await cli([`--${edition}`, '--team']);
      assert.equal(result.status, 0, result.out);
      assert.equal(gitignoreOf(workspace.project), 'node_modules/\r\n.env');
      assert.equal(readFileSync(join(workspace.project, '.vibeflow/.gitignore'), 'utf8'), VIBEFLOW_GITIGNORE);
      assert.match(result.out, /Mode: team/, result.out);
      const add = result.out.split('\n').find((line) => line.includes('git add'));
      assert.ok(add, `says what to commit\n${result.out}`);
      for (const path of ['AGENTS.md', '.vibeflow', EDITION_DIR[edition]]) assert.ok(add.includes(path), `${path} in ${add}`);
    });
  });
}

test('--team keeps a .vibeflow/.gitignore the project already has, and writes the missing one even under an old .vibeflow/* rule', async () => {
  await withProject(async (workspace, cli) => {
    writeIn(workspace.project, '.vibeflow/.gitignore', 'mine\n');
    const result = await cli(['--cursor', '--team']);
    assert.equal(result.status, 0, result.out);
    assert.equal(readFileSync(join(workspace.project, '.vibeflow/.gitignore'), 'utf8'), 'mine\n');
  });
  await withProject(async (workspace, cli) => {
    writeIn(workspace.project, '.gitignore', '.vibeflow/*\n!.vibeflow/hotfixes/\n');
    const result = await cli(['--cursor', '--team']);
    assert.equal(result.status, 0, result.out);
    assert.equal(readFileSync(join(workspace.project, '.vibeflow/.gitignore'), 'utf8'), VIBEFLOW_GITIGNORE);
    assert.equal(gitignoreOf(workspace.project), '.vibeflow/*\n!.vibeflow/hotfixes/\n');
  });
});

test('from alone to team: --team --force takes .vibeflow/ and the edition\'s lines out, keeps the other edition\'s and every other byte, and a reinstall without --team puts nothing back', async () => {
  await withProject(async (workspace, cli) => {
    assert.equal((await cli(['--copilot'])).status, 0);
    assert.equal((await cli(['--cursor'])).status, 0);
    // the user's own lines around the block, with CRLF, spaces and no final line end
    const solo = gitignoreOf(workspace.project);
    assert.equal(solo, `${BLOCK.copilot}${OWN.cursor.join('\n')}\n`);
    writeFileSync(join(workspace.project, '.gitignore'), `node_modules/  \r\n\r\n${solo}\r\n# mine\r\ndist/`);
    const team = await cli(['--copilot', '--team', '--force']);
    assert.equal(team.status, 0, team.out);
    const after = gitignoreOf(workspace.project);
    assert.equal(after, `node_modules/  \r\n\r\n${[MARKER, ...OWN.cursor].join('\n')}\n\r\n# mine\r\ndist/`);
    assert.equal(readFileSync(join(workspace.project, '.vibeflow/.gitignore'), 'utf8'), VIBEFLOW_GITIGNORE);
    for (const args of [['--copilot', '--force'], ['--copilot']]) {
      const again = await cli(args);
      assert.equal(again.status, 0, again.out);
      assert.equal(gitignoreOf(workspace.project), after, `${args.join(' ')} wrote the block again`);
    }
    const last = await cli(['--cursor', '--team', '--force']);
    assert.equal(last.status, 0, last.out);
    assert.equal(gitignoreOf(workspace.project), 'node_modules/  \r\n\r\n\r\n# mine\r\ndist/');
  });
});

test('a --force reinstall of an installed edition whose block the user removed does not write it again, and the log says so', async () => {
  for (const edition of Object.keys(OWN)) {
    await withProject(async (workspace, cli) => {
      writeIn(workspace.project, '.gitignore', 'node_modules/\n');
      assert.equal((await cli([`--${edition}`])).status, 0);
      writeFileSync(join(workspace.project, '.gitignore'), 'node_modules/\n');
      const result = await cli([`--${edition}`, '--force']);
      assert.equal(result.status, 0, result.out);
      assert.equal(gitignoreOf(workspace.project), 'node_modules/\n');
      const line = result.out.split('\n').find((l) => l.includes('.gitignore'));
      assert.ok(line && /taken out/.test(line), `the log says the block stays out\n${result.out}`);
    });
  }
});

test('--help describes --team', async () => {
  const workspace = makeWorkspace();
  try {
    const result = await runCli(workspace, null, ['--help']);
    assert.equal(result.status, 0, result.out);
    const line = result.out.split('\n').find((l) => l.includes('--team'));
    assert.ok(line && /git/.test(line), result.out);
  } finally {
    workspace.cleanup();
  }
});

test('without a record, an install with files missing says it may be an older version or one that stopped part way, and what to run', async () => {
  await withProject(async (workspace, cli) => {
    writeIn(workspace.project, '.cursor/rules/vibeflow.mdc', 'from an older version\n');
    const result = await cli(['--cursor']);
    assert.equal(result.status, 1, result.out);
    assert.match(result.out, /older version/, result.out);
    assert.match(result.out, /stopped part way/, result.out);
    assert.match(result.out, /--cursor --force/, result.out);
  });
});

// --- what git sees ---

const BASE = ['index.md', 'conventions.md', 'decisions.md', 'patterns/api.md', 'hotfixes/2026-12-01-bug.md', 'loop/config.md'];
const PAPERS = ['prds/x.md', 'specs/x.md', 'prompt-packs/x.md', 'audits/x-audit.md', 'briefings/x.md', 'progress/x.md', 'reviews/x-pr-body.md', 'loop/x.ledger.md', 'loop/state/x.json'];

function git(workspace, ...args) {
  const result = spawnSync('git', args, { cwd: workspace.project, env: hermeticEnv(workspace.home), encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}

const statusOf = (workspace) => git(workspace, 'status', '--porcelain', '-uall').split('\n').filter(Boolean).map((line) => line.slice(3));

for (const edition of Object.keys(OWN)) {
  test(`--${edition} in a git repository with every paper made: with --team git sees the edition, AGENTS.md and the knowledge base, never a paper; alone, only AGENTS.md and .gitignore`, async () => {
    for (const team of [true, false]) {
      await withProject(async (workspace, cli) => {
        git(workspace, 'init', '-q');
        for (const path of [...BASE, ...PAPERS]) writeIn(workspace.project, `.vibeflow/${path}`, `${path}\n`);
        const result = await cli(team ? [`--${edition}`, '--team'] : [`--${edition}`]);
        assert.equal(result.status, 0, result.out);
        const seen = statusOf(workspace);
        if (!team) {
          assert.deepEqual(seen.sort(), ['.gitignore', 'AGENTS.md'], seen.join('\n'));
          return;
        }
        for (const path of PAPERS) assert.ok(!seen.includes(`.vibeflow/${path}`), `${path} is seen\n${seen.join('\n')}`);
        for (const path of ['AGENTS.md', '.vibeflow/.gitignore', '.vibeflow/install.json', ...BASE.map((p) => `.vibeflow/${p}`)]) {
          assert.ok(seen.includes(path), `${path} not seen\n${seen.join('\n')}`);
        }
        const editionFiles = seen.filter((path) => path.startsWith(`${EDITION_DIR[edition]}/`));
        assert.ok(editionFiles.length > 20, seen.join('\n'));
        assert.ok(editionFiles.some((path) => path.includes('/loop/')), 'the kit is seen');
        assert.deepEqual(seen.filter((path) => !path.startsWith(`${EDITION_DIR[edition]}/`) && !path.startsWith('.vibeflow/') && path !== 'AGENTS.md'), [], seen.join('\n'));
      });
    }
  });
}
