// Behavior probes from an independent reaudit of the installer's .gitignore decision (interface
// C3, third amendment): what a run without --team writes to .gitignore, read from the state of the
// install, with every state made by a real install that really stopped at a write; the knowledge
// base a team versions, seen by git in a clone after someone installs another edition alone; and
// the options the installer takes. Each case states, as comments, the contract it protects, the
// plausible regression that breaks it, and why the implementer's tests did not catch it. A case
// marked `todo` asserts what a known open gap asks for: it runs and prints without failing the suite.
// No internet: a local node:http server serves this repository as VIBEFLOW_BASE_URL. Real git runs
// in temporary folders, with every inherited GIT_* variable dropped and an identity of its own for
// the commits.
// Run with: node --test test/*.test.mjs test/audit/*.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { hermeticEnv } from '../loop-helpers.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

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
const SINCE = { copilot: ['.github/vibeflow/'], cursor: [], opencode: [] };
const BLOCK = Object.fromEntries(Object.entries(OWN).map(([edition, own]) => [edition, [MARKER, '.vibeflow/', ...own].join('\n') + '\n']));
const OTHER = { copilot: 'cursor', cursor: 'opencode', opencode: 'copilot' };
const EDITION_DIR = { copilot: '.github', cursor: '.cursor', opencode: '.opencode' };
const EDITIONS = Object.keys(OWN);
// A file of the edition that is not the first one written, for "stopped at a file" and "files missing".
const SOME_FILE = { copilot: '.github/agents/vibeflow-architect.agent.md', cursor: '.cursor/rules/vibeflow-architect.mdc', opencode: '.opencode/agents/auditor.md' };
const BASE = ['index.md', 'conventions.md', 'patterns/api.md', 'install.json'];
const PAPERS = ['prds/x.md', 'specs/x.md', 'audits/x-audit.md', 'reviews/x.diff'];
const C3 = [
  '# Vibeflow: the knowledge base is versioned; the papers of one feature are not.',
  '/*', '!/.gitignore', '!/index.md', '!/conventions.md', '!/decisions.md', '!/patterns/', '!/hotfixes/', '!/loop/', '/loop/*', '!/loop/config.md', '!/install.json', '',
].join('\n');

// ---- a server, a scratch CLI, a run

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
  const sockets = new Set();
  server.on('connection', (socket) => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests: () => server.requests,
    close: () => new Promise((resolve) => { for (const socket of sockets) socket.destroy(); server.close(resolve); }),
  };
}

function makeWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-probe-state-'));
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

// A module loaded before the CLI: writeFileSync to a path ending in one of `denyWrites` fails with
// EACCES, as a read-only file or folder does.
function preload(workspace, denyWrites) {
  const file = join(workspace.root, 'preload.mjs');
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
  return { NODE_OPTIONS: `--import=${pathToFileURL(file).href}` };
}

function runCli(workspace, server, project, args, denyWrites = null) {
  return new Promise((resolve) => {
    const extra = { VIBEFLOW_BASE_URL: server.url, ...(denyWrites ? preload(workspace, denyWrites) : { NODE_OPTIONS: undefined }) };
    const child = spawn(process.execPath, [workspace.cliPath, ...args], { cwd: project, env: hermeticEnv(workspace.home, extra) });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 60_000);
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, out }); });
  });
}

async function withWorkspace(run) {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    await run(workspace, (project, args, denyWrites) => runCli(workspace, server, project, args, denyWrites), server);
  } finally {
    workspace.cleanup();
    await server.close();
  }
}

function writeIn(project, path, body) {
  mkdirSync(dirname(join(project, path)), { recursive: true });
  writeFileSync(join(project, path), body);
}

const GIT_ID = ['-c', 'user.name=Vibeflow Audit Probe', '-c', 'user.email=audit-probe@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main'];
function git(workspace, cwd, ...args) {
  const result = spawnSync('git', [...GIT_ID, ...args], { cwd, env: hermeticEnv(workspace.home), encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}
// what `git status --porcelain -uall` lists: every path git would let `git add -A` take
const seenBy = (workspace, project) => git(workspace, project, 'status', '--porcelain', '-uall').split('\n').filter(Boolean).map((line) => line.slice(3));
const gitignoreOf = (project) => (existsSync(join(project, '.gitignore')) ? readFileSync(join(project, '.gitignore'), 'utf8') : null);

function snapshot(dir) {
  const out = {};
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      const key = relative(dir, full).split(sep).join('/');
      if (entry.isDirectory()) { out[key] = 'dir'; visit(full); } else out[key] = readFileSync(full).toString('base64');
    }
  };
  visit(dir);
  return out;
}

// ---- the matrix: state of the install × what .gitignore holds → what --force makes of it

// Every state comes from real runs of the CLI: the stopped ones from an install whose write of the
// named file failed (exit 1, pending marker left), the older ones from a finished install whose
// record was deleted, as an installer before the record (CLI 0.18.1) leaves it.
// `kind` says what the third amendment makes of the state: `first` (the block as a first install
// writes it), `recorded` (no line back at all), `older` (today's rule: no first-release line back,
// the `since` lines that are missing come back).
const STATES = [
  { name: 'first install', kind: 'first', make: async () => {} },
  { name: 'stopped at a file of the edition, no record', kind: 'first', make: async (cli, project, edition) => assert.equal((await cli(project, [`--${edition}`], [SOME_FILE[edition]])).status, 1) },
  { name: 'stopped at AGENTS.md (before .gitignore), no record', kind: 'first', make: async (cli, project, edition) => assert.equal((await cli(project, [`--${edition}`], ['AGENTS.md'])).status, 1) },
  { name: 'stopped at install.json (after .gitignore), no record', kind: 'first', make: async (cli, project, edition) => assert.equal((await cli(project, [`--${edition}`], ['.vibeflow/install.json'])).status, 1) },
  { name: 'a --force reinstall stopped at AGENTS.md, with an earlier record', kind: 'recorded', make: async (cli, project, edition) => {
    assert.equal((await cli(project, [`--${edition}`])).status, 0);
    assert.equal((await cli(project, [`--${edition}`, '--force'], ['AGENTS.md'])).status, 1);
  } },
  { name: 'recorded', kind: 'recorded', make: async (cli, project, edition) => assert.equal((await cli(project, [`--${edition}`])).status, 0) },
  { name: 'older install, complete', kind: 'older', make: async (cli, project, edition) => {
    assert.equal((await cli(project, [`--${edition}`])).status, 0);
    rmSync(join(project, '.vibeflow/install.json'));
  } },
  { name: 'older install, a file missing', kind: 'first', make: async (cli, project, edition) => {
    assert.equal((await cli(project, [`--${edition}`])).status, 0);
    rmSync(join(project, '.vibeflow/install.json'));
    rmSync(join(project, SOME_FILE[edition]));
  } },
];

const without = (block, lines) => block.split('\n').filter((line) => !lines.includes(line)).join('\n');
// What .gitignore holds right before the --force run (null: no .gitignore).
const CONTENTS = {
  absent: () => null,
  empty: () => '',
  'no block': () => 'node_modules/\n',
  'whole block': (edition) => `node_modules/\n${BLOCK[edition]}`,
  'block without its since line': (edition) => `node_modules/\n${without(BLOCK[edition], SINCE[edition])}`,
  "only another edition's block": (edition) => `node_modules/\n${BLOCK[OTHER[edition]]}`,
  // the user's own lines glued into the block: one under the marker line, one right after the last path
  "the user's lines glued into the block": (edition) => `node_modules/\n${BLOCK[edition].replace(`${MARKER}\n`, `${MARKER}\nsecrets.txt\n`)}dist/\n`,
};

// The oracle, written from the amendment, not from the code.
function expected(kind, content, edition, input) {
  const appended = `${input || ''}${BLOCK[edition]}`;
  const withSince = SINCE[edition].length ? `node_modules/\n${BLOCK[edition]}` : input;
  if (kind === 'first') {
    return {
      absent: appended,
      empty: appended,
      'no block': appended,
      'whole block': input,
      'block without its since line': withSince,
      "only another edition's block": `${input}${OWN[edition].join('\n')}\n`,
      "the user's lines glued into the block": input,
    }[content];
  }
  if (kind === 'recorded') return input;
  return content === 'block without its since line' ? withSince : input;
}

// Contract: interface C3, third amendment, items 1 and 2, alone (no --team): an install that did
// not finish and has no record, or one with files missing, gets the block as a first install does,
// and git then sees nothing of the edition and nothing of .vibeflow/; a recorded edition (even one
// whose --force reinstall stopped part way) gets no line back, not even its `since` line; a
// complete install from before the record keeps today's rule. Every state comes from a real run.
// Breaks when: the state is read from one signal only (the marker file of the edition, as in
// bd191f2, or the pending marker over the record), or the record stops counting under a pending
// marker, or `recorded` is dropped so a recorded Copilot gets `.github/vibeflow/` back.
// Not covered by: test/cli-install-state.test.mjs makes the stopped states by planting a pending
// marker over a finished install (every file there, the .gitignore never reached by a real stop),
// has no absent or empty .gitignore and no user line glued into the block, and asks git nothing.
for (const edition of EDITIONS) {
  test(`alone: --${edition} --force over each state of a real install × each content of .gitignore gives what the third amendment says, and git sees nothing of a first-install state`, { timeout: 600_000 }, async () => {
    await withWorkspace(async (workspace, cli) => {
      const wrong = [];
      let n = 0;
      for (const state of STATES) {
        const base = join(workspace.root, `state-${n}`);
        mkdirSync(base);
        writeIn(base, '.gitignore', 'node_modules/\n');
        await state.make(cli, base, edition);
        for (const [content, input] of Object.entries(CONTENTS)) {
          n += 1;
          const project = join(workspace.root, `case-${n}`);
          cpSync(base, project, { recursive: true });
          const body = input(edition);
          if (body === null) rmSync(join(project, '.gitignore'), { force: true });
          else writeFileSync(join(project, '.gitignore'), body);
          const result = await cli(project, [`--${edition}`, '--force']);
          const label = `${state.name} / ${content}`;
          assert.equal(result.status, 0, `${label}\n${result.out}`);
          assert.ok(!existsSync(join(project, `.vibeflow/install.${edition}.pending`)), `${label}: the pending marker is left`);
          assert.ok(JSON.parse(readFileSync(join(project, '.vibeflow/install.json'), 'utf8'))[edition], `${label}: not recorded`);
          const want = expected(state.kind, content, edition, body);
          const got = gitignoreOf(project);
          if (got !== want) wrong.push(`${label} (${state.kind}): expected ${JSON.stringify(want)}\n  got ${JSON.stringify(got)}`);
          if (state.kind === 'first') {
            git(workspace, project, 'init', '-q');
            for (const path of [...BASE, ...PAPERS]) if (!existsSync(join(project, '.vibeflow', path))) writeIn(project, `.vibeflow/${path}`, `${path}\n`);
            const seen = seenBy(workspace, project).filter((path) => path.startsWith('.vibeflow/') || path.startsWith(`${EDITION_DIR[edition]}/`));
            if (seen.length) wrong.push(`${label}: git sees ${seen.join(', ')}`);
          }
          rmSync(project, { recursive: true, force: true });
        }
      }
      assert.equal(n, STATES.length * Object.keys(CONTENTS).length);
      assert.deepEqual(wrong, []);
    });
  });
}

// ---- a record that is not this checkout's

// Contract: interface C3, third amendment, item 1: "a pessoa tirou o bloco" holds for an install
// that is there; one whose files are all missing gets the block as a first install does. The
// record alone does not say the edition is installed here: in team mode .vibeflow/install.json is
// versioned (C3 text, `!/install.json`), so a clone carries the entry of an edition another person
// installed alone, and docs/install.md tells whoever removes an edition to delete files, block and
// entry, so a run that forgets the entry leaves it behind. In both, --force without --team must
// keep the edition and .vibeflow/ out of git, as da027e1 did (its marker-file test wrote the block).
// Breaks when: blockState reads a record as installed whatever files are there, which is the code
// of 6369ae6 (blockState, `if (recorded) return 'recorded'`).
// Not covered by: test/cli-install-state.test.mjs makes every recorded state from a finished
// install in the same folder, so the files are always there.
for (const edition of EDITIONS) {
  test(`alone: --${edition} --force with a record of the edition and none of its files writes the block, and git sees nothing of the edition or of .vibeflow/`, { todo: 'blockState returns recorded for an entry in install.json whatever files are there, so no block is written and every file of the edition, and .vibeflow/, is seen by git' }, async () => {
    await withWorkspace(async (workspace, cli) => {
      const project = join(workspace.root, 'project');
      mkdirSync(project);
      git(workspace, project, 'init', '-q');
      assert.equal((await cli(project, [`--${edition}`])).status, 0);
      rmSync(join(project, EDITION_DIR[edition]), { recursive: true, force: true });
      writeFileSync(join(project, '.gitignore'), 'node_modules/\n');
      for (const path of PAPERS) writeIn(project, `.vibeflow/${path}`, `${path}\n`);
      const forced = await cli(project, [`--${edition}`, '--force']);
      assert.equal(forced.status, 0, forced.out);
      assert.equal(gitignoreOf(project), `node_modules/\n${BLOCK[edition]}`, forced.out);
      assert.deepEqual(seenBy(workspace, project).filter((path) => path.startsWith('.vibeflow/') || path.startsWith(`${EDITION_DIR[edition]}/`)), []);
    });
  });
}

// Contract: the same, through the path the team mode itself prints: Copilot installed with --team
// and committed; the same person installs Cursor alone and commits `.vibeflow` (the team's
// instruction), which carries the Cursor entry of install.json but not the .gitignore change; a
// teammate clones and installs Cursor alone with --force. The Cursor files stay out of git.
// Breaks when: the record from another checkout counts as an install here (6369ae6).
// Not covered by: no test of the implementer clones a repository.
test('team clone: a Cursor entry committed in install.json without the Cursor files does not stop a teammate\'s --cursor --force from keeping Cursor out of git', { todo: 'the clone has the Cursor record and no Cursor file: blockState says recorded, no block is written, and git sees every Cursor file' }, async () => {
  await withWorkspace(async (workspace, cli) => {
    const a = join(workspace.root, 'a');
    mkdirSync(a);
    git(workspace, a, 'init', '-q');
    assert.equal((await cli(a, ['--copilot', '--team'])).status, 0);
    writeIn(a, '.vibeflow/index.md', 'base\n');
    git(workspace, a, 'add', '-A');
    git(workspace, a, 'commit', '-q', '-m', 'copilot for the team');
    assert.equal((await cli(a, ['--cursor'])).status, 0);
    git(workspace, a, 'add', '.vibeflow');
    git(workspace, a, 'commit', '-q', '-m', 'record');
    const b = join(workspace.root, 'b');
    git(workspace, workspace.root, 'clone', '-q', a, b);
    const forced = await cli(b, ['--cursor', '--force']);
    assert.equal(forced.status, 0, forced.out);
    assert.deepEqual(seenBy(workspace, b).filter((path) => path.startsWith('.cursor/')), [], forced.out);
  });
});

// ---- the knowledge base a team versions, in a clone

// Contract: interface C3, third amendment, item 3: with .vibeflow/.gitignore in the project and no
// `.vibeflow/` line in the root block, an install without --team writes only the edition's lines and
// says the knowledge base follows that file. Seen in a real clone of a team repository: after a
// teammate installs Cursor (and then OpenCode) alone, git still sees a new file of the knowledge
// base, still hides a new paper, tracks every base file it tracked, and sees no file of the editions
// installed alone; a recorded Copilot reinstalled alone with --force leaves .gitignore as it was.
// Breaks when: `.vibeflow/` stays in the block written alone (da027e1), or the `.vibeflow/.gitignore`
// check reads the wrong folder, or the OpenCode block (a second alone edition) brings `.vibeflow/`
// in under the Cursor block.
// Not covered by: test/cli-install-state.test.mjs runs one alone edition in the folder that holds
// the team install, never a clone, and never a second edition alone after the first.
test('team clone: Cursor and then OpenCode installed alone keep the knowledge base the team versions visible to git and hide their own files', { timeout: 300_000 }, async () => {
  await withWorkspace(async (workspace, cli) => {
    const a = join(workspace.root, 'a');
    mkdirSync(a);
    git(workspace, a, 'init', '-q');
    writeIn(a, '.gitignore', 'node_modules/\n');
    assert.equal((await cli(a, ['--copilot', '--team'])).status, 0);
    for (const path of ['index.md', 'patterns/api.md']) writeIn(a, `.vibeflow/${path}`, `${path}\n`);
    git(workspace, a, 'add', '-A');
    git(workspace, a, 'commit', '-q', '-m', 'copilot for the team');
    const b = join(workspace.root, 'b');
    git(workspace, workspace.root, 'clone', '-q', a, b);
    const trackedBase = git(workspace, b, 'ls-files', '.vibeflow').split('\n').filter(Boolean);
    assert.ok(trackedBase.includes('.vibeflow/.gitignore') && trackedBase.includes('.vibeflow/install.json'), trackedBase.join('\n'));

    const cursor = await cli(b, ['--cursor']);
    assert.equal(cursor.status, 0, cursor.out);
    assert.equal(gitignoreOf(b), `node_modules/\n${[MARKER, ...OWN.cursor].join('\n')}\n`);
    assert.ok(cursor.out.split('\n').some((line) => line.includes('Mode: alone') && line.includes('the knowledge base follows .vibeflow/.gitignore')), cursor.out);
    const opencode = await cli(b, ['--opencode']);
    assert.equal(opencode.status, 0, opencode.out);
    assert.ok(!gitignoreOf(b).split('\n').includes('.vibeflow/'), gitignoreOf(b));

    writeIn(b, '.vibeflow/patterns/new.md', 'new\n');
    writeIn(b, '.vibeflow/specs/y.md', 'paper\n');
    const seen = seenBy(workspace, b);
    assert.ok(seen.includes('.vibeflow/patterns/new.md'), seen.join('\n'));
    assert.ok(!seen.includes('.vibeflow/specs/y.md'), seen.join('\n'));
    assert.deepEqual(seen.filter((path) => path.startsWith('.cursor/') || path.startsWith('.opencode/')), [], seen.join('\n'));
    assert.deepEqual(git(workspace, b, 'ls-files', '.vibeflow').split('\n').filter(Boolean), trackedBase);
    assert.equal(git(workspace, b, 'ls-files', '--deleted').trim(), '');
    const ignoredTracked = git(workspace, b, 'ls-files', '-ci', '--exclude-standard').split('\n').filter(Boolean);
    assert.deepEqual(ignoredTracked, [], `tracked files the .gitignore now ignores: ${ignoredTracked.join(', ')}`);

    const before = gitignoreOf(b);
    const copilot = await cli(b, ['--copilot', '--force']);
    assert.equal(copilot.status, 0, copilot.out);
    assert.equal(gitignoreOf(b), before, copilot.out);
  });
});

// ---- options

// Contract: every option CLI 0.18.1 read (`--cursor`, `--copilot`, `--opencode`, `--codex`,
// `--claude`, `--claude-code`, `--force`, `--help`, `-h`; all of them by `includes`), and `--team`,
// is taken in any order and repeated, with the same edition picked when several are given (Cursor
// before Copilot before OpenCode, as 0.18.1 did); only an argument that starts with "-" and is none
// of them stops the run, exit 1, before the network and before any write.
// Breaks when: the check is written as "the first argument is the edition", or counts each option
// once, or a repeated option reads as unknown, or the edition order changes with the new map.
// Not covered by: test/cli-install-state.test.mjs runs each option once, in one order.
test('options: the options of CLI 0.18.1 and --team, in any order and repeated, install the edition 0.18.1 picked; an unknown one stops before the network', { timeout: 300_000 }, async () => {
  await withWorkspace(async (workspace, cli, server) => {
    const cases = [
      [['--force', '--cursor'], 'cursor'],
      [['--cursor', '--force', '--cursor', '--force'], 'cursor'],
      [['--team', '--force', '--opencode', '--team'], 'opencode'],
      [['--opencode', '--copilot'], 'copilot'],
      [['--copilot', '--cursor', '--opencode'], 'cursor'],
      [['--force', '--force', '--copilot'], 'copilot'],
    ];
    let n = 0;
    for (const [args, edition] of cases) {
      const project = join(workspace.root, `opt-${n += 1}`);
      mkdirSync(project);
      const result = await cli(project, args);
      assert.equal(result.status, 0, `${args.join(' ')}\n${result.out}`);
      const there = EDITIONS.filter((name) => existsSync(join(project, EDITION_DIR[name], name === 'copilot' ? 'prompts' : '')));
      assert.deepEqual(there, [edition], args.join(' '));
    }
    for (const args of [['-h', '--cursor', '-h'], ['--help', '--help'], ['--claude-code', '--claude', '--force'], ['--codex', '--team', '--codex']]) {
      const project = join(workspace.root, `opt-${n += 1}`);
      mkdirSync(project);
      const result = await cli(project, args);
      assert.equal(result.status, 0, `${args.join(' ')}\n${result.out}`);
      assert.deepEqual(readdirSync(project), [], args.join(' '));
    }
    const asked = server.requests();
    for (const args of [['--force', '--cursor', '--Force'], ['--cursor', '--cursor', '-f'], ['--team', '--opencode', '--teams']]) {
      const project = join(workspace.root, `opt-${n += 1}`);
      mkdirSync(project);
      const result = await cli(project, args);
      assert.equal(result.status, 1, `${args.join(' ')}\n${result.out}`);
      assert.ok(result.out.includes(args[args.length - 1]), result.out);
      assert.deepEqual(readdirSync(project), [], args.join(' '));
    }
    assert.equal(server.requests(), asked, 'an unknown option asked the network');
  });
});

// Contract: --team without --force over an install that is there (recorded, or from before the
// record) changes nothing, exits 0, says the team mode was not applied and names the command for
// that edition, in each of the three editions.
// Breaks when: the command names a fixed edition, or the line is printed only for the recorded
// state, or the run writes the record again.
// Not covered by: test/cli-install-state.test.mjs runs Cursor only.
test('--team without --force over a Copilot or OpenCode install says it was not applied and names that edition\'s --team --force command, nothing written', { timeout: 300_000 }, async () => {
  await withWorkspace(async (workspace, cli) => {
    for (const edition of ['copilot', 'opencode']) {
      for (const older of [false, true]) {
        const project = join(workspace.root, `${edition}-${older}`);
        mkdirSync(project);
        assert.equal((await cli(project, [`--${edition}`])).status, 0);
        if (older) rmSync(join(project, '.vibeflow/install.json'));
        const before = snapshot(project);
        const result = await cli(project, ['--team', `--${edition}`]);
        assert.equal(result.status, 0, result.out);
        assert.ok(result.out.includes(`--team was not applied`) && result.out.includes(`npx setup-vibeflow@latest --${edition} --team --force`), result.out);
        assert.deepEqual(snapshot(project), before);
      }
    }
  });
});

// Contract: the BOM of a CRLF .gitignore whose first line is the Vibeflow comment stays at the head
// when --team empties the block, and the file keeps its CRLF ends (finding L1 of the audit).
// Breaks when: the BOM goes with the comment line as a whole chunk again, or the kept BOM takes a
// line end of its own.
// Not covered by: test/cli-team.test.mjs runs the pure function; the audit's probe is LF.
test('team: a CRLF .gitignore that opens with a BOM and the Cursor block keeps the BOM and its CRLF ends when --team --force empties the block', async () => {
  await withWorkspace(async (workspace, cli) => {
    const project = join(workspace.root, 'project');
    mkdirSync(project);
    assert.equal((await cli(project, ['--cursor'])).status, 0);
    writeFileSync(join(project, '.gitignore'), `\uFEFF${BLOCK.cursor.split('\n').join('\r\n')}\r\nnode_modules/\r\n`);
    const result = await cli(project, ['--cursor', '--team', '--force']);
    assert.equal(result.status, 0, result.out);
    assert.equal(gitignoreOf(project), '\uFEFF\r\nnode_modules/\r\n');
  });
});
