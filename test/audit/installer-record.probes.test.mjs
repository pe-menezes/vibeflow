// Behavior probes for the installer's reading of .vibeflow/install.json: a record counts only with
// the edition's files in the project.
// A record with none of them is a first install (no --force needed, the .gitignore block written);
// a record with part of them names how many are missing, asks for --force with exit 1, and what the
// user took out of the block stays out after the --force. Also: OpenCode's agents and skills, whose
// names a project may have of its own, a team of three people in real clones, a clone whose first
// install stopped at a write, and a lone `--`. Each case states, as comments, the contract it
// protects, the plausible regression that breaks it, and why the other tests do not catch it.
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
const NAME = { copilot: 'Copilot', cursor: 'Cursor', opencode: 'OpenCode' };
const TOTAL = { copilot: 12, cursor: 12, opencode: 23 };
const EDITIONS = Object.keys(OWN);
const SOME_FILE = { copilot: '.github/agents/vibeflow-architect.agent.md', cursor: '.cursor/rules/vibeflow-architect.mdc', opencode: '.opencode/agents/auditor.md' };
// What an install of the edition puts in its folder (files and kit), and a file of the user's own
// that the same folder holds in a real repository and a clone keeps.
const INSTALLED = {
  copilot: ['.github/prompts', '.github/agents', '.github/instructions', '.github/vibeflow'],
  cursor: ['.cursor/rules/vibeflow.mdc', '.cursor/rules/vibeflow-architect.mdc', '.cursor/skills'],
  opencode: ['.opencode/agents', '.opencode/commands', '.opencode/skills'],
};
const USER_FILE = { copilot: '.github/workflows/ci.yml', cursor: '.cursor/rules/team-style.mdc', opencode: '.opencode/opencode.json' };
const PAPERS = ['prds/x.md', 'specs/x.md', 'audits/x-audit.md', 'reviews/x.diff'];
const VIBEFLOW_GITIGNORE = [
  '# Vibeflow: the knowledge base is versioned; the papers of one feature are not.',
  '/*', '!/.gitignore', '!/index.md', '!/conventions.md', '!/decisions.md', '!/rules.md', '!/patterns/', '!/hotfixes/', '!/loop/', '/loop/*', '!/loop/config.md', '!/install.json', '',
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
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-probe-record-'));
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

const GIT_ID = ['-c', 'user.name=Vibeflow Probe', '-c', 'user.email=vibeflow-probe@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'init.defaultBranch=main'];
function git(workspace, cwd, ...args) {
  const result = spawnSync('git', [...GIT_ID, ...args], { cwd, env: hermeticEnv(workspace.home), encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}
const seenBy = (workspace, project) => git(workspace, project, 'status', '--porcelain', '-uall').split('\n').filter(Boolean).map((line) => line.slice(3));
const gitignoreOf = (project) => (existsSync(join(project, '.gitignore')) ? readFileSync(join(project, '.gitignore'), 'utf8') : null);
const recordOf = (project) => JSON.parse(readFileSync(join(project, '.vibeflow/install.json'), 'utf8'));

function snapshot(dir) {
  const out = {};
  const visit = (current) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const full = join(current, entry.name);
      const key = relative(dir, full).split(sep).join('/');
      if (entry.isDirectory()) { out[key] = 'dir'; visit(full); } else out[key] = readFileSync(full).toString('base64');
    }
  };
  visit(dir);
  return out;
}

// What a clone of a repository where the edition was installed alone keeps of its folder: the
// user's own file, and none of the edition's files or of its kit.
function leaveAsAClone(project, edition) {
  for (const path of INSTALLED[edition]) rmSync(join(project, path), { recursive: true, force: true });
  writeIn(project, USER_FILE[edition], 'the user\'s own\n');
}
// Paths git sees that belong to the edition or to .vibeflow/, the user's own file left out.
const editionSeen = (workspace, project, edition) => seenBy(workspace, project)
  .filter((path) => path.startsWith('.vibeflow/') || path.startsWith(`${EDITION_DIR[edition]}/`))
  .filter((path) => path !== USER_FILE[edition]);

// ---- a record with none or part of the edition's files × each content of .gitignore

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

// The oracle, written from the rule, not from the code: `first` is the block as a first
// install writes it, `recorded` is no line back at all.
function expected(kind, content, edition, input) {
  if (kind === 'recorded') return input;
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

// Both made from a real install: the first keeps the record and the user's own file in the
// edition's folder and nothing of the edition (what a clone holds when only `.vibeflow/` went to
// git); the second takes one file away.
const STATES = [
  { name: 'recorded, none of its files (a clone)', kind: 'first', make: async (cli, project, edition) => {
    assert.equal((await cli(project, [`--${edition}`])).status, 0);
    leaveAsAClone(project, edition);
  } },
  { name: 'recorded, one file missing', kind: 'recorded', make: async (cli, project, edition) => {
    assert.equal((await cli(project, [`--${edition}`])).status, 0);
    rmSync(join(project, SOME_FILE[edition]));
  } },
];

// Contract, alone (no --team): a record with none of the edition's
// files is a first install: without --force it installs (exit 0, every file, no "already
// installed"), and with or without --force the block is the one a first install writes, so git sees
// nothing of the edition and nothing of .vibeflow/; a record with part of the files, without
// --force, exits 1 naming how many are missing and the --force command, asks nothing of the network
// and writes nothing; with --force it brings the file back and gives no line back to the block, not
// even Copilot's `since` line. Every content of .gitignore, the user's own file in the edition's
// folder kept byte for byte.
// Breaks when: the record counts whatever files are there (as it did when the record was new), or the edition counts as there
// when its folder is there (a clone keeps the user's .github/workflows/), or a record with part of
// the files reads as installed (exit 0) or as a first install (the block back), or the no --force
// path of a first install is still refused by the record.
// Not covered by: test/cli-install-state.test.mjs makes "no file of the edition" by deleting the
// whole folder, the user's files with it, runs every state with --force only, has no absent or empty
// .gitignore and no user line glued into the block, and asks git nothing in the matrix.
for (const edition of EDITIONS) {
  test(`alone: --${edition} with and without --force over a record with none or part of its files × each content of .gitignore gives what that state calls for`, { timeout: 600_000 }, async () => {
    await withWorkspace(async (workspace, cli, server) => {
      const wrong = [];
      let n = 0;
      for (const state of STATES) {
        const base = join(workspace.root, `state-${n}`);
        mkdirSync(base);
        writeIn(base, '.gitignore', 'node_modules/\n');
        await state.make(cli, base, edition);
        for (const force of [false, true]) {
          for (const [content, input] of Object.entries(CONTENTS)) {
            n += 1;
            const project = join(workspace.root, `case-${n}`);
            cpSync(base, project, { recursive: true });
            const body = input(edition);
            if (body === null) rmSync(join(project, '.gitignore'), { force: true });
            else writeFileSync(join(project, '.gitignore'), body);
            const label = `${state.name} / ${force ? '--force' : 'no --force'} / ${content}`;
            const before = snapshot(project);
            const asked = server.requests();
            const result = await cli(project, force ? [`--${edition}`, '--force'] : [`--${edition}`]);
            if (/already installed/i.test(result.out)) wrong.push(`${label}: says already installed`);
            if (state.kind === 'recorded' && !force) {
              if (result.status !== 1) wrong.push(`${label}: exit ${result.status}`);
              if (!result.out.includes(`1 of ${TOTAL[edition]} files of the ${NAME[edition]} edition are missing`)) wrong.push(`${label}: no count of the missing files\n${result.out}`);
              if (!result.out.includes(`npx setup-vibeflow@latest --${edition} --force`)) wrong.push(`${label}: no --force command`);
              if (server.requests() !== asked) wrong.push(`${label}: the network was asked`);
              assert.deepEqual(snapshot(project), before, `${label}: something was written`);
              rmSync(project, { recursive: true, force: true });
              continue;
            }
            if (result.status !== 0) { wrong.push(`${label}: exit ${result.status}\n${result.out}`); rmSync(project, { recursive: true, force: true }); continue; }
            if (!existsSync(join(project, SOME_FILE[edition]))) wrong.push(`${label}: ${SOME_FILE[edition]} is not there`);
            if (!recordOf(project)[edition]) wrong.push(`${label}: not recorded`);
            if (state.kind === 'first' && readFileSync(join(project, USER_FILE[edition]), 'utf8') !== 'the user\'s own\n') wrong.push(`${label}: the user's file changed`);
            const want = expected(state.kind, content, edition, body);
            const got = gitignoreOf(project);
            if (got !== want) wrong.push(`${label} (${state.kind}): expected ${JSON.stringify(want)}\n  got ${JSON.stringify(got)}`);
            if (state.kind === 'first') {
              git(workspace, project, 'init', '-q');
              for (const path of PAPERS) writeIn(project, `.vibeflow/${path}`, `${path}\n`);
              const seen = editionSeen(workspace, project, edition);
              if (seen.length) wrong.push(`${label}: git sees ${seen.join(', ')}`);
            }
            rmSync(project, { recursive: true, force: true });
          }
        }
        rmSync(base, { recursive: true, force: true });
      }
      assert.equal(n, STATES.length * 2 * Object.keys(CONTENTS).length);
      assert.deepEqual(wrong, []);
    });
  });
}

// ---- OpenCode: agents and skills with plain names

// Contract: only a file with "vibeflow" in its path tells of an earlier install, because OpenCode's
// agents and skills carry plain names (`.opencode/agents/architect.md`, `.opencode/skills/audit/`)
// that a project may have of its own. A project that tracks its own architect agent and audit skill,
// with the base versioned (`.vibeflow/.gitignore`), where someone installed OpenCode alone and
// committed: the clone carries the OpenCode record, the user's own architect.md and audit skill,
// and no Vibeflow file. There `--opencode` is a first install: exit 0, no "missing", every Vibeflow
// file written, the user's own agent and skill byte for byte as committed, git status clean.
// Breaks when: the record counts with any file of the edition there (the one-line rule
// `files.some(present)`): the clone then reads as a recorded install with 21 of 23
// files missing, exits 1, and the --force it names overwrites the user's own architect.md.
// Not covered by: test/cli-install-state.test.mjs never has a file of the user's own under a plain
// OpenCode name.
test('OpenCode clone: a record and the project\'s own architect.md and audit skill, no Vibeflow file, install as a first install and keep the user\'s files', { timeout: 300_000 }, async () => {
  await withWorkspace(async (workspace, cli) => {
    const a = join(workspace.root, 'a');
    mkdirSync(a);
    git(workspace, a, 'init', '-q');
    writeIn(a, '.gitignore', 'node_modules/\n');
    writeIn(a, '.vibeflow/.gitignore', VIBEFLOW_GITIGNORE);
    writeIn(a, '.vibeflow/index.md', 'base\n');
    writeIn(a, '.opencode/agents/architect.md', 'our own architect\n');
    writeIn(a, '.opencode/skills/audit/SKILL.md', 'our own audit\n');
    git(workspace, a, 'add', '-A');
    git(workspace, a, 'commit', '-q', '-m', 'our project');
    const first = await cli(a, ['--opencode']);
    assert.equal(first.status, 0, first.out);
    assert.equal(readFileSync(join(a, '.opencode/agents/architect.md'), 'utf8'), 'our own architect\n');
    git(workspace, a, 'add', '-A');
    git(workspace, a, 'commit', '-q', '-m', 'vibeflow alone');
    const tracked = git(workspace, a, 'ls-files', '.opencode', '.vibeflow').split('\n').filter(Boolean).sort();
    assert.deepEqual(tracked, ['.opencode/agents/architect.md', '.opencode/skills/audit/SKILL.md', '.vibeflow/.gitignore', '.vibeflow/index.md', '.vibeflow/install.json']);

    const b = join(workspace.root, 'b');
    git(workspace, workspace.root, 'clone', '-q', a, b);
    const result = await cli(b, ['--opencode']);
    assert.equal(result.status, 0, result.out);
    assert.ok(!/missing|already installed/i.test(result.out), result.out);
    assert.ok(existsSync(join(b, '.opencode/commands/vibeflow-audit.md')), result.out);
    assert.ok(existsSync(join(b, '.opencode/agents/auditor.md')), result.out);
    assert.equal(readFileSync(join(b, '.opencode/agents/architect.md'), 'utf8'), 'our own architect\n');
    assert.equal(readFileSync(join(b, '.opencode/skills/audit/SKILL.md'), 'utf8'), 'our own audit\n');
    assert.equal(git(workspace, b, 'status', '--porcelain', '-uall'), '', result.out);
  });
});

// Contract: the other side of the same rule, with no record: a project's own architect.md and
// audit skill under .opencode/ are not an install that stopped part way; `--opencode` installs
// (exit 0) and keeps them byte for byte, and the record is written.
// Breaks when: the "earlier install" test counts any file of the edition, so the project reads as an
// install that stopped part way (exit 1, `--force` named, which would overwrite them).
// Not covered by: test/cli-install-state.test.mjs has no file of the user's own under a plain name.
test('OpenCode: a project\'s own architect.md and audit skill, no record, are not read as an install; --opencode installs and keeps them', async () => {
  await withWorkspace(async (workspace, cli) => {
    const project = join(workspace.root, 'p');
    mkdirSync(project);
    writeIn(project, '.opencode/agents/architect.md', 'our own architect\n');
    writeIn(project, '.opencode/skills/audit/SKILL.md', 'our own audit\n');
    const result = await cli(project, ['--opencode']);
    assert.equal(result.status, 0, result.out);
    assert.ok(!/missing|already installed|stopped/i.test(result.out), result.out);
    assert.equal(readFileSync(join(project, '.opencode/agents/architect.md'), 'utf8'), 'our own architect\n');
    assert.equal(readFileSync(join(project, '.opencode/skills/audit/SKILL.md'), 'utf8'), 'our own audit\n');
    assert.ok(recordOf(project).opencode, result.out);
  });
});

// ---- a team of three, in real clones

// Contract: the base is versioned; person A installs Copilot for the team (--team) and commits;
// person B clones, installs Cursor alone and commits everything (`git add -A`: the Cursor block in
// .gitignore and the Cursor entry of install.json, no Cursor file); person C clones and installs
// OpenCode alone. For C: OpenCode installs (exit 0), its block has no `.vibeflow/` line, git sees no
// OpenCode file, sees a new file of the base and hides a new paper; `--copilot` says already
// installed (the team's files are there); `--cursor`, a record with none of the Cursor files, is a
// first install without --force and leaves the committed Cursor block as it is, with git seeing no
// Cursor file; every base file stays tracked, none deleted, no tracked file ignored. Then, when B
// committed only `.vibeflow` (the record, not the .gitignore), C's `--cursor` writes the Cursor block.
// Breaks when: a record from another checkout reads as an install here (as it did when the record was new: C's `--cursor`
// says already installed and C has no Cursor file), or the OpenCode block brings `.vibeflow/` back
// over a versioned base, or a record without files skips the block.
// Not covered by: test/cli-install-state.test.mjs clones once, one edition installed alone by one
// person, never a team install with two people after it.
test('team of three: Copilot for the team, Cursor alone, then a clone that installs OpenCode and Cursor alone gets every file and git sees none of them', { timeout: 300_000 }, async () => {
  await withWorkspace(async (workspace, cli) => {
    for (const bCommits of ['everything', 'only .vibeflow']) {
      const a = join(workspace.root, `a-${bCommits.length}`);
      mkdirSync(a);
      git(workspace, a, 'init', '-q');
      writeIn(a, '.gitignore', 'node_modules/\n');
      assert.equal((await cli(a, ['--copilot', '--team'])).status, 0);
      writeIn(a, '.vibeflow/index.md', 'base\n');
      git(workspace, a, 'add', '-A');
      git(workspace, a, 'commit', '-q', '-m', 'copilot for the team');

      const b = join(workspace.root, `b-${bCommits.length}`);
      git(workspace, workspace.root, 'clone', '-q', a, b);
      const cursorB = await cli(b, ['--cursor']);
      assert.equal(cursorB.status, 0, cursorB.out);
      git(workspace, b, 'add', ...(bCommits === 'everything' ? ['-A'] : ['.vibeflow']));
      git(workspace, b, 'commit', '-q', '-m', 'cursor alone');
      assert.deepEqual(git(workspace, b, 'ls-files', '.cursor').trim(), '', bCommits);
      const pushed = join(workspace.root, `origin-${bCommits.length}`);
      git(workspace, workspace.root, 'clone', '-q', '--bare', b, pushed);

      const c = join(workspace.root, `c-${bCommits.length}`);
      git(workspace, workspace.root, 'clone', '-q', pushed, c);
      assert.ok(recordOf(c).cursor && recordOf(c).copilot, bCommits);
      const trackedBase = git(workspace, c, 'ls-files', '.vibeflow').split('\n').filter(Boolean);
      const committedGitignore = gitignoreOf(c);

      const opencode = await cli(c, ['--opencode']);
      assert.equal(opencode.status, 0, `${bCommits}\n${opencode.out}`);
      assert.ok(!gitignoreOf(c).split('\n').includes('.vibeflow/'), gitignoreOf(c));
      const copilot = await cli(c, ['--copilot']);
      assert.equal(copilot.status, 0, copilot.out);
      assert.match(copilot.out, /already installed/i);
      const cursorC = await cli(c, ['--cursor']);
      assert.equal(cursorC.status, 0, `${bCommits}\n${cursorC.out}`);
      assert.ok(!/already installed|missing/i.test(cursorC.out), cursorC.out);
      assert.ok(existsSync(join(c, '.cursor/rules/vibeflow.mdc')) && existsSync(join(c, '.opencode/commands/vibeflow-audit.md')));
      const block = gitignoreOf(c);
      if (bCommits === 'everything') {
        assert.ok(block.startsWith(committedGitignore), `${committedGitignore}\n---\n${block}`);
        assert.ok(!block.slice(committedGitignore.length).includes('.cursor/'), block);
      } else {
        for (const line of OWN.cursor) assert.ok(block.split('\n').includes(line), `${line}\n${block}`);
      }

      writeIn(c, '.vibeflow/patterns/new.md', 'new\n');
      writeIn(c, '.vibeflow/specs/y.md', 'paper\n');
      const seen = seenBy(workspace, c);
      assert.ok(seen.includes('.vibeflow/patterns/new.md'), seen.join('\n'));
      assert.ok(!seen.includes('.vibeflow/specs/y.md'), seen.join('\n'));
      assert.deepEqual(seen.filter((path) => path.startsWith('.cursor/') || path.startsWith('.opencode/')), [], `${bCommits}\n${seen.join('\n')}`);
      assert.deepEqual(git(workspace, c, 'ls-files', '.vibeflow').split('\n').filter(Boolean), trackedBase);
      assert.equal(git(workspace, c, 'ls-files', '--deleted').trim(), '');
      assert.deepEqual(git(workspace, c, 'ls-files', '-ci', '--exclude-standard').split('\n').filter(Boolean), []);
      const again = await cli(c, ['--cursor']);
      assert.equal(again.status, 0, again.out);
      assert.match(again.out, /already installed/i);
    }
  });
});

// ---- a record of this checkout whose run stopped in a clone

// Contract: the record of another checkout does not make an install here, and an install that did
// not finish here gets the block as a first install does. A teammate's clone carries the record and
// none of the files; the first install there stops at a write (a file of the edition, or
// AGENTS.md); `--force` finishes it and must write the block, so git sees nothing of the edition.
// The run that stopped wrote in its pending marker that it was a first install, and the run that
// finishes takes that from the marker, not from the files the stopped run wrote.
// Breaks when: the run that finishes reads the state of the block from what it finds (the record
// plus the files written before the stop read as a recorded edition, so the block is never
// written), or the stopped run writes no state in its marker.
// Not covered by: the matrix of test/cli-install-state.test.mjs plants the pending marker by hand
// over a finished install; here the stop is a real one, in a clone that keeps a file of the user's
// own in the edition's folder.
for (const edition of EDITIONS) {
  test(`clone: --${edition} in a clone that carries the record stops at a write; the --force that finishes it writes the block`, { timeout: 300_000 }, async () => {
    await withWorkspace(async (workspace, cli) => {
      for (const stopAt of [SOME_FILE[edition], 'AGENTS.md']) {
        const project = join(workspace.root, `p-${stopAt.length}`);
        mkdirSync(project);
        writeIn(project, '.gitignore', 'node_modules/\n');
        assert.equal((await cli(project, [`--${edition}`])).status, 0);
        leaveAsAClone(project, edition);
        writeFileSync(join(project, '.gitignore'), 'node_modules/\n');
        rmSync(join(project, 'AGENTS.md'), { force: true });
        git(workspace, project, 'init', '-q');
        const stopped = await cli(project, [`--${edition}`], [stopAt]);
        assert.equal(stopped.status, 1, stopped.out);
        const forced = await cli(project, [`--${edition}`, '--force']);
        assert.equal(forced.status, 0, forced.out);
        assert.equal(gitignoreOf(project), `node_modules/\n${BLOCK[edition]}`, `${stopAt}\n${forced.out}`);
        assert.deepEqual(editionSeen(workspace, project, edition).filter((path) => !path.startsWith('.vibeflow/')), [], stopAt);
      }
    });
  });
}

// ---- a lone `--`

// Contract: a lone `--`, which npx passes on, is taken and ignored in any place, more than once,
// with options before and after it (as CLI 0.18.1 did, which read every option by `includes`); any
// other unknown option, before or after a `--`, still stops the run with exit 1, names it, asks
// nothing of the network and writes nothing; `-- --help` prints the help and writes nothing.
// Breaks when: the options after `--` stop being read (`--force -- --cursor` installs nothing or
// skips --force), or the check stops at `--` so an unknown option after it passes, or `--` is
// accepted by a prefix test (`---`, `--=x`, `-- ` pass).
// Not covered by: test/cli-install-state.test.mjs has `--` first or last and the unknown options
// `---` and `--=x` with no `--` before them.
test('options: a lone -- anywhere and repeated is ignored with the options around it read; an unknown option after a -- still stops before the network', { timeout: 300_000 }, async () => {
  await withWorkspace(async (workspace, cli, server) => {
    let n = 0;
    const fresh = () => { const project = join(workspace.root, `o-${n += 1}`); mkdirSync(project); return project; };
    for (const [args, edition] of [[['--force', '--', '--cursor'], 'cursor'], [['--', '--', '--opencode'], 'opencode'], [['--team', '--', '--copilot', '--'], 'copilot']]) {
      const project = fresh();
      const result = await cli(project, args);
      assert.equal(result.status, 0, `${args.join(' ')}\n${result.out}`);
      assert.ok(recordOf(project)[edition], args.join(' '));
      if (args.includes('--team')) assert.ok(existsSync(join(project, '.vibeflow/.gitignore')) && gitignoreOf(project) === null, args.join(' '));
    }
    const forcedAfter = fresh();
    assert.equal((await cli(forcedAfter, ['--cursor'])).status, 0);
    const again = await cli(forcedAfter, ['--cursor', '--', '--force']);
    assert.equal(again.status, 0, again.out);
    assert.ok(!/already installed/i.test(again.out), `--force after -- was not read\n${again.out}`);
    const help = fresh();
    const helped = await cli(help, ['--', '--help']);
    assert.equal(helped.status, 0, helped.out);
    assert.match(helped.out, /Usage:/);
    assert.deepEqual(readdirSync(help), []);
    const asked = server.requests();
    for (const args of [['--cursor', '--', '--Force'], ['--', '-f', '--cursor'], ['--opencode', '--', '--teams', '--'], ['--cursor', '-- ']]) {
      const project = fresh();
      const result = await cli(project, args);
      assert.equal(result.status, 1, `${JSON.stringify(args)}\n${result.out}`);
      assert.ok(result.out.includes(`Not an option of setup-vibeflow: ${args.find((arg) => arg !== '--' && !['--cursor', '--opencode'].includes(arg))}.`), result.out);
      assert.deepEqual(readdirSync(project), [], JSON.stringify(args));
    }
    assert.equal(server.requests(), asked, 'an unknown option asked the network');
  });
});
