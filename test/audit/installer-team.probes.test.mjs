// Behavior probes from an independent audit of the installer's team mode (interface C3) and of
// how it tells an unfinished install from a finished one: what git sees after each mode, the
// moves between modes, the user's .gitignore and .vibeflow/.gitignore kept byte for byte, links
// out of the project, writes that fail and the run after them. Each case states, as comments, the
// contract it protects, the plausible regression that breaks it, and why the implementer's tests
// did not catch it. A case marked `todo` asserts what a known open gap asks for: it runs and
// prints without failing the suite.
// No internet: a local node:http server serves this repository as VIBEFLOW_BASE_URL. Real git runs
// in temporary folders, with every inherited GIT_* variable dropped.
// Run with: node --test test/*.test.mjs test/audit/*.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { hermeticEnv } from '../loop-helpers.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

const C3 = [
  '# Vibeflow: the knowledge base is versioned; the papers of one feature are not.',
  '/*',
  '!/.gitignore',
  '!/index.md',
  '!/conventions.md',
  '!/decisions.md',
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
const EDITION_DIR = { copilot: '.github', cursor: '.cursor', opencode: '.opencode' };
const EDITIONS = Object.keys(OWN);

// The knowledge base and the papers of one feature, as plugins/vibeflow/README.md names them.
const BASE = ['index.md', 'conventions.md', 'decisions.md', 'patterns/api.md', 'hotfixes/2026-12-01-bug.md', 'loop/config.md'];
const PAPERS = ['prds/x.md', 'specs/x.md', 'prompt-packs/x.md', 'audits/x-audit.md', 'briefings/x.md', 'progress/x.md', 'reviews/x.diff', 'loop/x.ledger.md', 'loop/state/x.json'];

// ---- a server, a scratch CLI, a run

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
  const sockets = new Set();
  server.on('connection', (socket) => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => { for (const socket of sockets) socket.destroy(); server.close(resolve); }),
  };
}

function makeWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-probe-team-'));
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
  const outside = join(root, 'outside');
  mkdirSync(outside);
  return { root, home, project, outside, cliPath: join(cli, 'index.js'), cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

// A module loaded before the CLI: writeFileSync to a path ending in one of `denyWrites`, and
// unlinkSync of one ending in one of `denyUnlinks`, fail with EACCES, as a read-only file or
// folder does.
function preload(workspace, { denyWrites = [], denyUnlinks = [] }) {
  const file = join(workspace.root, 'preload.mjs');
  writeFileSync(file, [
    "import fs from 'node:fs';",
    "import { syncBuiltinESMExports } from 'node:module';",
    `const denyWrites = ${JSON.stringify(denyWrites)};`,
    `const denyUnlinks = ${JSON.stringify(denyUnlinks)};`,
    'const fail = (path, op) => Object.assign(new Error(`EACCES: permission denied, ${op} \'${path}\'`), { code: \'EACCES\', path });',
    'const write = fs.writeFileSync;',
    'fs.writeFileSync = function (p, ...rest) {',
    "  if (denyWrites.some((end) => String(p).endsWith(end))) throw fail(String(p), 'open');",
    '  return write.call(this, p, ...rest);',
    '};',
    'const unlink = fs.unlinkSync;',
    'fs.unlinkSync = function (p, ...rest) {',
    "  if (denyUnlinks.some((end) => String(p).endsWith(end))) throw fail(String(p), 'unlink');",
    '  return unlink.call(this, p, ...rest);',
    '};',
    'syncBuiltinESMExports();',
    '',
  ].join('\n'));
  return { NODE_OPTIONS: `--import=${pathToFileURL(file).href}` };
}

function runCli(workspace, server, args, options = null) {
  return new Promise((resolve) => {
    const extra = { VIBEFLOW_BASE_URL: server ? server.url : undefined, ...(options ? preload(workspace, options) : { NODE_OPTIONS: undefined }) };
    const child = spawn(process.execPath, [workspace.cliPath, ...args], { cwd: workspace.project, env: hermeticEnv(workspace.home, extra) });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 60_000);
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, out }); });
  });
}

async function withProject(run) {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    await run(workspace, (args, options) => runCli(workspace, server, args, options));
  } finally {
    workspace.cleanup();
    await server.close();
  }
}

function writeIn(project, path, body) {
  mkdirSync(dirname(join(project, path)), { recursive: true });
  writeFileSync(join(project, path), body);
}

const read = (project, path) => readFileSync(join(project, path), 'utf8');

function snapshot(dir) {
  const out = {};
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const full = join(current, entry.name);
      const key = relative(dir, full).split(sep).join('/');
      if (entry.isSymbolicLink()) out[key] = 'link';
      else if (entry.isDirectory()) { out[key] = 'dir'; visit(full); }
      else out[key] = readFileSync(full).toString('base64');
    }
  };
  visit(dir);
  return out;
}

function git(workspace, ...args) {
  const result = spawnSync('git', args, { cwd: workspace.project, env: hermeticEnv(workspace.home), encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}

// what `git status --porcelain -uall` lists: every path git would let `git add -A` take
const seenBy = (workspace) => git(workspace, 'status', '--porcelain', '-uall').split('\n').filter(Boolean).map((line) => line.slice(3));

function gitProject(workspace) {
  git(workspace, 'init', '-q');
  for (const path of [...BASE, ...PAPERS]) writeIn(workspace.project, `.vibeflow/${path}`, `${path}\n`);
}

// the team-mode outcome: the base and the edition seen, no paper seen
function assertTeamSeen(workspace, edition) {
  const seen = seenBy(workspace);
  for (const path of PAPERS) assert.ok(!seen.includes(`.vibeflow/${path}`), `paper ${path} is seen by git\n${seen.join('\n')}`);
  for (const path of BASE) assert.ok(seen.includes(`.vibeflow/${path}`), `${path} of the knowledge base is not seen by git\n${seen.join('\n')}`);
  assert.ok(seen.some((path) => path.startsWith(`${EDITION_DIR[edition]}/`)), `no ${edition} file is seen\n${seen.join('\n')}`);
}

// ---- an install that stopped at a write, then finished with --force

// Contract: alone (no --team), a finished install keeps Vibeflow out of git: after an install that
// stopped at a write and was finished with --force, .gitignore has the edition's block and git sees
// none of the edition's files and nothing under .vibeflow/, as after an install that never stopped.
// Breaks when: the .gitignore step reads "the edition's marker file is there and the file has no
// block" as "the user took the block out" (action taken-out), although the install that wrote the
// marker file stopped before it reached .gitignore and left its pending marker.
// Not covered by: test/cli-release.test.mjs, whose rerun-after-a-failed-write cases check the exit,
// the record and what is left in .vibeflow/, never .gitignore; test/cli-team.test.mjs takes the
// block out by hand.
for (const [edition, failing] of [['cursor', 'AGENTS.md'], ['copilot', '.github/copilot-instructions.md'], ['opencode', '.gitignore']]) {
  test(`alone: an install of ${edition} that stopped at ${failing} and was finished with --force keeps the edition and .vibeflow/ out of git`, { todo: 'the edition marker file is on disk and .gitignore has no block, so --force reads the block as taken out by the user and never writes it, although the pending marker says the install never got that far' }, async () => {
    await withProject(async (workspace, cli) => {
      gitProject(workspace);
      writeIn(workspace.project, '.gitignore', 'node_modules/\n');
      if (edition === 'copilot') writeIn(workspace.project, '.github/copilot-instructions.md', '# Mine\n');
      const first = await cli([`--${edition}`], { denyWrites: [failing] });
      assert.equal(first.status, 1, first.out);
      const forced = await cli([`--${edition}`, '--force']);
      assert.equal(forced.status, 0, forced.out);
      const gitignore = read(workspace.project, '.gitignore');
      for (const line of [MARKER, '.vibeflow/', ...OWN[edition]]) assert.ok(gitignore.split('\n').includes(line), `${line} is not in .gitignore\n${gitignore}\n${forced.out}`);
      const seen = seenBy(workspace);
      assert.deepEqual(seen.filter((path) => path.startsWith('.vibeflow/') || path.startsWith(`${EDITION_DIR[edition]}/`) && path !== '.github/copilot-instructions.md'), [], seen.join('\n'));
    });
  });
}

// Contract: when the pending marker cannot be removed after the record is written, the run says
// so with exit 1 and names the file; the install itself is complete and recorded; the next plain
// run still says the install stopped part way (the marker is there), and --force clears it.
// Breaks when: the unlink failure is swallowed (exit 0 with the marker left, so every later plain
// run says "stopped part way" with no reason given), or the failure throws past the record.
// Not covered by: the implementer says this path was not reproduced in a test (progress, Conserto
// 1: "não reproduzido em teste").
test('an install whose pending marker cannot be removed exits 1 naming it, keeps its record, and --force clears it', async () => {
  await withProject(async (workspace, cli) => {
    const first = await cli(['--cursor'], { denyUnlinks: ['install.cursor.pending'] });
    assert.equal(first.status, 1, first.out);
    assert.ok(first.out.split('\n').some((line) => line.includes('.vibeflow/install.cursor.pending') && line.includes('EACCES')), first.out);
    assert.ok(!/Done!/.test(first.out), first.out);
    const record = JSON.parse(read(workspace.project, '.vibeflow/install.json'));
    assert.ok(record.cursor && record.cursor.version, JSON.stringify(record));
    assert.ok(existsSync(join(workspace.project, '.cursor/rules/vibeflow.mdc')));
    assert.ok(read(workspace.project, '.gitignore').includes(MARKER));
    const again = await cli(['--cursor']);
    assert.equal(again.status, 1, again.out);
    assert.match(again.out, /stopped part way/, again.out);
    const forced = await cli(['--cursor', '--force']);
    assert.equal(forced.status, 0, forced.out);
    assert.ok(!existsSync(join(workspace.project, '.vibeflow/install.cursor.pending')));
  });
});

// ---- what --team leaves to git

// Contract: the `git add` line the team-mode close prints runs as printed, in the shell, and stages
// the edition, AGENTS.md and the knowledge base, never a paper of one feature.
// Breaks when: a path in that line matches no file (a glob with nothing under it, a folder the
// edition does not install), so git stops with "pathspec did not match" and stages nothing; or the
// line names .vibeflow/ papers directly.
// Not covered by: test/cli-team.test.mjs checks that the line names AGENTS.md, .vibeflow and the
// edition folder, and never runs it.
for (const edition of EDITIONS) {
  test(`team: the git add line that --${edition} --team prints runs as printed and stages the edition and the knowledge base, never a paper`, async () => {
    await withProject(async (workspace, cli) => {
      gitProject(workspace);
      if (edition === 'copilot') writeIn(workspace.project, '.github/copilot-instructions.md', '# Mine\n');
      const result = await cli([`--${edition}`, '--team']);
      assert.equal(result.status, 0, result.out);
      const line = result.out.split('\n').map((l) => l.trim()).find((l) => l.startsWith('git add '));
      assert.ok(line, result.out);
      const run = spawnSync('/bin/sh', ['-c', line], { cwd: workspace.project, env: hermeticEnv(workspace.home), encoding: 'utf8' });
      assert.equal(run.status, 0, `${line}\n${run.stderr}`);
      const staged = git(workspace, 'diff', '--cached', '--name-only').split('\n').filter(Boolean);
      for (const path of PAPERS) assert.ok(!staged.includes(`.vibeflow/${path}`), `paper ${path} staged`);
      for (const path of ['AGENTS.md', '.vibeflow/.gitignore', '.vibeflow/install.json', ...BASE.map((p) => `.vibeflow/${p}`)]) assert.ok(staged.includes(path), `${path} not staged\n${staged.join('\n')}`);
      assert.ok(staged.some((path) => path.startsWith(`${EDITION_DIR[edition]}/`) && path.includes('/loop/')), 'the kit is not staged');
      if (edition === 'copilot') assert.ok(staged.includes('.github/copilot-instructions.md'), 'copilot-instructions.md not staged');
      const untracked = git(workspace, 'status', '--porcelain', '-uall').split('\n').filter((l) => l.startsWith('??')).map((l) => l.slice(3));
      assert.deepEqual(untracked, [], 'the line left out something of the edition or the base that git sees');
    });
  });
}

// Contract: when --team changed .gitignore (it took lines out of an alone block), the `git add` line
// names .gitignore too, so the commit that brings the knowledge base also stops ignoring it for the
// next clone.
// Breaks when: the close lists the edition, AGENTS.md and .vibeflow only, and the edited .gitignore
// stays out of the commit: every clone keeps `.vibeflow/` ignored, and a base file a teammate adds
// later is never seen by git.
// Not covered by: test/cli-team.test.mjs checks three names in the line, on a project with no block.
test('team: after --team --force over an alone install, the git add line stages the edited .gitignore too', async () => {
  await withProject(async (workspace, cli) => {
    gitProject(workspace);
    assert.equal((await cli(['--cursor'])).status, 0);
    const result = await cli(['--cursor', '--team', '--force']);
    assert.equal(result.status, 0, result.out);
    const line = result.out.split('\n').map((l) => l.trim()).find((l) => l.startsWith('git add '));
    assert.ok(line, result.out);
    const run = spawnSync('/bin/sh', ['-c', line], { cwd: workspace.project, env: hermeticEnv(workspace.home), encoding: 'utf8' });
    assert.equal(run.status, 0, `${line}\n${run.stderr}`);
    const staged = git(workspace, 'diff', '--cached', '--name-only').split('\n').filter(Boolean);
    assert.ok(staged.includes('.gitignore'), `.gitignore not staged by: ${line}`);
  });
});

// Contract: alone, the block appended to a CRLF .gitignore that has no Vibeflow block takes the
// file's line end, so the file keeps one line end throughout.
// Breaks when: the appended block is joined with LF whatever the file uses.
// Not covered by: the CRLF probes of test/audit/cli-kit.probes.test.mjs insert into a block that is
// there; test/cli-team.test.mjs's CRLF case runs with --team, which appends nothing.
test('alone: the block appended to a CRLF .gitignore without one ends every line with CRLF', async () => {
  for (const edition of EDITIONS) {
    await withProject(async (workspace, cli) => {
      writeIn(workspace.project, '.gitignore', 'node_modules/\r\n.env');
      const result = await cli([`--${edition}`]);
      assert.equal(result.status, 0, result.out);
      const after = read(workspace.project, '.gitignore');
      assert.ok(after.startsWith('node_modules/\r\n.env\r\n'), JSON.stringify(after));
      assert.ok(!/[^\r]\n/.test(after) && !/\r(?!\n)/.test(after), JSON.stringify(after));
      assert.deepEqual(after.split('\r\n').filter(Boolean).slice(2), [MARKER, '.vibeflow/', ...OWN[edition]]);
    });
  }
});

// Contract: a hotfix carve-out (`.vibeflow/*` + `!.vibeflow/hotfixes/` in place of `.vibeflow/`),
// inside the Vibeflow block or in the user's own lines, stays byte for byte through --team, and git
// then sees the whole knowledge base and no paper.
// Breaks when: --team takes the carve-out lines out (they are the user's), or the deeper
// .vibeflow/.gitignore cannot re-include the base under the root `.vibeflow/*`.
// Not covered by: test/cli-team.test.mjs checks the carve-out text in the pure function and the C3
// file under an old `.vibeflow/*`, never what git sees with either.
test('team: a hotfix carve-out inside the block or outside it stays byte for byte, and git sees the base and no paper', async () => {
  // inside the block: an alone install, the README's carve-out, then --team --force
  await withProject(async (workspace, cli) => {
    gitProject(workspace);
    assert.equal((await cli(['--cursor'])).status, 0);
    const carved = read(workspace.project, '.gitignore').replace('.vibeflow/\n', '.vibeflow/*\n!.vibeflow/hotfixes/\n');
    writeFileSync(join(workspace.project, '.gitignore'), carved);
    const team = await cli(['--cursor', '--team', '--force']);
    assert.equal(team.status, 0, team.out);
    assert.equal(read(workspace.project, '.gitignore'), `${MARKER}\n.vibeflow/*\n!.vibeflow/hotfixes/\n`);
    assertTeamSeen(workspace, 'cursor');
  });
  // outside the block, in the user's own lines, on a first --team install
  await withProject(async (workspace, cli) => {
    gitProject(workspace);
    const mine = 'node_modules/\n.vibeflow/*\n!.vibeflow/hotfixes/\n';
    writeIn(workspace.project, '.gitignore', mine);
    const team = await cli(['--opencode', '--team']);
    assert.equal(team.status, 0, team.out);
    assert.equal(read(workspace.project, '.gitignore'), mine);
    assertTeamSeen(workspace, 'opencode');
  });
});

// Contract: two editions in two modes share one knowledge base: Cursor alone, then Copilot with
// --team, leaves the Cursor lines in the block and takes `.vibeflow/` and the Copilot lines out;
// git sees Copilot and the base, not Cursor and no paper.
// Breaks when: --team takes another edition's lines out, or leaves `.vibeflow/` in the shared block.
// Not covered by: test/cli-team.test.mjs checks the bytes of this move, never what git sees.
test('team: Cursor installed alone and Copilot with --team: git sees Copilot and the base, not Cursor, no paper', async () => {
  await withProject(async (workspace, cli) => {
    gitProject(workspace);
    assert.equal((await cli(['--cursor'])).status, 0);
    const team = await cli(['--copilot', '--team']);
    assert.equal(team.status, 0, team.out);
    assert.equal(read(workspace.project, '.gitignore'), [MARKER, ...OWN.cursor, ''].join('\n'));
    assertTeamSeen(workspace, 'copilot');
    assert.ok(!seenBy(workspace).some((path) => path.startsWith('.cursor/')), 'a Cursor file is seen');
  });
});

// Contract: a .vibeflow/.gitignore the user already has, edited, is never overwritten, with or
// without --force.
// Breaks when: --force rewrites .vibeflow/.gitignore with the C3 text, as it rewrites the edition files.
// Not covered by: test/cli-team.test.mjs keeps the user's file on a plain --team only.
test('team: a .vibeflow/.gitignore the user edited stays byte for byte through --team --force', async () => {
  await withProject(async (workspace, cli) => {
    const mine = `${C3}!/specs/\r\n`;
    assert.equal((await cli(['--cursor', '--team'])).status, 0);
    writeFileSync(join(workspace.project, '.vibeflow/.gitignore'), mine);
    for (const args of [['--cursor', '--team', '--force'], ['--opencode', '--team', '--force'], ['--cursor', '--force']]) {
      const result = await cli(args);
      assert.equal(result.status, 0, result.out);
      assert.equal(read(workspace.project, '.vibeflow/.gitignore'), mine, args.join(' '));
    }
  });
});

// Contract: a .vibeflow/.gitignore, or a .vibeflow folder, that is a link leading out of the project
// refuses the whole --team install, with or without --force, and nothing changes inside or outside.
// Breaks when: VIBEFLOW_GITIGNORE_PATH leaves the list of paths the confinement checks, so the C3
// text is written through the link into a file outside the project.
// Not covered by: test/cli-team.test.mjs has no link; the confinement tests predate the file.
test('team: a .vibeflow/.gitignore or a .vibeflow folder linked out of the project refuses the install, and nothing changes', async () => {
  for (const linkWhat of ['file', 'folder']) {
    for (const force of [false, true]) {
      await withProject(async (workspace, cli) => {
        if (linkWhat === 'file') {
          mkdirSync(join(workspace.project, '.vibeflow'));
          symlinkSync(join(workspace.outside, 'gitignore'), join(workspace.project, '.vibeflow/.gitignore'));
        } else {
          symlinkSync(workspace.outside, join(workspace.project, '.vibeflow'));
        }
        const before = snapshot(workspace.project);
        const result = await cli(force ? ['--cursor', '--team', '--force'] : ['--cursor', '--team']);
        assert.equal(result.status, 1, result.out);
        assert.match(result.out, /outside the project/, result.out);
        assert.deepEqual(snapshot(workspace.project), before, `${linkWhat} force=${force}: the project changed`);
        assert.deepEqual(readdirSync(workspace.outside), [], `${linkWhat} force=${force}: something was written outside`);
      });
    }
  }
});

// Contract: with --team, a write of .vibeflow/.gitignore that fails leaves the install unfinished:
// exit 1, no record, the next plain run says it stopped part way, and --team --force finishes it
// with the C3 text.
// Breaks when: the pending marker is written after .vibeflow/.gitignore, or removed before the record.
// Not covered by: test/cli-release.test.mjs fails writes only without --team.
test('team: a write of .vibeflow/.gitignore that fails leaves an unfinished install that --team --force finishes', async () => {
  await withProject(async (workspace, cli) => {
    const first = await cli(['--cursor', '--team'], { denyWrites: [`.vibeflow${sep}.gitignore`] });
    assert.equal(first.status, 1, first.out);
    assert.ok(!existsSync(join(workspace.project, '.vibeflow/install.json')), 'a record of a failed install');
    const again = await cli(['--cursor', '--team']);
    assert.equal(again.status, 1, again.out);
    assert.match(again.out, /stopped part way/, again.out);
    const forced = await cli(['--cursor', '--team', '--force']);
    assert.equal(forced.status, 0, forced.out);
    assert.equal(read(workspace.project, '.vibeflow/.gitignore'), C3);
    assert.deepEqual(readdirSync(join(workspace.project, '.vibeflow')).sort(), ['.gitignore', 'install.json']);
  });
});

// ---- moves between modes

// Contract: --team twice changes nothing the second time: a plain rerun says it is installed and
// writes nothing; --team --force again leaves .gitignore and .vibeflow/.gitignore byte for byte.
// And --team without --force over an edition installed alone writes nothing and points to --force.
// Breaks when: a second --team --force takes a line out again from a block it already emptied (the
// marker line of another edition, a user's line glued to it), or a plain --team over an install
// changes .gitignore without --force.
// Not covered by: test/cli-team.test.mjs runs --team once per project.
test('team: --team twice is a no-op the second time, and --team without --force over an alone install writes nothing', async () => {
  await withProject(async (workspace, cli) => {
    writeIn(workspace.project, '.gitignore', 'node_modules/\r\n');
    assert.equal((await cli(['--opencode', '--team'])).status, 0);
    const once = snapshot(workspace.project);
    const plain = await cli(['--opencode', '--team']);
    assert.equal(plain.status, 0, plain.out);
    assert.match(plain.out, /already installed/, plain.out);
    assert.deepEqual(snapshot(workspace.project), once);
    const forced = await cli(['--opencode', '--team', '--force']);
    assert.equal(forced.status, 0, forced.out);
    assert.equal(read(workspace.project, '.gitignore'), 'node_modules/\r\n');
    assert.equal(read(workspace.project, '.vibeflow/.gitignore'), C3);
  });
  await withProject(async (workspace, cli) => {
    assert.equal((await cli(['--cursor'])).status, 0);
    const before = snapshot(workspace.project);
    const team = await cli(['--cursor', '--team']);
    assert.equal(team.status, 0, team.out);
    assert.match(team.out, /--force/, team.out);
    assert.deepEqual(snapshot(workspace.project), before, 'a plain --team over an install changed the project');
  });
});

// Contract: from team back to a run without --team (--force), the block is not written again and
// .vibeflow/.gitignore stays, so git keeps seeing the knowledge base and no paper.
// Breaks when: the run without --team appends the whole block again (the block has no marker line
// after --team emptied it) or deletes .vibeflow/.gitignore.
// Not covered by: test/cli-team.test.mjs checks .gitignore bytes only, after a move that left
// another edition's lines in the block; here the block is gone entirely.
test('team then a --force run without --team: no block comes back, .vibeflow/.gitignore stays, git still sees the base and no paper', async () => {
  await withProject(async (workspace, cli) => {
    gitProject(workspace);
    writeIn(workspace.project, '.gitignore', 'node_modules/\n');
    assert.equal((await cli(['--copilot'])).status, 0);
    assert.equal((await cli(['--copilot', '--team', '--force'])).status, 0);
    assert.equal(read(workspace.project, '.gitignore'), 'node_modules/\n');
    const alone = await cli(['--copilot', '--force']);
    assert.equal(alone.status, 0, alone.out);
    assert.equal(read(workspace.project, '.gitignore'), 'node_modules/\n');
    assert.equal(read(workspace.project, '.vibeflow/.gitignore'), C3);
    assertTeamSeen(workspace, 'copilot');
  });
});

// Contract: alone, a --force reinstall after the user deleted one line of the block, or only the
// block's comment line, gives nothing back and writes no second block.
// Breaks when: with the comment line gone, the marker is not found and the whole block is appended
// a second time under a new comment line, doubling every path.
// Not covered by: test/cli-team.test.mjs deletes the whole block; test/cli-gitignore-reinstall.test.mjs
// covers deleted lines through the pure function only.
test('alone: --force after the user deleted one line, or only the comment line, of the block writes nothing back', async () => {
  for (const edit of ['one line', 'the comment line']) {
    await withProject(async (workspace, cli) => {
      writeIn(workspace.project, '.gitignore', 'node_modules/\n');
      assert.equal((await cli(['--cursor'])).status, 0);
      const text = read(workspace.project, '.gitignore');
      const edited = edit === 'one line' ? text.replace('.cursor/rules/vibeflow-architect.mdc\n', '') : text.replace(`${MARKER}\n`, '');
      assert.notEqual(edited, text);
      writeFileSync(join(workspace.project, '.gitignore'), edited);
      const result = await cli(['--cursor', '--force']);
      assert.equal(result.status, 0, result.out);
      assert.equal(read(workspace.project, '.gitignore'), edited, edit);
    });
  }
});

// Contract: the edition READMEs say "Once you take a line out of that block, a reinstall does not
// put it back": a Copilot install whose user took only the kit folder line (`.github/vibeflow/`) out
// of the block, to track the kit, keeps it out on --force.
// Breaks when: the reinstall adds back every `since` line the block lacks, so a `since` line the user
// deleted from a block that already had it returns (the limit the GITIGNORE_UPDATES comment states).
// Not covered by: test/cli-gitignore-reinstall.test.mjs expects that line back, as the code comment
// says; no test holds the README sentence.
test('alone: Copilot --force after the user took only .github/vibeflow/ out of the block keeps it out, as the README says', { todo: 'a since line the user deleted from a block that had it comes back on --force, against the README sentence "Once you take a line out of that block, a reinstall does not put it back"' }, async () => {
  await withProject(async (workspace, cli) => {
    assert.equal((await cli(['--copilot'])).status, 0);
    const edited = read(workspace.project, '.gitignore').replace('.github/vibeflow/\n', '');
    writeFileSync(join(workspace.project, '.gitignore'), edited);
    const result = await cli(['--copilot', '--force']);
    assert.equal(result.status, 0, result.out);
    assert.equal(read(workspace.project, '.gitignore'), edited);
  });
});

// ---- the user's .gitignore through --team

// Contract: --team over an alone install takes out only `.vibeflow/` and the edition's lines; a
// user's line glued right under the block, or written inside it, stays byte for byte with its
// line end, and with it under the comment line the comment line stays too.
// Breaks when: the block is read to the end of the file or to the next comment instead of the first
// blank line, so the user's glued line is dropped with the block.
// Not covered by: test/cli-team.test.mjs puts a blank line between the block and the user's lines.
test('team: a user line glued under the block, or inside it, stays byte for byte through --team --force', async () => {
  await withProject(async (workspace, cli) => {
    assert.equal((await cli(['--cursor'])).status, 0);
    const solo = read(workspace.project, '.gitignore');
    const mine = solo.replace('.cursor/rules/vibeflow.mdc\n', '.cursor/rules/vibeflow.mdc\ncoverage/  \r\n') + 'dist/';
    writeFileSync(join(workspace.project, '.gitignore'), mine);
    const team = await cli(['--cursor', '--team', '--force']);
    assert.equal(team.status, 0, team.out);
    assert.equal(read(workspace.project, '.gitignore'), `${MARKER}\ncoverage/  \r\ndist/`);
  });
});

// Contract: a .gitignore that an editor saved with a BOM, its first line the Vibeflow comment line
// the installer wrote, is read like the same file without the BOM: --team takes `.vibeflow/` and the
// edition's lines out, and git then sees the base and no paper.
// Breaks when: the BOM is kept at the head of the first line and the comment line is compared
// without trimming it, so nothing is taken out and git keeps ignoring the knowledge base.
// Not covered by: the BOM case of the conserto is AGENTS.md's start delimiter only.
test('team: a .gitignore saved with a BOM before the Vibeflow comment line loses the edition lines under --team', async () => {
  await withProject(async (workspace, cli) => {
    gitProject(workspace);
    assert.equal((await cli(['--cursor'])).status, 0);
    writeFileSync(join(workspace.project, '.gitignore'), `\uFEFF${read(workspace.project, '.gitignore')}`);
    const team = await cli(['--cursor', '--team', '--force']);
    assert.equal(team.status, 0, team.out);
    assert.ok(!read(workspace.project, '.gitignore').split('\n').includes('.vibeflow/'), read(workspace.project, '.gitignore'));
    assertTeamSeen(workspace, 'cursor');
  });
});

// Contract: the BOM is a byte of the user's file, not of the Vibeflow block: when --team empties a
// block that opens the file, the BOM in front of the comment line stays.
// Breaks when: the comment line leaves as a whole chunk, BOM included, because the trimmed compare
// found it with the BOM in front.
// Not covered by: test/cli-team.test.mjs has no BOM; the conserto's BOM case is AGENTS.md's.
test('team: a BOM in front of a Vibeflow block that --team empties stays at the head of .gitignore', { todo: 'dropGitignoreLines drops the comment line as a whole chunk, so the BOM before it leaves with it' }, async () => {
  await withProject(async (workspace, cli) => {
    assert.equal((await cli(['--cursor'])).status, 0);
    writeFileSync(join(workspace.project, '.gitignore'), `\uFEFF${read(workspace.project, '.gitignore')}\nnode_modules/\n`);
    const team = await cli(['--cursor', '--team', '--force']);
    assert.equal(team.status, 0, team.out);
    assert.equal(read(workspace.project, '.gitignore'), '\uFEFF\nnode_modules/\n');
  });
});

// Contract: a .gitignore in Latin-1 stops a --team install before any write, as it stops one alone.
// Breaks when: the team branch reads .gitignore on its own path, skipping the UTF-8 check.
// Not covered by: test/cli-release.test.mjs checks Latin-1 without --team.
test('team: a Latin-1 .gitignore stops --team before any write', async () => {
  await withProject(async (workspace, cli) => {
    writeFileSync(join(workspace.project, '.gitignore'), Buffer.concat([Buffer.from(`${MARKER.replace('—', '-')}\n.vibeflow/\n# caf`), Buffer.from([0xe9]), Buffer.from('\n')]));
    const before = snapshot(workspace.project);
    const result = await cli(['--cursor', '--team']);
    assert.equal(result.status, 1, result.out);
    assert.match(result.out, /not valid UTF-8/, result.out);
    assert.deepEqual(snapshot(workspace.project), before);
  });
});

// ---- BOM and the Copilot instructions

// Contract: a .github/copilot-instructions.md that opens with a BOM right before the start delimiter
// keeps one snippet, and its BOM, on --force, as AGENTS.md does.
// Breaks when: the BOM handling of the start delimiter is done for AGENTS.md alone.
// Not covered by: test/cli-kit.test.mjs checks the BOM on AGENTS.md only.
test('a copilot-instructions.md with a BOM right before the start delimiter keeps one snippet, and its BOM, on --force', async () => {
  await withProject(async (workspace, cli) => {
    writeIn(workspace.project, '.github/copilot-instructions.md', '# Mine\n');
    assert.equal((await cli(['--copilot'])).status, 0);
    const installed = read(workspace.project, '.github/copilot-instructions.md');
    const start = installed.indexOf('<!-- vibeflow:start -->');
    assert.ok(start > 0, installed);
    writeFileSync(join(workspace.project, '.github/copilot-instructions.md'), `\uFEFF${installed.slice(start)}`);
    for (let run = 0; run < 2; run += 1) {
      const result = await cli(['--copilot', '--force']);
      assert.equal(result.status, 0, result.out);
      assert.ok(!/remove the old vibeflow block/.test(result.out), result.out);
      const bytes = readFileSync(join(workspace.project, '.github/copilot-instructions.md'));
      assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
      const text = bytes.toString('utf8');
      assert.equal(text.split('<!-- vibeflow:start -->').length - 1, 1, text);
      assert.equal(text.split('<!-- vibeflow:end -->').length - 1, 1, text);
    }
  });
});

// ---- options

// Contract: --team needs an edition: alone it prints the usage and exits 1; with --claude or
// --codex it prints that edition's instructions and exits 0; neither writes anything.
// Breaks when: --team is read as an edition, or the plugin editions start writing a
// .vibeflow/.gitignore of their own.
// Not covered by: test/cli-team.test.mjs checks --help only.
test('--team alone prints the usage with exit 1, and with --claude or --codex writes nothing', async () => {
  await withProject(async (workspace, cli) => {
    const before = snapshot(workspace.project);
    const alone = await cli(['--team']);
    assert.equal(alone.status, 1, alone.out);
    assert.match(alone.out, /--team/, alone.out);
    for (const edition of ['--claude', '--codex']) {
      const result = await cli(['--team', edition]);
      assert.equal(result.status, 0, result.out);
    }
    assert.deepEqual(snapshot(workspace.project), before);
  });
});
