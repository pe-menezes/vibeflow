// What a run without --team does to the .gitignore block, read from the state of the install
// and the options the installer takes.
//
// "The user took the block, or a line of it, out" holds only for an edition recorded in
// .vibeflow/install.json (even under a pending marker: a --force reinstall of a recorded edition
// that stopped part way), which gets no line back, not even a line added after its first release;
// and for an install from before the record that is complete, which keeps today's rule (its
// `since` lines come back). An install that did not finish and has no record, or one with files
// missing, gets the block as a first install does. When .vibeflow/.gitignore is in the project and
// the block has no `.vibeflow/` line, the install writes only the edition's lines, so the knowledge
// base a team versions is not hidden from git by someone who installs another edition alone.
// A record counts only when the edition's files are in the project. A record with
// none of them is a first install (it installs without --force and writes the block); a record with
// part of them names how many are missing and asks for --force with exit 1, and what the user took
// out of the block stays out.
//
// The real CLI against a local server; every state is made from a real install of the edition.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { hermeticEnv } from './loop-helpers.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BASE_ENV = 'VIBEFLOW_BASE_URL';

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
// The lines each edition's block gained after its first release (GITIGNORE_UPDATES.since).
const SINCE = { copilot: ['.github/vibeflow/'], cursor: [], opencode: [] };
const BLOCK = Object.fromEntries(Object.entries(OWN).map(([edition, own]) => [edition, [MARKER, '.vibeflow/', ...own].join('\n') + '\n']));
const OTHER = { copilot: 'cursor', cursor: 'copilot', opencode: 'cursor' };
// A file of the edition other than its marker file, taken away for "files missing".
const SOME_FILE = { copilot: '.github/agents/vibeflow-architect.agent.md', cursor: '.cursor/rules/vibeflow-architect.mdc', opencode: '.opencode/agents/auditor.md' };
const EDITION_DIR = { copilot: '.github', cursor: '.cursor', opencode: '.opencode' };
const NAME = { copilot: 'Copilot', cursor: 'Cursor', opencode: 'OpenCode' };
// The first line of the pending marker, the one a person reads.
const PENDING = Object.fromEntries(Object.entries(NAME).map(([edition, name]) => [edition, `An install of Vibeflow for ${name} started here and has not finished. Run npx setup-vibeflow@latest --${edition} --force to finish it.\n`]));

async function startServer() {
  const server = createServer((req, res) => {
    server.requests += 1;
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
  server.requests = 0;
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { url: `http://127.0.0.1:${port}`, requests: () => server.requests, close: () => new Promise((resolve) => server.close(resolve)) };
}

function makeWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-state-'));
  const cli = join(root, 'cli');
  const fakeColors = join(cli, 'node_modules/picocolors');
  mkdirSync(fakeColors, { recursive: true });
  copyFileSync(join(ROOT, 'cli/index.js'), join(cli, 'index.js'));
  copyFileSync(join(ROOT, 'cli/package.json'), join(cli, 'package.json'));
  writeFileSync(join(fakeColors, 'package.json'), JSON.stringify({ name: 'picocolors', main: 'index.js' }));
  writeFileSync(join(fakeColors, 'index.js'), 'module.exports = new Proxy({}, { get: () => (s) => String(s) });\n');
  const home = join(root, 'home');
  mkdirSync(home);
  return { root, home, cliPath: join(cli, 'index.js'), cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

function runCli(workspace, project, server, args, denyWrites = null) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [workspace.cliPath, ...args], {
      cwd: project,
      env: hermeticEnv(workspace.home, { [BASE_ENV]: server ? server.url : undefined, NODE_OPTIONS: denyWrites ? failingWrites(workspace, denyWrites) : undefined }),
    });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 30_000);
    child.on('close', (status) => {
      clearTimeout(timer);
      resolve({ status, out });
    });
  });
}

// A module loaded before the CLI: a write to a path ending in one of `denyWrites` fails with
// EACCES, as a read-only file does, so the install stops at that write.
function failingWrites(workspace, denyWrites) {
  const file = join(workspace.root, 'deny-writes.mjs');
  writeFileSync(file, [
    "import fs from 'node:fs';",
    "import { syncBuiltinESMExports } from 'node:module';",
    `const denyWrites = ${JSON.stringify(denyWrites)};`,
    'const write = fs.writeFileSync;',
    'fs.writeFileSync = function (p, ...rest) {',
    "  if (denyWrites.some((end) => String(p).endsWith(end))) throw Object.assign(new Error(`EACCES: permission denied, open '${p}'`), { code: 'EACCES', path: String(p) });",
    '  return write.call(this, p, ...rest);',
    '};',
    'syncBuiltinESMExports();',
    '',
  ].join('\n'));
  return `--import=${pathToFileURL(file).href}`;
}

function writeIn(project, path, body) {
  mkdirSync(dirname(join(project, path)), { recursive: true });
  writeFileSync(join(project, path), body);
}

const gitignoreOf = (project) => readFileSync(join(project, '.gitignore'), 'utf8');

function snapshot(dir) {
  const files = {};
  const walk = (at) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      const full = join(at, entry.name);
      if (entry.isDirectory()) walk(full);
      else files[relative(dir, full)] = readFileSync(full).toString('base64');
    }
  };
  walk(dir);
  return files;
}

// --- the table: state of the install × what .gitignore holds → what .gitignore becomes ---

// The states, each made from a real install of the edition (`installed`, a project folder).
const STATES = {
  'first install': (project) => rmSync(project, { recursive: true, force: true }) || mkdirSync(project),
  'stopped before .gitignore, no record': (project, edition) => {
    rmSync(join(project, '.vibeflow/install.json'));
    writeIn(project, `.vibeflow/install.${edition}.pending`, 'started\n');
  },
  'stopped, with an earlier record': (project, edition) => writeIn(project, `.vibeflow/install.${edition}.pending`, 'started\n'),
  recorded: () => {},
  'older install, complete': (project) => rmSync(join(project, '.vibeflow/install.json')),
  'older install, files missing': (project, edition) => {
    rmSync(join(project, '.vibeflow/install.json'));
    rmSync(join(project, SOME_FILE[edition]));
  },
  // A record counts only with the edition's files there. With none of them (a
  // clone of a repository where only the record went to git, or files deleted and the entry kept),
  // it is a first install; with part of them, it is still a recorded install.
  'recorded, no file of the edition': (project, edition) => rmSync(join(project, EDITION_DIR[edition]), { recursive: true, force: true }),
  'recorded, part of the files': (project, edition) => rmSync(join(project, SOME_FILE[edition])),
  // A clone that carries the record and none of the files, whose first install stopped at a write
  // after the edition's files: the record and the files are there, and the pending marker says
  // the run that stopped was a first install, so the block is written as a first install does.
  'recorded, the pending marker of a first install': (project, edition) => writeIn(project, `.vibeflow/install.${edition}.pending`, `${PENDING[edition]}block: first\nmode: alone\n`),
};

const without = (block, lines) => block.split('\n').filter((line) => !lines.includes(line)).join('\n');
const CONTENTS = {
  'no block': (edition) => 'node_modules/\n',
  'whole block': (edition) => `node_modules/\n${BLOCK[edition]}`,
  'block without its since line': (edition) => `node_modules/\n${without(BLOCK[edition], SINCE[edition])}`,
  "only another edition's block": (edition) => `node_modules/\n${BLOCK[OTHER[edition]]}`,
};

// What .gitignore becomes: `same` (byte for byte), `block` (the whole block appended, as a first
// install writes it), `since` (the since lines the block lacks, added at its end: for Cursor and
// OpenCode, which have none, the file stays), `own` (the edition's lines added under the other
// edition's block, `.vibeflow/` being there already).
const RESULT = {
  same: (edition, input) => input,
  block: (edition, input) => `${input}${BLOCK[edition]}`,
  since: (edition, input) => (SINCE[edition].length ? `node_modules/\n${BLOCK[edition]}` : input),
  own: (edition, input) => `${input}${OWN[edition].join('\n')}\n`,
};

//                                          no block  whole   no since  other's block
const TABLE = {
  'first install':                         ['block', 'same', 'since', 'own'],
  'stopped before .gitignore, no record':  ['block', 'same', 'since', 'own'],
  'stopped, with an earlier record':       ['same', 'same', 'same', 'same'],
  recorded:                                ['same', 'same', 'same', 'same'],
  'older install, complete':               ['same', 'same', 'since', 'same'],
  'older install, files missing':          ['block', 'same', 'since', 'own'],
  'recorded, no file of the edition':      ['block', 'same', 'since', 'own'],
  'recorded, part of the files':           ['same', 'same', 'same', 'same'],
  'recorded, the pending marker of a first install': ['block', 'same', 'since', 'own'],
};

for (const edition of Object.keys(OWN)) {
  test(`--${edition} --force, alone: what .gitignore becomes for each state of the install and each content of .gitignore`, async () => {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      const installed = join(workspace.root, 'installed');
      mkdirSync(installed);
      const first = await runCli(workspace, installed, server, [`--${edition}`]);
      assert.equal(first.status, 0, first.out);
      const wrong = [];
      let n = 0;
      for (const [state, make] of Object.entries(STATES)) {
        for (const [index, [content, input]] of Object.entries(CONTENTS).entries()) {
          n += 1;
          const project = join(workspace.root, `case-${n}`);
          cpSync(installed, project, { recursive: true });
          make(project, edition);
          writeFileSync(join(project, '.gitignore'), input(edition));
          const result = await runCli(workspace, project, server, [`--${edition}`, '--force']);
          assert.equal(result.status, 0, `${state} / ${content}\n${result.out}`);
          const expected = RESULT[TABLE[state][index]](edition, input(edition));
          const got = gitignoreOf(project);
          if (got !== expected) wrong.push(`${state} / ${content}: expected ${TABLE[state][index]}\n${JSON.stringify(expected)}\ngot\n${JSON.stringify(got)}`);
          assert.ok(existsSync(join(project, '.vibeflow/install.json')) && !existsSync(join(project, `.vibeflow/install.${edition}.pending`)), `${state} / ${content}: the install is recorded and finished`);
          rmSync(project, { recursive: true, force: true });
        }
      }
      assert.equal(n, 36);
      assert.deepEqual(wrong, []);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  });
}

// --- .vibeflow/.gitignore in the project, no `.vibeflow/` in the block ---

function git(workspace, project, ...args) {
  const result = spawnSync('git', args, { cwd: project, env: hermeticEnv(workspace.home), encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}

const VIBEFLOW_GITIGNORE = [
  '# Vibeflow: the knowledge base is versioned; the papers of one feature are not.',
  '/*', '!/.gitignore', '!/index.md', '!/conventions.md', '!/decisions.md', '!/rules.md', '!/patterns/', '!/hotfixes/', '!/loop/', '/loop/*', '!/loop/config.md', '!/install.json', '',
].join('\n');

async function withProject(run) {
  const server = await startServer();
  const workspace = makeWorkspace();
  const project = join(workspace.root, 'project');
  mkdirSync(project);
  try {
    await run(project, (args) => runCli(workspace, project, server, args), workspace, server);
  } finally {
    workspace.cleanup();
    await server.close();
  }
}

for (const edition of Object.keys(OWN)) {
  test(`--${edition} alone with a .vibeflow/.gitignore in the project writes only the ${edition} lines, git still sees the knowledge base, and the closing line says so`, async () => {
    await withProject(async (project, cli, workspace) => {
      git(workspace, project, 'init', '-q');
      writeIn(project, '.vibeflow/.gitignore', VIBEFLOW_GITIGNORE);
      writeIn(project, '.vibeflow/index.md', 'base\n');
      writeIn(project, '.vibeflow/specs/x.md', 'paper\n');
      writeIn(project, '.gitignore', 'node_modules/\n');
      const result = await cli([`--${edition}`]);
      assert.equal(result.status, 0, result.out);
      assert.equal(gitignoreOf(project), `node_modules/\n${[MARKER, ...OWN[edition]].join('\n')}\n`);
      assert.equal(readFileSync(join(project, '.vibeflow/.gitignore'), 'utf8'), VIBEFLOW_GITIGNORE);
      const seen = git(workspace, project, 'status', '--porcelain', '-uall').split('\n').filter(Boolean).map((line) => line.slice(3));
      assert.ok(seen.includes('.vibeflow/index.md'), seen.join('\n'));
      assert.ok(!seen.includes('.vibeflow/specs/x.md'), seen.join('\n'));
      assert.deepEqual(seen.filter((path) => path.startsWith(`${EDITION_DIR[edition]}/`)), [], seen.join('\n'));
      const mode = result.out.split('\n').find((line) => line.includes('Mode: alone'));
      assert.ok(mode && mode.includes('.vibeflow/.gitignore') && !mode.includes('keeps Vibeflow out of git'), result.out);
    });
  });
}

test('Copilot with --team, then Cursor alone: the Cursor block has no .vibeflow/ line, so a new file of the knowledge base stays visible to git', async () => {
  await withProject(async (project, cli, workspace) => {
    git(workspace, project, 'init', '-q');
    assert.equal((await cli(['--copilot', '--team'])).status, 0);
    const result = await cli(['--cursor']);
    assert.equal(result.status, 0, result.out);
    assert.equal(gitignoreOf(project), `${[MARKER, ...OWN.cursor].join('\n')}\n`);
    writeIn(project, '.vibeflow/patterns/new.md', 'new\n');
    assert.equal(spawnSync('git', ['check-ignore', '-q', '.vibeflow/patterns/new.md'], { cwd: project, env: hermeticEnv(workspace.home) }).status, 1);
  });
});

test('a block that has the .vibeflow/ line keeps it with a .vibeflow/.gitignore in the project, and the closing line is today\'s', async () => {
  await withProject(async (project, cli) => {
    assert.equal((await cli(['--copilot'])).status, 0);
    writeIn(project, '.vibeflow/.gitignore', 'mine\n');
    const result = await cli(['--cursor']);
    assert.equal(result.status, 0, result.out);
    assert.equal(gitignoreOf(project), `${BLOCK.copilot}${OWN.cursor.join('\n')}\n`);
    assert.match(result.out, /Mode: alone\. The \.gitignore block keeps Vibeflow out of git/, result.out);
  });
});

// --- --team without --force over an install, and options the installer does not know ---

test('--team without --force over an install says the team mode was not applied and names --team --force, exit 0, nothing written', async () => {
  for (const older of [false, true]) {
    await withProject(async (project, cli) => {
      assert.equal((await cli(['--cursor'])).status, 0);
      if (older) rmSync(join(project, '.vibeflow/install.json'));
      const before = snapshot(project);
      const result = await cli(['--cursor', '--team']);
      assert.equal(result.status, 0, result.out);
      assert.match(result.out, /--team was not applied/, result.out);
      assert.match(result.out, /npx setup-vibeflow@latest --cursor --team --force/, result.out);
      assert.deepEqual(snapshot(project), before);
    });
  }
});

test('an option the installer does not know exits 1, asks nothing of the network, writes nothing, and names it and the options there are', async () => {
  for (const args of [['--cursor', '--tema'], ['--tema'], ['--claude', '--forse'], ['-x', '--help']]) {
    await withProject(async (project, cli, workspace, server) => {
      const result = await cli(args);
      assert.equal(result.status, 1, `${args.join(' ')}\n${result.out}`);
      const bad = args.find((arg) => !['--cursor', '--claude', '--help'].includes(arg));
      assert.ok(result.out.includes(bad), result.out);
      for (const option of ['--copilot', '--cursor', '--opencode', '--codex', '--claude', '--claude-code', '--force', '--team', '--help', '-h']) {
        assert.ok(result.out.includes(option), `${option} is not named\n${result.out}`);
      }
      assert.equal(server.requests(), 0);
      assert.deepEqual(readdirSync(project), []);
    });
  }
});

test('every option the installer took before is still taken', async () => {
  await withProject(async (project, cli) => {
    for (const args of [['--help'], ['-h'], ['--claude'], ['--claude-code'], ['--codex'], ['--claude', '--force'], ['--claude', '--team']]) {
      const result = await cli(args);
      assert.equal(result.status, 0, `${args.join(' ')}\n${result.out}`);
      assert.ok(!/not an option|unknown option/i.test(result.out), result.out);
    }
    for (const edition of ['--copilot', '--cursor', '--opencode']) {
      const result = await cli([edition, '--force', '--team']);
      assert.equal(result.status, 0, `${edition}\n${result.out}`);
    }
    assert.ok(existsSync(join(project, '.vibeflow/.gitignore')));
    for (const edition of Object.keys(NAME)) assert.ok(JSON.parse(readFileSync(join(project, '.vibeflow/install.json'), 'utf8'))[edition], edition);
  });
});

// --- a record without the edition's files ---

// Commits need an identity, and the CI machine has none.
const GIT_ID = ['-c', 'user.name=Vibeflow Test', '-c', 'user.email=vibeflow-test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main'];
const gitAs = (workspace, cwd, ...args) => git(workspace, cwd, ...GIT_ID, ...args);
const under = (snap, dir) => Object.fromEntries(Object.entries(snap).filter(([path]) => path.startsWith(`${dir}${sep}`)));

for (const edition of Object.keys(OWN)) {
  test(`clone: someone installs ${edition} alone over a .vibeflow/.gitignore and commits; a teammate clones, runs --${edition} without --force, and gets every file with git seeing none of them`, async () => {
    await withProject(async (project, cli, workspace, server) => {
      gitAs(workspace, project, 'init', '-q');
      writeIn(project, '.vibeflow/.gitignore', VIBEFLOW_GITIGNORE);
      writeIn(project, '.vibeflow/index.md', 'base\n');
      writeIn(project, '.gitignore', 'node_modules/\n');
      const first = await cli([`--${edition}`]);
      assert.equal(first.status, 0, first.out);
      gitAs(workspace, project, 'add', '-A');
      gitAs(workspace, project, 'commit', '-q', '-m', 'vibeflow alone');
      const tracked = git(workspace, project, 'ls-files').split('\n').filter(Boolean);
      assert.ok(tracked.includes('.vibeflow/install.json'), tracked.join('\n'));
      assert.deepEqual(tracked.filter((path) => path.startsWith(`${EDITION_DIR[edition]}/`)), []);

      const clone = join(workspace.root, 'clone');
      gitAs(workspace, workspace.root, 'clone', '-q', project, clone);
      assert.ok(!existsSync(join(clone, EDITION_DIR[edition])));
      const result = await runCli(workspace, clone, server, [`--${edition}`]);
      assert.equal(result.status, 0, result.out);
      assert.ok(!/already installed/.test(result.out), result.out);
      assert.deepEqual(under(snapshot(clone), EDITION_DIR[edition]), under(snapshot(project), EDITION_DIR[edition]), 'the clone has every file of the edition');
      assert.equal(git(workspace, clone, 'status', '--porcelain', '-uall'), '', result.out);
    });
  });
}

test('a record with none of the edition\'s files, the block taken out too, installs without --force and writes the block, in each edition', async () => {
  for (const edition of Object.keys(OWN)) {
    await withProject(async (project, cli) => {
      assert.equal((await cli([`--${edition}`])).status, 0);
      const installed = under(snapshot(project), EDITION_DIR[edition]);
      rmSync(join(project, EDITION_DIR[edition]), { recursive: true, force: true });
      writeFileSync(join(project, '.gitignore'), 'node_modules/\n');
      const result = await cli([`--${edition}`]);
      assert.equal(result.status, 0, `${edition}\n${result.out}`);
      assert.ok(!/already installed/.test(result.out), result.out);
      assert.deepEqual(under(snapshot(project), EDITION_DIR[edition]), installed, edition);
      assert.equal(gitignoreOf(project), `node_modules/\n${BLOCK[edition]}`, edition);
    });
  }
});

test('a record with part of the edition\'s files says how many are missing and asks for --force, exit 1, nothing asked or written; --force keeps out what the user took out', async () => {
  const TOTAL = { copilot: 12, cursor: 12, opencode: 23 };
  for (const edition of Object.keys(OWN)) {
    await withProject(async (project, cli, workspace, server) => {
      assert.equal((await cli([`--${edition}`])).status, 0);
      rmSync(join(project, SOME_FILE[edition]));
      writeFileSync(join(project, '.gitignore'), 'node_modules/\n');
      const before = snapshot(project);
      const asked = server.requests();
      const result = await cli([`--${edition}`]);
      assert.equal(result.status, 1, `${edition}\n${result.out}`);
      assert.match(result.out, new RegExp(`1 of ${TOTAL[edition]} files of the ${NAME[edition]} edition are missing`), result.out);
      assert.match(result.out, new RegExp(`npx setup-vibeflow@latest --${edition} --force`), result.out);
      assert.ok(!/already installed/.test(result.out), result.out);
      assert.equal(server.requests(), asked, 'the network was asked');
      assert.deepEqual(snapshot(project), before);
      const forced = await cli([`--${edition}`, '--force']);
      assert.equal(forced.status, 0, forced.out);
      assert.ok(existsSync(join(project, SOME_FILE[edition])));
      assert.equal(gitignoreOf(project), 'node_modules/\n', forced.out);
    });
  }
});

// --- `--` alone, which npx passes on ---

test('a lone -- (npx passes it on) is taken and ignored, as CLI 0.18.1 did; an option after it still counts', async () => {
  await withProject(async (project, cli, workspace, server) => {
    const result = await cli(['--', '--cursor', '--force']);
    assert.equal(result.status, 0, result.out);
    assert.ok(existsSync(join(project, '.cursor/rules/vibeflow.mdc')), result.out);
    for (const args of [['--cursor', '--'], ['--', '--claude'], ['--codex', '--']]) {
      const again = await cli(args);
      assert.equal(again.status, 0, `${args.join(' ')}\n${again.out}`);
      assert.ok(!/not an option/i.test(again.out), again.out);
    }
    const alone = await cli(['--']);
    assert.equal(alone.status, 1, alone.out);
    assert.match(alone.out, /Usage:/, alone.out);
    for (const args of [['--cursor', '---'], ['--cursor', '--=x']]) {
      const asked = server.requests();
      const bad = await cli(args);
      assert.equal(bad.status, 1, `${args.join(' ')}\n${bad.out}`);
      assert.ok(bad.out.includes(args[1]), bad.out);
      assert.equal(server.requests(), asked);
    }
  });
});

// --- the pending marker: what the run that stopped decided ---

// A run that starts writing puts in the pending marker what it decided: the state of the block
// (`block: first`, or `recorded` / `unrecorded` for an install whose block the user may have
// changed) and the mode asked (`mode: team` or `mode: alone`). The run that finishes a stopped
// install takes the state of the block from there, and writes the same state again if it stops
// too; its mode is the one asked in it. A marker without those lines (empty, cut, written by
// hand, or with CRLF line ends) is read from the signals, as before.

const pendingOf = (edition) => `.vibeflow/install.${edition}.pending`;

// What a clone keeps when only `.vibeflow/` and .gitignore went to git: the record, no file of the
// edition, no AGENTS.md, and the .gitignore without the block.
async function cloneWithRecord(project, cli, edition) {
  assert.equal((await cli([`--${edition}`])).status, 0);
  rmSync(join(project, EDITION_DIR[edition]), { recursive: true, force: true });
  rmSync(join(project, 'AGENTS.md'), { force: true });
  writeFileSync(join(project, '.gitignore'), 'node_modules/\n');
}

test('clone with the record: a first install that stops at a write, and the --force that finishes it writes the block, git seeing nothing of the edition, in each edition', async () => {
  for (const edition of Object.keys(OWN)) {
    for (const stopAt of [SOME_FILE[edition], 'AGENTS.md']) {
      await withProject(async (project, cli, workspace, server) => {
        await cloneWithRecord(project, cli, edition);
        const stopped = await runCli(workspace, project, server, [`--${edition}`], [stopAt]);
        assert.equal(stopped.status, 1, `${edition} / ${stopAt}\n${stopped.out}`);
        const forced = await cli([`--${edition}`, '--force']);
        assert.equal(forced.status, 0, forced.out);
        assert.ok(!/taken out/.test(forced.out), `${edition} / ${stopAt}\n${forced.out}`);
        assert.equal(gitignoreOf(project), `node_modules/\n${BLOCK[edition]}`, `${edition} / ${stopAt}\n${forced.out}`);
        git(workspace, project, 'init', '-q');
        const seen = git(workspace, project, 'status', '--porcelain', '-uall').split('\n').filter(Boolean).map((line) => line.slice(3));
        assert.deepEqual(seen.filter((path) => path.startsWith(`${EDITION_DIR[edition]}/`) || path.startsWith('.vibeflow/')), [], `${edition} / ${stopAt}`);
      });
    }
  }
});

test('a --force that finishes a stopped install and stops too keeps what the first run decided, and a third run that reaches the end follows it', async () => {
  for (const edition of Object.keys(OWN)) {
    // The clone's first install: the block is written in the end.
    await withProject(async (project, cli, workspace, server) => {
      await cloneWithRecord(project, cli, edition);
      assert.equal((await runCli(workspace, project, server, [`--${edition}`], [SOME_FILE[edition]])).status, 1);
      assert.equal((await runCli(workspace, project, server, [`--${edition}`, '--force'], ['AGENTS.md'])).status, 1);
      const third = await cli([`--${edition}`, '--force']);
      assert.equal(third.status, 0, third.out);
      assert.equal(gitignoreOf(project), `node_modules/\n${BLOCK[edition]}`, `${edition}\n${third.out}`);
    });
    // A recorded install whose block the user took out: it stays out through both stops.
    await withProject(async (project, cli, workspace, server) => {
      assert.equal((await cli([`--${edition}`])).status, 0);
      writeFileSync(join(project, '.gitignore'), 'node_modules/\n');
      assert.equal((await runCli(workspace, project, server, [`--${edition}`, '--force'], ['AGENTS.md'])).status, 1);
      assert.equal((await runCli(workspace, project, server, [`--${edition}`, '--force'], ['.vibeflow/install.json'])).status, 1);
      const third = await cli([`--${edition}`, '--force']);
      assert.equal(third.status, 0, third.out);
      assert.equal(gitignoreOf(project), 'node_modules/\n', `${edition}\n${third.out}`);
    });
  }
});

test('--team that stops: the next run names the whole command with --team, and following it finishes in team mode; a run that stopped alone names it without --team', async () => {
  await withProject(async (project, cli, workspace, server) => {
    writeIn(project, '.gitignore', 'node_modules/\n');
    assert.equal((await runCli(workspace, project, server, ['--cursor', '--team'], ['AGENTS.md'])).status, 1);
    const again = await cli(['--cursor']);
    assert.equal(again.status, 1, again.out);
    assert.ok(again.out.includes('Run npx setup-vibeflow@latest --cursor --team --force to finish it.'), again.out);
    const finished = await cli(['--cursor', '--team', '--force']);
    assert.equal(finished.status, 0, finished.out);
    assert.match(finished.out, /Mode: team/, finished.out);
    assert.equal(gitignoreOf(project), 'node_modules/\n');
    assert.ok(existsSync(join(project, '.vibeflow/.gitignore')));
  });
  await withProject(async (project, cli, workspace, server) => {
    assert.equal((await runCli(workspace, project, server, ['--copilot'], ['AGENTS.md'])).status, 1);
    const again = await cli(['--copilot']);
    assert.equal(again.status, 1, again.out);
    assert.ok(again.out.includes('Run npx setup-vibeflow@latest --copilot --force to finish it.'), again.out);
    assert.ok(!again.out.includes('--team'), again.out);
    const asked = await cli(['--copilot', '--team']);
    assert.equal(asked.status, 1, asked.out);
    assert.ok(asked.out.includes('Run npx setup-vibeflow@latest --copilot --team --force to finish it.'), asked.out);
  });
});

test('the two messages for files missing repeat --team when it was asked, exit 1, nothing written', async () => {
  for (const edition of Object.keys(OWN)) {
    await withProject(async (project, cli) => {
      assert.equal((await cli([`--${edition}`])).status, 0);
      rmSync(join(project, SOME_FILE[edition]));
      const before = snapshot(project);
      const recorded = await cli([`--${edition}`, '--team']);
      assert.equal(recorded.status, 1, recorded.out);
      assert.ok(recorded.out.includes(`Run npx setup-vibeflow@latest --${edition} --team --force to bring them back.`), recorded.out);
      rmSync(join(project, '.vibeflow/install.json'));
      const unrecorded = await cli([`--${edition}`, '--team']);
      assert.equal(unrecorded.status, 1, unrecorded.out);
      assert.ok(unrecorded.out.includes(`Run npx setup-vibeflow@latest --${edition} --team --force to bring it up to date.`), unrecorded.out);
      const plain = await cli([`--${edition}`]);
      assert.ok(plain.out.includes(`Run npx setup-vibeflow@latest --${edition} --force to bring it up to date.`), plain.out);
      delete before[join('.vibeflow', 'install.json')];
      assert.deepEqual(snapshot(project), before);
    });
  }
});

test('a pending marker that is empty, cut in the middle of a line, or with CRLF line ends is read from the signals, as before', async () => {
  for (const edition of Object.keys(OWN)) {
    const real = `${PENDING[edition]}block: first\nmode: alone\n`;
    for (const [name, body] of [['empty', ''], ['cut', real.slice(0, real.indexOf('block: first') + 'block: fi'.length)], ['CRLF', real.replace(/\n/g, '\r\n')]]) {
      await withProject(async (project, cli) => {
        // A clone's first install stopped after the edition's files: by the signals, the record
        // and the files make a recorded edition, so the block is not written.
        assert.equal((await cli([`--${edition}`])).status, 0);
        writeFileSync(join(project, '.gitignore'), 'node_modules/\n');
        writeIn(project, pendingOf(edition), body);
        const forced = await cli([`--${edition}`, '--force']);
        assert.equal(forced.status, 0, forced.out);
        assert.equal(gitignoreOf(project), 'node_modules/\n', `${edition} / ${name}\n${forced.out}`);
      });
    }
  }
});

test('a strange line in the pending marker becomes no option, path or command: the message names only the command of the edition', async () => {
  const strange = [
    'mode: team --force', 'mode: Team', ' mode: team', 'mode: team;rm -rf .', '--team', 'block: ../../outside',
    'block: first $(touch pwned)', 'block: `touch pwned`', '--force', 'mode:team',
  ].join('\n');
  await withProject(async (project, cli) => {
    writeIn(project, '.gitignore', 'node_modules/\n');
    writeIn(project, pendingOf('cursor'), `${PENDING.cursor}${strange}\n`);
    const again = await cli(['--cursor']);
    assert.equal(again.status, 1, again.out);
    assert.ok(again.out.includes('Run npx setup-vibeflow@latest --cursor --force to finish it.'), again.out);
    assert.ok(!/--team|pwned|outside|rm -rf/.test(again.out), again.out);
    const forced = await cli(['--cursor', '--force']);
    assert.equal(forced.status, 0, forced.out);
    assert.match(forced.out, /Mode: alone/, forced.out);
    assert.equal(gitignoreOf(project), `node_modules/\n${BLOCK.cursor}`, forced.out);
    assert.ok(!existsSync(join(project, 'pwned')) && !existsSync(join(project, '..', 'outside')));
  });
});
