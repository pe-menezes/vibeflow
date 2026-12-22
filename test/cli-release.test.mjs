// Where an install comes from and what it leaves behind. Without VIBEFLOW_BASE_URL the CLI
// installs the tag of the latest GitHub release, never `main`; every download ends before the
// first write, so a network failure at any point leaves the project as it was; a file of the
// user's that is not UTF-8 stops the install before anything is written; `.vibeflow/install.json`
// records each edition last; a rerun without --force says what is there; and a write that fails
// ends with exit 1, no "Done!" and no record.
//
// No internet: a local node:http server serves this repository, and a module loaded before the
// CLI (NODE_OPTIONS=--import) maps github.com and raw.githubusercontent.com to it, refusing any
// other host. The CLI runs from a scratch copy beside a stand-in `picocolors`, byte for byte.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { hermeticEnv } from './loop-helpers.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const BASE_ENV = 'VIBEFLOW_BASE_URL';
const CLI_SRC = readFileSync(join(ROOT, 'cli/index.js'), 'utf8');
const PLUGIN_VERSION = JSON.parse(readFileSync(join(ROOT, 'plugins/vibeflow/.claude-plugin/plugin.json'), 'utf8')).version;
const CLI_VERSION = JSON.parse(readFileSync(join(ROOT, 'cli/package.json'), 'utf8')).version;
const TAG = 'v1.23.1';

// The edition files the CLI lists, read from its source, not repeated here.
function editionFiles(edition) {
  const name = { copilot: 'COPILOT_FILES', cursor: 'CURSOR_FILES' }[edition];
  const begin = CLI_SRC.indexOf(`\nconst ${name} = [`);
  assert.ok(begin >= 0, `cli/index.js has const ${name}`);
  const end = CLI_SRC.indexOf('\n];\n', begin);
  return [...CLI_SRC.slice(begin, end).matchAll(/dest: '([^']+)'/g)].map((m) => m[1]);
}

// --- a server, a scratch CLI, a run ---

// Serves the repository at `/` (the VIBEFLOW_BASE_URL layout), at `/raw/<tag>/` for the tag it
// releases, and at `/raw/main/` (so a request there is seen, not lost). `/gh/<repo>/releases/latest`
// redirects to `/gh/<repo>/releases/tag/<latest>`; `latest` may be a function of the response.
// `cutAt` (1-based) drops the connection of that request, as a network that goes down does.
async function startServer({ latest = TAG, cutAt = 0, overrides = {} } = {}) {
  const requests = [];
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://local').pathname).replace(/^\/+/, '');
    requests.push(path);
    if (cutAt && requests.length === cutAt) {
      req.socket.destroy();
      return;
    }
    if (path.startsWith('gh/')) {
      if (path.endsWith('/releases/latest')) {
        if (typeof latest === 'function') return latest(res, path);
        res.writeHead(302, { location: `/${path.replace(/latest$/, `tag/${latest}`)}` });
        res.end();
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end('<html>release page</html>');
      return;
    }
    let file = path;
    const raw = /^raw\/([^/]+)\/(.*)$/.exec(path);
    if (raw) {
      if (raw[1] !== latest && raw[1] !== 'main') {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      file = raw[2];
    }
    if (file in overrides) {
      res.writeHead(200);
      res.end(overrides[file]);
      return;
    }
    const full = normalize(join(ROOT, file));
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
  return { url: `http://127.0.0.1:${port}`, requests, close: () => new Promise((resolve) => server.close(resolve)) };
}

function makeWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-release-'));
  const cli = join(root, 'cli');
  const fakeColors = join(cli, 'node_modules/picocolors');
  mkdirSync(fakeColors, { recursive: true });
  copyFileSync(join(ROOT, 'cli/index.js'), join(cli, 'index.js'));
  copyFileSync(join(ROOT, 'cli/package.json'), join(cli, 'package.json'));
  writeFileSync(join(fakeColors, 'package.json'), JSON.stringify({ name: 'picocolors', main: 'index.js' }));
  writeFileSync(join(fakeColors, 'index.js'), 'module.exports = new Proxy({}, { get: () => (s) => String(s) });\n');
  const project = join(root, 'project');
  mkdirSync(project);
  return { root, project, cliPath: join(cli, 'index.js'), cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

// A module loaded before the CLI: github.com and raw.githubusercontent.com of the repository go to
// the local server, any other host that is not the local server fails as if offline; and, when
// asked, writeFileSync to a path ending in one of `denyWrites` fails with EACCES, and every write
// is appended to `writes.log`.
function preload(workspace, server, { denyWrites = [] } = {}) {
  const file = join(workspace.root, 'preload.mjs');
  const log = join(workspace.root, 'writes.log');
  writeFileSync(file, [
    "import fs from 'node:fs';",
    "import { syncBuiltinESMExports } from 'node:module';",
    `const server = ${JSON.stringify(server.url)};`,
    "const map = [['https://github.com/pe-menezes/vibeflow/', `${server}/gh/pe-menezes/vibeflow/`], ['https://raw.githubusercontent.com/pe-menezes/vibeflow/', `${server}/raw/`]];",
    'const real = globalThis.fetch;',
    'globalThis.fetch = (input, init) => {',
    '  let url = String(input instanceof Request ? input.url : input);',
    '  for (const [from, to] of map) if (url.startsWith(from)) url = to + url.slice(from.length);',
    "  if (!url.startsWith(server)) return Promise.reject(new TypeError(`fetch failed: no network in this test (${url})`));",
    '  return real(url, init);',
    '};',
    `const deny = ${JSON.stringify(denyWrites)};`,
    `const log = ${JSON.stringify(log)};`,
    'const write = fs.writeFileSync;',
    'fs.writeFileSync = function (p, ...rest) {',
    '  const path = String(p);',
    '  if (path !== log) fs.appendFileSync(log, path + "\\n");',
    "  if (deny.some((end) => path.endsWith(end))) throw Object.assign(new Error(`EACCES: permission denied, open '${path}'`), { code: 'EACCES', path });",
    '  return write.call(this, p, ...rest);',
    '};',
    'syncBuiltinESMExports();',
    '',
  ].join('\n'));
  return { NODE_OPTIONS: `--import=${pathToFileURL(file).href}`, writesLog: log };
}

function runCli(workspace, args, extraEnv = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [workspace.cliPath, ...args], {
      cwd: workspace.project,
      env: hermeticEnv(workspace.root, extraEnv),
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

// The run of the release path: no VIBEFLOW_BASE_URL, the network mapped to the local server.
function runRelease(workspace, server, args, options) {
  const { writesLog, ...env } = preload(workspace, server, options);
  return runCli(workspace, args, { ...env, [BASE_ENV]: undefined }).then((result) => ({ ...result, writesLog }));
}

// The run of a given base, with the same preload (so no other host is reachable).
function runBase(workspace, server, args, options) {
  const { writesLog, ...env } = preload(workspace, server, options);
  return runCli(workspace, args, { ...env, [BASE_ENV]: server.url }).then((result) => ({ ...result, writesLog }));
}

// Every entry under `dir`, byte for byte: folders as 'dir', files as their bytes in base64.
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

function writeIn(project, path, body) {
  mkdirSync(dirname(join(project, path)), { recursive: true });
  writeFileSync(join(project, path), body);
}

const registryOf = (project) => JSON.parse(readFileSync(join(project, '.vibeflow/install.json'), 'utf8'));

// --- the release ---

test('without VIBEFLOW_BASE_URL every file comes from the tag of the latest release, never from main, and the record names it', async () => {
  const server = await startServer();
  try {
    for (const edition of ['cursor', 'copilot', 'opencode']) {
      const workspace = makeWorkspace();
      try {
        server.requests.length = 0;
        const result = await runRelease(workspace, server, [`--${edition}`]);
        assert.equal(result.status, 0, result.out);
        const raw = server.requests.filter((path) => path.startsWith('raw/'));
        assert.ok(raw.length > 10, result.out);
        assert.deepEqual(raw.filter((path) => !path.startsWith(`raw/${TAG}/`)), [], 'every download comes from the tag');
        assert.ok(server.requests.includes('gh/pe-menezes/vibeflow/releases/latest'), server.requests.join('\n'));
        assert.deepEqual(registryOf(workspace.project), { [edition]: { version: PLUGIN_VERSION, source: TAG, installer: CLI_VERSION } });
        assert.ok(result.out.includes(PLUGIN_VERSION) && result.out.includes(TAG), `the log names the version and the tag\n${result.out}`);
      } finally {
        workspace.cleanup();
      }
    }
  } finally {
    await server.close();
  }
});

const UNRESOLVED = [
  { form: 'the latest release answers 404', latest: (res) => { res.writeHead(404); res.end('no release'); } },
  { form: 'the latest release lands on a page that is not a tag', latest: (res) => { res.writeHead(302, { location: '/gh/pe-menezes/vibeflow/releases' }); res.end(); } },
  { form: 'the latest release is a tag that is not vN.N.N', latest: 'nightly-2026' },
  { form: 'the tag has more after the version', latest: 'v1.23.1-rc.1' },
  { form: 'the network is down', latest: (res) => { res.socket.destroy(); } },
];

for (const shape of UNRESOLVED) {
  test(`when ${shape.form}, the install stops with exit 1, says nothing was written, and never falls back to main`, async () => {
    const server = await startServer({ latest: shape.latest });
    const workspace = makeWorkspace();
    try {
      writeIn(workspace.project, 'AGENTS.md', '# Mine\n');
      const before = snapshot(workspace.project);
      const result = await runRelease(workspace, server, ['--cursor']);
      assert.equal(result.status, 1, result.out);
      assert.match(result.out, /latest release/i, result.out);
      assert.match(result.out, /Nothing was written/, result.out);
      assert.ok(!result.out.includes('Error:'), `a raw error\n${result.out}`);
      assert.deepEqual(server.requests.filter((path) => path.startsWith('raw/')), [], 'nothing downloaded');
      assert.deepEqual(snapshot(workspace.project), before);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  });
}

test('with VIBEFLOW_BASE_URL the given base is used, the release is not asked, and the record names the base', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    const result = await runBase(workspace, server, ['--opencode']);
    assert.equal(result.status, 0, result.out);
    assert.deepEqual(server.requests.filter((path) => path.startsWith('gh/') || path.startsWith('raw/')), []);
    assert.deepEqual(registryOf(workspace.project), { opencode: { version: PLUGIN_VERSION, source: server.url, installer: CLI_VERSION } });
    assert.ok(result.out.includes(PLUGIN_VERSION) && result.out.includes(server.url), result.out);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

test('a base whose plugin.json has no version stops the install before anything is written', async () => {
  for (const body of ['{ not json', JSON.stringify({ name: 'vibeflow' })]) {
    const server = await startServer({ overrides: { 'plugins/vibeflow/.claude-plugin/plugin.json': body } });
    const workspace = makeWorkspace();
    try {
      const result = await runBase(workspace, server, ['--cursor']);
      assert.equal(result.status, 1, result.out);
      assert.match(result.out, /plugin\.json/, result.out);
      assert.deepEqual(readdirSync(workspace.project), [], result.out);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  }
});

// The resolution alone, with a stand-in fetch: cli/index.js builds it in `function
// resolveSource(env, fetch, release)`, which reaches nothing else, taken from the file as it is.
function resolveSourceOf() {
  const begin = CLI_SRC.indexOf('\nasync function resolveSource(');
  assert.ok(begin >= 0, 'cli/index.js has async function resolveSource(');
  const end = CLI_SRC.indexOf('\n}\n', begin + 1);
  // eslint-disable-next-line no-new-func
  return new Function(`'use strict';${CLI_SRC.slice(begin, end + 3)}\nreturn resolveSource;`)();
}

const RELEASE = { latestUrl: 'https://github.com/pe-menezes/vibeflow/releases/latest', rawBase: 'https://raw.githubusercontent.com/pe-menezes/vibeflow' };

test('resolveSource with a stand-in fetch: the tag of the final URL becomes the base; anything else throws', async () => {
  const resolveSource = resolveSourceOf();
  const asked = [];
  const answer = (response) => async (url) => { asked.push(url); return response; };
  const ok = await resolveSource(undefined, answer({ ok: true, status: 200, url: 'https://github.com/pe-menezes/vibeflow/releases/tag/v1.24.0' }), RELEASE);
  assert.deepEqual(ok, { base: 'https://raw.githubusercontent.com/pe-menezes/vibeflow/v1.24.0', source: 'v1.24.0' });
  assert.deepEqual(asked, [RELEASE.latestUrl]);
  for (const response of [
    { ok: false, status: 404, url: RELEASE.latestUrl },
    { ok: true, status: 200, url: 'https://github.com/pe-menezes/vibeflow/releases' },
    { ok: true, status: 200, url: 'https://github.com/pe-menezes/vibeflow/releases/tag/1.24.0' },
    { ok: true, status: 200, url: 'https://github.com/pe-menezes/vibeflow/releases/tag/v1.24' },
    { ok: true, status: 200, url: 'https://github.com/pe-menezes/vibeflow/releases/tag/v1.24.0%2F..%2Fmain' },
  ]) {
    await assert.rejects(resolveSource('', answer(response), RELEASE), /latest release/, JSON.stringify(response));
  }
  await assert.rejects(resolveSource(undefined, async () => { throw new TypeError('fetch failed'); }, RELEASE), /latest release.*fetch failed/);
  // a given base is used as it is, its trailing slashes aside, and fetch is never called
  const given = await resolveSource('http://mirror.local/vibeflow//', async () => { throw new Error('asked'); }, RELEASE);
  assert.deepEqual(given, { base: 'http://mirror.local/vibeflow', source: 'http://mirror.local/vibeflow' });
});

// --- downloads before writes ---

// The user's files that the install changes, so a cut after them would show.
function seedUser(project, edition) {
  writeIn(project, 'AGENTS.md', '# Mine\n\nRun make test.\n');
  writeIn(project, '.gitignore', 'node_modules/\n');
  if (edition === 'copilot') writeIn(project, '.github/copilot-instructions.md', '# My instructions\n');
}

for (const edition of ['cursor', 'copilot', 'opencode']) {
  test(`--${edition}: the network going down at the first, a middle and the last download leaves the project byte for byte`, async () => {
    const counting = await startServer();
    const full = makeWorkspace();
    let total;
    try {
      seedUser(full.project, edition);
      const result = await runBase(full, counting, [`--${edition}`]);
      assert.equal(result.status, 0, result.out);
      total = counting.requests.length;
      assert.ok(total > 10, counting.requests.join('\n'));
      if (edition === 'copilot') assert.equal(counting.requests.at(-1), 'copilot/copilot-instructions.md', 'the last download is the Copilot snippet');
    } finally {
      full.cleanup();
      await counting.close();
    }
    for (const cutAt of [1, Math.ceil(total / 2), total]) {
      const server = await startServer({ cutAt });
      const workspace = makeWorkspace();
      try {
        seedUser(workspace.project, edition);
        const before = snapshot(workspace.project);
        const result = await runBase(workspace, server, [`--${edition}`]);
        assert.equal(result.status, 1, `cut at ${cutAt} of ${total}\n${result.out}`);
        assert.ok(!result.out.includes('Done!'), result.out);
        assert.deepEqual(snapshot(workspace.project), before, `cut at ${cutAt} of ${total} (${server.requests[cutAt - 1]}) changed the project`);
      } finally {
        workspace.cleanup();
        await server.close();
      }
    }
  });
}

// --- the user's files must be UTF-8 ---

const LATIN1 = Buffer.from('# Projet\n\nR\xe9sum\xe9 du caf\xe9.\n', 'latin1');

for (const [edition, dest] of [['cursor', 'AGENTS.md'], ['copilot', 'AGENTS.md'], ['copilot', '.github/copilot-instructions.md'], ['opencode', '.gitignore'], ['copilot', '.gitignore']]) {
  test(`--${edition}: a ${dest} that is not valid UTF-8 stops the install with exit 1, writes nothing anywhere, and says the file and what to do`, async () => {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      seedUser(workspace.project, edition);
      writeIn(workspace.project, dest, LATIN1);
      const before = snapshot(workspace.project);
      for (const args of [[`--${edition}`], [`--${edition}`, '--force']]) {
        const result = await runBase(workspace, server, args);
        assert.equal(result.status, 1, `${args.join(' ')}\n${result.out}`);
        assert.ok(result.out.split('\n').some((line) => line.includes(dest) && /UTF-8/.test(line)), `names ${dest} and UTF-8\n${result.out}`);
        assert.match(result.out, /save it as UTF-8/i, result.out);
        assert.match(result.out, /Nothing was written/, result.out);
        assert.ok(!result.out.includes('Done!'), result.out);
        assert.deepEqual(snapshot(workspace.project), before, `${args.join(' ')} wrote in the project`);
        assert.equal(existsSync(result.writesLog) ? readFileSync(result.writesLog, 'utf8') : '', '', 'nothing was written anywhere');
      }
    } finally {
      workspace.cleanup();
      await server.close();
    }
  });
}

for (const [edition, dest] of [['cursor', 'AGENTS.md'], ['copilot', '.github/copilot-instructions.md'], ['opencode', '.gitignore']]) {
  test(`--${edition}: a ${dest} in UTF-8 with a BOM and CRLF is accepted, and every byte outside the block stays`, async () => {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      seedUser(workspace.project, edition);
      // The .gitignore body ends without a line end: the block's own rule (upsertGitignoreBlock,
      // not this contract) trims the file's trailing line ends before it appends.
      const tail = dest === '.gitignore' ? '' : '\r\n';
      const mine = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(`# Caf\u00e9\r\n\r\nR\u00e9sum\u00e9.${tail}`, 'utf8')]);
      writeIn(workspace.project, dest, mine);
      const result = await runBase(workspace, server, [`--${edition}`]);
      assert.equal(result.status, 0, result.out);
      const after = readFileSync(join(workspace.project, dest));
      assert.ok(after.length > mine.length, `${dest} gained the block`);
      assert.ok(after.subarray(0, mine.length).equals(mine), `the user's bytes changed\n${JSON.stringify(after.toString('utf8'))}`);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  });
}

// --- the record ---

test('.vibeflow/install.json is the last file written, and a second edition keeps the record of the first', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    seedUser(workspace.project, 'copilot');
    const first = await runBase(workspace, server, ['--copilot']);
    assert.equal(first.status, 0, first.out);
    const writes = readFileSync(first.writesLog, 'utf8').trim().split('\n');
    assert.ok(writes.length > 10, writes.join('\n'));
    assert.ok(writes.at(-1).endsWith(`${sep}.vibeflow${sep}install.json`), writes.join('\n'));
    assert.equal(writes.filter((path) => path.endsWith('install.json')).length, 1);
    rmSync(first.writesLog);
    const second = await runBase(workspace, server, ['--cursor']);
    assert.equal(second.status, 0, second.out);
    const entry = { version: PLUGIN_VERSION, source: server.url, installer: CLI_VERSION };
    assert.deepEqual(registryOf(workspace.project), { copilot: entry, cursor: entry });
    assert.ok(readFileSync(second.writesLog, 'utf8').trim().split('\n').at(-1).endsWith('install.json'));
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

test('an .vibeflow/install.json that is not a JSON object stops the install before anything is written', async () => {
  for (const body of ['{ not json', '[]', '"x"']) {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      writeIn(workspace.project, '.vibeflow/install.json', body);
      const before = snapshot(workspace.project);
      for (const args of [['--cursor'], ['--cursor', '--force']]) {
        const result = await runBase(workspace, server, args);
        assert.equal(result.status, 1, `${body}\n${result.out}`);
        assert.match(result.out, /install\.json/, result.out);
        assert.deepEqual(snapshot(workspace.project), before, `${body}: ${args.join(' ')} wrote in the project`);
      }
    } finally {
      workspace.cleanup();
      await server.close();
    }
  }
});

// --- a failed write ---

for (const [edition, failing] of [['cursor', 'AGENTS.md'], ['copilot', '.github/copilot-instructions.md'], ['opencode', '.gitignore'], ['cursor', 'scripts/check-briefing.mjs']]) {
  test(`--${edition}: a write of ${failing} that fails ends with exit 1, without "Done!" and without a record`, async () => {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      seedUser(workspace.project, edition);
      const result = await runBase(workspace, server, [`--${edition}`], { denyWrites: [failing] });
      assert.equal(result.status, 1, result.out);
      assert.ok(!result.out.includes('Done!'), result.out);
      assert.ok(result.out.split('\n').some((line) => line.includes(failing) && line.includes('EACCES')), `names ${failing} and why\n${result.out}`);
      assert.match(result.out, /--force/, 'says how to finish the install');
      assert.ok(!existsSync(join(workspace.project, '.vibeflow/install.json')), 'no record of a failed install');
    } finally {
      workspace.cleanup();
      await server.close();
    }
  });
}

// The line that ends a failed write, and the first line of the pending marker it leaves, give the
// whole command that finishes the install: the edition, --team when it was asked, and --force.
for (const [edition, args] of [['cursor', ['--cursor']], ['cursor', ['--cursor', '--team']], ['copilot', ['--copilot', '--team']]]) {
  test(`${args.join(' ')}: a write that fails, and its pending marker, name the whole command that finishes the install`, async () => {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      seedUser(workspace.project, edition);
      const command = `npx setup-vibeflow@latest ${args.join(' ')} --force`;
      const result = await runBase(workspace, server, args, { denyWrites: ['scripts/check-briefing.mjs'] });
      assert.equal(result.status, 1, result.out);
      assert.ok(result.out.includes(`Fix what the line above names, then run ${command}.`), result.out);
      const marker = readFileSync(join(workspace.project, `.vibeflow/install.${edition}.pending`), 'utf-8').split('\n')[0];
      assert.ok(marker.endsWith(`Run ${command} to finish it.`), marker);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  });
}

// --- a rerun after a failed write ---

// An install this installer left unfinished, at any write, is told apart from one an older
// installer finished: the next plain run says it stopped part way, points to --force, exits 1 and
// fetches nothing, and --force finishes it, records it and leaves only the record in .vibeflow/.
const FAILING_WRITES = [
  ['cursor', '.cursor/rules/vibeflow-architect.mdc', 'an edition file'],
  ['cursor', 'scripts/check-briefing.mjs', 'a kit file'],
  ['cursor', 'AGENTS.md', 'AGENTS.md'],
  ['copilot', '.github/copilot-instructions.md', 'copilot-instructions.md'],
  ['opencode', '.gitignore', '.gitignore'],
  ['copilot', `.vibeflow${sep}install.json`, 'the record'],
];

for (const [edition, failing, what] of FAILING_WRITES) {
  test(`--${edition}: after a write of ${what} that failed, a plain rerun says the install stopped part way, exits 1, and --force finishes it`, async () => {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      seedUser(workspace.project, edition);
      const first = await runBase(workspace, server, [`--${edition}`], { denyWrites: [failing] });
      assert.equal(first.status, 1, first.out);
      const before = snapshot(workspace.project);
      server.requests.length = 0;
      const again = await runBase(workspace, server, [`--${edition}`]);
      assert.equal(again.status, 1, again.out);
      assert.ok(!/already installed/.test(again.out), again.out);
      assert.match(again.out, /stopped part way/, again.out);
      assert.match(again.out, /--force/, again.out);
      assert.deepEqual(server.requests, [], 'the rerun fetches nothing');
      assert.deepEqual(snapshot(workspace.project), before, 'the rerun writes nothing');
      const forced = await runBase(workspace, server, [`--${edition}`, '--force']);
      assert.equal(forced.status, 0, forced.out);
      assert.equal(registryOf(workspace.project)[edition].version, PLUGIN_VERSION);
      assert.deepEqual(readdirSync(join(workspace.project, '.vibeflow')), ['install.json'], 'nothing of the unfinished install is left');
      const done = await runBase(workspace, server, [`--${edition}`]);
      assert.equal(done.status, 0, done.out);
      assert.match(done.out, /already installed/, done.out);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  });
}

test('a --force reinstall over a recorded install that fails at a write reruns as stopped part way, not as the old record', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    seedUser(workspace.project, 'cursor');
    const first = await runBase(workspace, server, ['--cursor']);
    assert.equal(first.status, 0, first.out);
    const forced = await runBase(workspace, server, ['--cursor', '--force'], { denyWrites: ['AGENTS.md'] });
    assert.equal(forced.status, 1, forced.out);
    const again = await runBase(workspace, server, ['--cursor']);
    assert.equal(again.status, 1, again.out);
    assert.ok(!/already installed/.test(again.out), again.out);
    assert.match(again.out, /--force/, again.out);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

test('when the first write of the install fails, no file is written and the next plain run installs', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    seedUser(workspace.project, 'cursor');
    const before = snapshot(workspace.project);
    const first = await runBase(workspace, server, ['--cursor'], { denyWrites: ['.pending'] });
    assert.equal(first.status, 1, first.out);
    assert.match(first.out, /No file was written/, first.out);
    const after = snapshot(workspace.project);
    delete after['.vibeflow'];
    assert.deepEqual(after, before, 'no file was written');
    const again = await runBase(workspace, server, ['--cursor']);
    assert.equal(again.status, 0, again.out);
    assert.equal(registryOf(workspace.project).cursor.version, PLUGIN_VERSION);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

test('an unfinished install of one edition does not stop another edition, and stays unfinished', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    seedUser(workspace.project, 'copilot');
    const cut = await runBase(workspace, server, ['--copilot'], { denyWrites: ['.github/copilot-instructions.md'] });
    assert.equal(cut.status, 1, cut.out);
    const other = await runBase(workspace, server, ['--cursor']);
    assert.equal(other.status, 0, other.out);
    const again = await runBase(workspace, server, ['--copilot']);
    assert.equal(again.status, 1, again.out);
    assert.match(again.out, /stopped part way/, again.out);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

// --- a second run without --force ---

test('a rerun without --force over a recorded install says the version installed and exits 0, fetching nothing', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    const first = await runRelease(workspace, server, ['--cursor']);
    assert.equal(first.status, 0, first.out);
    const before = snapshot(workspace.project);
    server.requests.length = 0;
    const again = await runRelease(workspace, server, ['--cursor']);
    assert.equal(again.status, 0, again.out);
    assert.match(again.out, /already installed/, again.out);
    assert.ok(again.out.includes(PLUGIN_VERSION) && again.out.includes(TAG), `names the version and where it came from\n${again.out}`);
    assert.match(again.out, /--force/, again.out);
    assert.deepEqual(server.requests, [], 'a stopped rerun fetches nothing');
    assert.deepEqual(snapshot(workspace.project), before);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

for (const edition of ['cursor', 'copilot']) {
  test(`--${edition}: a rerun without --force and without a record, with every edition file in place, says an older installer put them there, points to --force and exits 0`, async () => {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      for (const dest of editionFiles(edition)) writeIn(workspace.project, dest, 'installed by 0.18\n');
      const before = snapshot(workspace.project);
      const result = await runBase(workspace, server, [`--${edition}`]);
      assert.equal(result.status, 0, result.out);
      assert.match(result.out, /older installer/i, result.out);
      assert.match(result.out, /--force/, result.out);
      assert.deepEqual(server.requests, [], 'fetches nothing');
      assert.deepEqual(snapshot(workspace.project), before);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  });

  test(`--${edition}: a rerun without --force and without a record, with edition files missing, says how many, points to --force and exits 1`, async () => {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      const files = editionFiles(edition);
      const kept = files.slice(0, files.length - 5);
      for (const dest of kept) writeIn(workspace.project, dest, 'installed by 0.18, cut short\n');
      const before = snapshot(workspace.project);
      const result = await runBase(workspace, server, [`--${edition}`]);
      assert.equal(result.status, 1, result.out);
      assert.ok(result.out.includes(`5 of ${files.length}`), `says how many are missing\n${result.out}`);
      assert.match(result.out, /--force/, result.out);
      assert.ok(!/already installed/.test(result.out), result.out);
      assert.deepEqual(server.requests, [], 'fetches nothing');
      assert.deepEqual(snapshot(workspace.project), before);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  });
}

test('--opencode over the project\'s own architect agent and audit skill, without --force, is a fresh install that skips them, as the README says', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    writeIn(workspace.project, '.opencode/agents/architect.md', 'my architect\n');
    writeIn(workspace.project, '.opencode/skills/audit/SKILL.md', 'my audit\n');
    const result = await runBase(workspace, server, ['--opencode']);
    assert.equal(result.status, 0, result.out);
    assert.equal(readFileSync(join(workspace.project, '.opencode/agents/architect.md'), 'utf8'), 'my architect\n');
    assert.equal(readFileSync(join(workspace.project, '.opencode/skills/audit/SKILL.md'), 'utf8'), 'my audit\n');
    assert.ok(existsSync(join(workspace.project, '.opencode/commands/vibeflow-analyze.md')), result.out);
    assert.equal(registryOf(workspace.project).opencode.version, PLUGIN_VERSION);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

test('--opencode: a cut install that left a vibeflow command, without a record, is partial and exits 1', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    writeIn(workspace.project, '.opencode/agents/architect.md', 'cut short\n');
    writeIn(workspace.project, '.opencode/commands/vibeflow-analyze.md', 'cut short\n');
    const before = snapshot(workspace.project);
    const result = await runBase(workspace, server, ['--opencode']);
    assert.equal(result.status, 1, result.out);
    assert.match(result.out, /--force/, result.out);
    assert.deepEqual(server.requests, []);
    assert.deepEqual(snapshot(workspace.project), before);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

test('a partial install left without a record is finished by --force, which writes the record', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    writeIn(workspace.project, '.cursor/rules/vibeflow.mdc', 'cut short\n');
    const stopped = await runBase(workspace, server, ['--cursor']);
    assert.equal(stopped.status, 1, stopped.out);
    const forced = await runBase(workspace, server, ['--cursor', '--force']);
    assert.equal(forced.status, 0, forced.out);
    for (const dest of editionFiles('cursor')) assert.ok(existsSync(join(workspace.project, dest)), dest);
    assert.equal(registryOf(workspace.project).cursor.version, PLUGIN_VERSION);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

// --- the help ---

test('--help says where the files come from: the latest release, or the base given', async () => {
  const workspace = makeWorkspace();
  try {
    const result = await runCli(workspace, ['--help'], { [BASE_ENV]: undefined });
    assert.equal(result.status, 0, result.out);
    assert.ok(result.out.includes('https://github.com/pe-menezes/vibeflow/releases/latest'), result.out);
    assert.match(result.out, /\.vibeflow\/install\.json/, result.out);
    assert.ok(!result.out.includes('/main'), `the help names no branch\n${result.out}`);
  } finally {
    workspace.cleanup();
  }
});
