// Behavior probes for an install that stops at a write and the runs that come after it: the run
// that starts writing leaves .vibeflow/install.<edition>.pending, and the run that finishes the
// install treats the .gitignore block as the run that stopped found it, and names the command that
// finishes it, with --team when that is the mode the person asked for.
// Each case states, as comments, the contract it protects, the plausible regression that breaks it,
// and why the other tests do not catch it.
// No internet: a local node:http server serves this repository as VIBEFLOW_BASE_URL. A write fails
// by a module loaded before the CLI (EACCES on a path that ends a given way), as a read-only file
// does. Real git runs in temporary folders, with every inherited GIT_* variable dropped and an
// identity of its own.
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
const SOME_FILE = { copilot: '.github/agents/vibeflow-architect.agent.md', cursor: '.cursor/rules/vibeflow-architect.mdc', opencode: '.opencode/agents/auditor.md' };
const INSTALLED = {
  copilot: ['.github/prompts', '.github/agents', '.github/instructions', '.github/vibeflow'],
  cursor: ['.cursor/rules/vibeflow.mdc', '.cursor/rules/vibeflow-architect.mdc', '.cursor/skills'],
  opencode: ['.opencode/agents', '.opencode/commands', '.opencode/skills'],
};
const USER_FILE = { copilot: '.github/workflows/ci.yml', cursor: '.cursor/rules/team-style.mdc', opencode: '.opencode/opencode.json' };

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
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-probe-pending-'));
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

const GIT_ID = ['-c', 'user.name=Vibeflow Pending Probe', '-c', 'user.email=pending-probe@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main'];
function git(workspace, cwd, ...args) {
  const result = spawnSync('git', [...GIT_ID, ...args], { cwd, env: hermeticEnv(workspace.home), encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}
const seenBy = (workspace, project) => git(workspace, project, 'status', '--porcelain', '-uall').split('\n').filter(Boolean).map((line) => line.slice(3));
const gitignoreOf = (project) => (existsSync(join(project, '.gitignore')) ? readFileSync(join(project, '.gitignore'), 'utf8') : null);
const pendingPath = (edition) => `.vibeflow/install.${edition}.pending`;

// The files a run writes, in the order it writes them, read from what a real install prints: one
// `+ <path>` line per file of the edition and its kit, before AGENTS.md.
function writeOrder(out) {
  const files = [];
  for (const line of out.split('\n')) {
    const match = /^\s+\+ (\S+)$/.exec(line);
    if (match) files.push(match[1]);
  }
  return files;
}

// Where a write can fail: the first and the last file of the edition, AGENTS.md, .gitignore and
// the record, which goes last.
function stopPoints(order) {
  return [
    ['first file', order[0]],
    ['last file', order[order.length - 1]],
    ['AGENTS.md', 'AGENTS.md'],
    ['.gitignore', '/.gitignore'],
    ['install.json', '.vibeflow/install.json'],
  ];
}

// A real install of the edition, alone, with a .gitignore of the user's, and the order it wrote.
async function installedTemplate(workspace, cli, edition) {
  const project = join(workspace.root, `installed-${edition}`);
  mkdirSync(project);
  writeIn(project, '.gitignore', 'node_modules/\n');
  const result = await cli(project, [`--${edition}`]);
  assert.equal(result.status, 0, result.out);
  const order = writeOrder(result.out);
  assert.ok(order.length >= 10 && order.every((path) => path.startsWith(`${EDITION_DIR[edition]}/`)), result.out);
  return { project, order };
}

// What a teammate's clone holds when the record went to git and the edition's files did not: the
// record, the user's own file in the edition's folder, no AGENTS.md.
function cloneOf(template, at, edition) {
  cpSync(template, at, { recursive: true });
  for (const path of INSTALLED[edition]) rmSync(join(at, path), { recursive: true, force: true });
  rmSync(join(at, 'AGENTS.md'), { force: true });
  writeIn(at, USER_FILE[edition], 'the user\'s own\n');
  return at;
}

const without = (block, lines) => block.split('\n').filter((line) => !lines.includes(line)).join('\n');
const CONTENTS = {
  absent: () => null,
  empty: () => '',
  'no block': () => 'node_modules/\n',
  'whole block': (edition) => `node_modules/\n${BLOCK[edition]}`,
  'block without its since line': (edition) => `node_modules/\n${without(BLOCK[edition], SINCE[edition])}`,
  "only another edition's block": (edition) => `node_modules/\n${BLOCK[OTHER[edition]]}`,
  "the user's lines glued into the block": (edition) => `node_modules/\n${BLOCK[edition].replace(`${MARKER}\n`, `${MARKER}\nsecrets.txt\n`)}dist/\n`,
};
function setGitignore(project, body) {
  if (body === null) rmSync(join(project, '.gitignore'), { force: true });
  else writeFileSync(join(project, '.gitignore'), body);
}

// The oracle, written from the rule: `first` is the .gitignore a first install leaves, `kept` is
// the .gitignore as the user left it (no line back at all).
function expected(kind, content, edition, input) {
  if (kind === 'kept') return input;
  const appended = `${input || ''}${BLOCK[edition]}`;
  return {
    absent: appended,
    empty: appended,
    'no block': appended,
    'whole block': input,
    'block without its since line': SINCE[edition].length ? `node_modules/\n${BLOCK[edition]}` : input,
    "only another edition's block": `${input}${OWN[edition].join('\n')}\n`,
    "the user's lines glued into the block": input,
  }[content];
}

const editionSeen = (workspace, project, edition) => seenBy(workspace, project)
  .filter((path) => path.startsWith('.vibeflow/') || path.startsWith(`${EDITION_DIR[edition]}/`))
  .filter((path) => path !== USER_FILE[edition]);

// Pairs that cover two axes without crossing them whole: every value of `rows` with the value of
// `cols` named `oneCol`, and every value of `cols` with each value of `rows` named in `someRows`.
// Each axis is a list of [name, value]; a pair comes once.
function cover(rows, cols, oneCol, someRows) {
  const pick = (axis, name) => {
    const found = axis.find(([key]) => key === name);
    assert.ok(found, `no value named ${name}`);
    return found;
  };
  const seen = new Set();
  const pairs = [];
  const add = (row, col) => {
    const key = JSON.stringify([row[0], col[0]]);
    if (!seen.has(key)) { seen.add(key); pairs.push([row, col]); }
  };
  for (const row of rows) add(row, pick(cols, oneCol));
  for (const name of someRows) for (const col of cols) add(pick(rows, name), col);
  return pairs;
}

// ---- a clone with the record: the first install stops at any write

// Contract: in a clone that carries the record and none of the edition's files, a first install
// that stops at a write, anywhere from the first file of the edition to the record, is finished by
// --force as a first install: the .gitignore block is the one a first install writes, for every
// content of .gitignore, git sees nothing of the edition or of .vibeflow/, the user's own file in
// the edition's folder stays byte for byte, and nothing says lines were taken out.
// Breaks when: the run that finishes reads the block from the record and the files the stopped run
// wrote (they make a recorded edition, so the block is never written), or the stopped run writes
// its state only after some file, or the state `first` is read as an installed edition.
// Not covered by: test/cli-install-state.test.mjs and installer-record.probes stop only at one file
// of the edition and at AGENTS.md, with a .gitignore of one content, and the matrix plants the
// marker by hand.
// The stop points and the contents are not crossed whole: the content of .gitignore only matters on
// either side of its own write, so every content runs at one stop before that write and one after
// it, and every stop runs with one content.
for (const edition of EDITIONS) {
  test(`clone: --${edition} stops at each write, and each content of .gitignore before and after its write; the --force that finishes writes the block of a first install`, { timeout: 900_000 }, async () => {
    await withWorkspace(async (workspace, cli) => {
      const { project: template, order } = await installedTemplate(workspace, cli, edition);
      const wrong = [];
      let n = 0;
      const pairs = cover(stopPoints(order), Object.entries(CONTENTS), 'no block', ['first file', 'install.json']);
      for (const [[where, stopAt], [content, make]] of pairs) {
        const project = cloneOf(template, join(workspace.root, `c-${n += 1}`), edition);
        const input = make(edition);
        setGitignore(project, input);
        const stopped = await cli(project, [`--${edition}`], [stopAt]);
        const forced = await cli(project, [`--${edition}`, '--force']);
        const got = gitignoreOf(project);
        const want = expected('first', content, edition, input);
        const tag = `${where} / ${content}`;
        if (forced.status !== 0) wrong.push(`${tag}: --force exit ${forced.status}\n${forced.out}`);
        else if (got !== want) wrong.push(`${tag} (stopped: exit ${stopped.status})\nexpected ${JSON.stringify(want)}\ngot      ${JSON.stringify(got)}\n${forced.out}`);
        else if (/taken out/.test(forced.out)) wrong.push(`${tag}: says lines were taken out\n${forced.out}`);
        else if (existsSync(join(project, pendingPath(edition)))) wrong.push(`${tag}: the marker is still there`);
        else if (readFileSync(join(project, USER_FILE[edition]), 'utf8') !== 'the user\'s own\n') wrong.push(`${tag}: the user's file changed`);
        else {
          git(workspace, project, 'init', '-q');
          const seen = editionSeen(workspace, project, edition);
          if (seen.length) wrong.push(`${tag}: git sees ${seen.slice(0, 5).join(', ')}`);
        }
        rmSync(project, { recursive: true, force: true });
      }
      assert.equal(n, 17);
      assert.deepEqual(wrong, []);
    });
  });
}

// Contract: a --force that finishes a stopped first install in a clone and stops too, at any
// other write, keeps what the first run found; the third run, which reaches the end, writes the
// block of a first install.
// Breaks when: the run that stops again writes in the marker the state it reads from the files
// (the record and the files written by now make a recorded edition), not the one it took from the
// marker.
// Not covered by: test/cli-install-state.test.mjs chains one pair only (a file of the edition,
// then AGENTS.md).
for (const edition of EDITIONS) {
  test(`clone: --${edition} stops, the --force stops again at another write, and the third run writes the block`, { timeout: 600_000 }, async () => {
    await withWorkspace(async (workspace, cli) => {
      const { project: template, order } = await installedTemplate(workspace, cli, edition);
      const points = Object.fromEntries(stopPoints(order));
      const pairs = [['first file', 'last file'], ['AGENTS.md', '.gitignore'], ['install.json', 'first file'], ['.gitignore', 'install.json'], ['last file', 'AGENTS.md']];
      const wrong = [];
      let n = 0;
      for (const [a, b] of pairs) {
        const project = cloneOf(template, join(workspace.root, `d-${n += 1}`), edition);
        setGitignore(project, 'node_modules/\n');
        const one = await cli(project, [`--${edition}`], [points[a]]);
        const two = await cli(project, [`--${edition}`, '--force'], [points[b]]);
        const three = await cli(project, [`--${edition}`, '--force']);
        const got = gitignoreOf(project);
        if (one.status !== 1 || two.status !== 1 || three.status !== 0) wrong.push(`${a} then ${b}: exits ${one.status} ${two.status} ${three.status}\n${three.out}`);
        else if (got !== `node_modules/\n${BLOCK[edition]}`) wrong.push(`${a} then ${b}: got ${JSON.stringify(got)}\n${three.out}`);
        rmSync(project, { recursive: true, force: true });
      }
      assert.deepEqual(wrong, []);
    });
  });
}

// ---- the other way: a block the user took out does not come back

// Contract: a recorded install whose block the user changed (all of it gone, or only the
// edition's lines, or only Copilot's `since` line) is reinstalled with --force; the reinstall
// stops at any write; the --force that finishes it, and a chain of two stops, give no line back:
// .gitignore ends as the user left it. A complete install made before the record, whose block the
// user took out whole, keeps it out the same way.
// Breaks when: the run that finishes reads a stopped install as a first install (the marker's
// state lost, or `recorded` and `unrecorded` read as `first`), so the block comes back.
// Not covered by: test/cli-install-state.test.mjs stops a recorded reinstall at AGENTS.md and at
// the record only, with the whole block gone, and never an install made before the record.
// The changes and the stop points are not crossed whole: where the run stops decides only whether
// the finishing run learns the state from the marker, the same for every change, so every stop runs
// with the whole block gone and the other changes at one stop before the .gitignore write and one
// after it.
const TAKEN_OUT = {
  'the whole block': () => 'node_modules/\n',
  "the edition's lines": () => `node_modules/\n${MARKER}\n.vibeflow/\n`,
  'Copilot\'s since line': (edition) => (SINCE[edition].length ? `node_modules/\n${without(BLOCK[edition], SINCE[edition])}` : null),
};
for (const edition of EDITIONS) {
  test(`recorded: --${edition} --force over a block the user changed stops at each write; what finishes it gives no line back`, { timeout: 900_000 }, async () => {
    await withWorkspace(async (workspace, cli) => {
      const { project: template, order } = await installedTemplate(workspace, cli, edition);
      const points = stopPoints(order);
      const changes = Object.entries(TAKEN_OUT).map(([change, make]) => [change, make(edition)]).filter(([, left]) => left !== null);
      const wrong = [];
      let n = 0;
      for (const [[where, stopAt], [change, left]] of cover(points, changes, 'the whole block', ['first file', 'install.json'])) {
        const project = join(workspace.root, `r-${n += 1}`);
        cpSync(template, project, { recursive: true });
        setGitignore(project, left);
        const stopped = await cli(project, [`--${edition}`, '--force'], [stopAt]);
        const forced = await cli(project, [`--${edition}`, '--force']);
        const got = gitignoreOf(project);
        if (forced.status !== 0) wrong.push(`${change} / ${where}: exit ${forced.status}\n${forced.out}`);
        else if (got !== left) wrong.push(`${change} / ${where} (stopped: exit ${stopped.status}): got ${JSON.stringify(got)}\n${forced.out}`);
        rmSync(project, { recursive: true, force: true });
      }
      assert.equal(n, SINCE[edition].length ? 9 : 7);
      for (const [change, left] of changes) {
        const chained = join(workspace.root, `r-${n += 1}`);
        cpSync(template, chained, { recursive: true });
        setGitignore(chained, left);
        await cli(chained, [`--${edition}`, '--force'], [points[0][1]]);
        await cli(chained, [`--${edition}`, '--force'], ['.vibeflow/install.json']);
        const third = await cli(chained, [`--${edition}`, '--force']);
        if (third.status !== 0 || gitignoreOf(chained) !== left) wrong.push(`${change} / chain: exit ${third.status}, got ${JSON.stringify(gitignoreOf(chained))}`);
        rmSync(chained, { recursive: true, force: true });
      }
      const older = join(workspace.root, 'older');
      cpSync(template, older, { recursive: true });
      rmSync(join(older, '.vibeflow/install.json'));
      setGitignore(older, 'node_modules/\n');
      assert.equal((await cli(older, [`--${edition}`, '--force'], ['AGENTS.md'])).status, 1);
      const finished = await cli(older, [`--${edition}`, '--force']);
      if (finished.status !== 0 || gitignoreOf(older) !== 'node_modules/\n') wrong.push(`older install, whole block gone: exit ${finished.status}, got ${JSON.stringify(gitignoreOf(older))}\n${finished.out}`);
      assert.deepEqual(wrong, []);
    });
  });
}

// ---- the marker is data

// Contract: a pending marker that has none of the lines a run writes (empty, cut in the middle of a
// line, CRLF line ends, lines that only look like them) is read from what is in the project, as
// before: in a clone with the record and none of the files, a first install; over a recorded
// install with its files, a recorded one; in a project with nothing, a first install. Without
// --force the run exits 1 with the command of the edition and --force, no --team, and prints
// nothing of the marker; nothing it holds runs or is written.
// Breaks when: a line is read after trimming, by its start, without case, or with a CR, so a
// near-miss line decides the block or the mode; or the text of the marker is printed.
// Not covered by: test/cli-install-state.test.mjs reads these markers only over a recorded install
// with its files and one .gitignore, and its strange lines are another set.
// The markers and the contents of .gitignore are not crossed whole: the marker decides only where
// the state of the block is read from, and the content only what that state makes of the block, so
// each meets every state with one value of the other.
const NEAR_MISS = [
  ['empty', ''],
  ['cut in the first line', 'An install of Vibeflow for'],
  ['cut in the block line', 'An install of Vibeflow started here.\nblock: rec'],
  ['CRLF', 'An install of Vibeflow started here.\r\nblock: recorded\r\nmode: team\r\n'],
  ['near misses', [
    'block: recorded ', ' block: recorded', 'BLOCK: recorded', 'block:recorded', 'block: Recorded', 'block: recorded\tx',
    'block: first ', 'block:first', ' block: first', '\uFEFFblock: first', '\uFEFFblock: recorded',
    'mode: team ', 'mode:team', 'MODE: team', 'mode: teams', 'mode: team\u0000', '\u001b[31mmode: team\u001b[0m',
    'block: $(touch pwned)', 'mode: `touch pwned`', '../../escaped',
  ].join('\n')],
];
const MARKER_STATES = {
  'clone with the record': { kind: 'first', make: (template, at, edition) => cloneOf(template, at, edition) },
  'recorded with its files': { kind: 'kept', make: (template, at) => cpSync(template, at, { recursive: true }) },
  'nothing installed': { kind: 'first', make: (template, at) => mkdirSync(at) },
};
const MARKER_CONTENTS = ['absent', 'no block', 'block without its since line', "only another edition's block"];
for (const edition of EDITIONS) {
  test(`marker: --${edition} with a pending marker that has none of its lines reads the block from the project, and the message prints nothing of it`, { timeout: 900_000 }, async () => {
    await withWorkspace(async (workspace, cli) => {
      const { project: template } = await installedTemplate(workspace, cli, edition);
      const wrong = [];
      let n = 0;
      const contents = MARKER_CONTENTS.map((content) => [content, CONTENTS[content]]);
      for (const [stateName, state] of Object.entries(MARKER_STATES)) {
        for (const [[name, body], [content]] of cover(NEAR_MISS, contents, 'no block', ['near misses'])) {
          const project = join(workspace.root, `m-${n += 1}`);
          state.make(template, project, edition);
          const input = CONTENTS[content](edition);
          setGitignore(project, input);
          writeIn(project, pendingPath(edition), body);
          const tag = `${name} / ${stateName} / ${content}`;
          if (content === 'no block') {
            const asked = await cli(project, [`--${edition}`]);
            if (asked.status !== 1) wrong.push(`${tag}: without --force exit ${asked.status}`);
            if (!asked.out.includes(`Run npx setup-vibeflow@latest --${edition} --force to finish it.`)) wrong.push(`${tag}: message\n${asked.out}`);
            if (/--team|pwned|escaped|block:|mode:|\u001b/.test(asked.out)) wrong.push(`${tag}: prints the marker or --team\n${asked.out}`);
          }
          const forced = await cli(project, [`--${edition}`, '--force']);
          const got = gitignoreOf(project);
          const want = expected(state.kind, content, edition, input);
          if (forced.status !== 0) wrong.push(`${tag}: --force exit ${forced.status}\n${forced.out}`);
          else if (got !== want) wrong.push(`${tag}: expected ${JSON.stringify(want)}\ngot ${JSON.stringify(got)}\n${forced.out}`);
          else if (!/Mode: alone/.test(forced.out)) wrong.push(`${tag}: not alone\n${forced.out}`);
          else if (existsSync(join(project, 'pwned')) || existsSync(join(workspace.root, 'escaped'))) wrong.push(`${tag}: something in the marker ran`);
          rmSync(project, { recursive: true, force: true });
        }
      }
      assert.equal(n, 24);
      assert.deepEqual(wrong, []);
    });
  });
}

// ---- the message, followed word for word

// The command a message that exits 1 names, as the arguments after `npx setup-vibeflow@latest`.
function namedCommand(out) {
  const match = /Run npx setup-vibeflow@latest ((?:--[a-z-]+ ?)+?) to /.exec(out);
  return match ? match[1].trim().split(' ') : null;
}

// Contract: each message that exits 1 for an install that is there (stopped part way, recorded
// with files missing, unrecorded with files missing) names the whole command, with --team when the
// person asked for it in this run or when the run that stopped was a team one; running that
// command as it is written ends in the mode the person wanted. When the run that stopped last was
// alone, the command has no --team.
// Breaks when: the message drops --team (the person who asked for a team ends alone, with the
// knowledge base kept out of git), or keeps the --team of an earlier run after an alone run
// stopped, or names a command that does not run.
// Not covered by: test/cli-install-state.test.mjs reads the message and runs a command it writes
// itself, outside a clone, and never stops an alone run after a team one.
for (const edition of EDITIONS) {
  test(`message: --${edition}, the command each message that exits 1 names, run as written, ends in the mode asked`, { timeout: 600_000 }, async () => {
    await withWorkspace(async (workspace, cli) => {
      const { project: template } = await installedTemplate(workspace, cli, edition);
      const teamEnd = (result, project, tag) => {
        assert.equal(result.status, 0, `${tag}\n${result.out}`);
        assert.match(result.out, /Mode: team/, tag);
        assert.ok(existsSync(join(project, '.vibeflow/.gitignore')), tag);
        const lines = (gitignoreOf(project) || '').split('\n');
        assert.ok(!lines.some((line) => OWN[edition].includes(line) || line === '.vibeflow/'), `${tag}: ${gitignoreOf(project)}`);
      };
      // A clone: the teammate asks for --team, the install stops; the next run, with or without
      // --team, names the command, and running it ends in team mode, the edition visible to git.
      for (const next of [[`--${edition}`], [`--${edition}`, '--team']]) {
        const project = cloneOf(template, join(workspace.root, `t-${next.length}`), edition);
        setGitignore(project, 'node_modules/\n');
        assert.equal((await cli(project, [`--${edition}`, '--team'], ['AGENTS.md'])).status, 1);
        const said = await cli(project, next);
        assert.equal(said.status, 1, said.out);
        const command = namedCommand(said.out);
        assert.deepEqual(command, [`--${edition}`, '--team', '--force'], said.out);
        const done = await cli(project, command);
        teamEnd(done, project, `clone, then ${next.join(' ')}`);
        git(workspace, project, 'init', '-q');
        const seen = seenBy(workspace, project);
        assert.ok(seen.includes(SOME_FILE[edition]) && seen.includes('.vibeflow/install.json'), seen.join('\n'));
        assert.ok(!seen.some((path) => path.startsWith(`.vibeflow/install.${edition}.pending`)), seen.join('\n'));
      }
      // Recorded with a file missing, and the same without the record: --team asked, followed.
      for (const record of [true, false]) {
        const project = join(workspace.root, `p-${record}`);
        cpSync(template, project, { recursive: true });
        rmSync(join(project, SOME_FILE[edition]));
        if (!record) rmSync(join(project, '.vibeflow/install.json'));
        const said = await cli(project, [`--${edition}`, '--team']);
        assert.equal(said.status, 1, said.out);
        const command = namedCommand(said.out);
        assert.deepEqual(command, [`--${edition}`, '--team', '--force'], said.out);
        teamEnd(await cli(project, command), project, `files missing, record ${record}`);
      }
      // A team run stops, then an alone --force stops too: the last run that stopped was alone, so
      // the command has no --team, and running it ends alone with the block.
      const project = join(workspace.root, 'switch');
      mkdirSync(project);
      setGitignore(project, 'node_modules/\n');
      assert.equal((await cli(project, [`--${edition}`, '--team'], ['AGENTS.md'])).status, 1);
      assert.equal((await cli(project, [`--${edition}`, '--force'], ['AGENTS.md'])).status, 1);
      const said = await cli(project, [`--${edition}`]);
      assert.equal(said.status, 1, said.out);
      const command = namedCommand(said.out);
      assert.deepEqual(command, [`--${edition}`, '--force'], said.out);
      const done = await cli(project, command);
      assert.equal(done.status, 0, done.out);
      assert.match(done.out, /Mode: alone/);
      assert.equal(gitignoreOf(project), `node_modules/\n${BLOCK[edition]}`);
    });
  });
}
