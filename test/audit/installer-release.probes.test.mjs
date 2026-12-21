// Behavior probes from an independent audit of the installer's release install (interface C2):
// where the files come from, downloads before writes, the user's files kept byte for byte, the
// install record and what a rerun says. Each case states, as comments, the contract it protects,
// the plausible regression that breaks it, and why the implementer's tests did not catch it. A case
// marked `todo` asserts what a known open gap asks for: it runs and prints without failing the suite.
// No internet: a local node:http server serves this repository, and a module loaded before the CLI
// maps github.com and raw.githubusercontent.com of the repository to it, refusing any other host.
// Run with: node --test test/*.test.mjs test/audit/*.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { chmodSync, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { hermeticEnv } from '../loop-helpers.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const TAG = 'v1.23.1';
const PLUGIN_MANIFEST = 'plugins/vibeflow/.claude-plugin/plugin.json';
const CLI_VERSION = JSON.parse(readFileSync(join(ROOT, 'cli/package.json'), 'utf8')).version;

// ---- a server, a scratch CLI, a run

// Serves the repository at `/` (the VIBEFLOW_BASE_URL layout) and at `/raw/<tag>/`;
// `/gh/<repo>/releases/latest` answers through `latest(res)` or redirects to the tag. `hook(path,
// n, res)` sees each request first (n counts from 1) and returns true when it answered it.
async function startServer({ latest = TAG, hook = () => false, overrides = {} } = {}) {
  const requests = [];
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://local').pathname).replace(/^\/+/, '');
    requests.push(path);
    if (hook(path, requests.length, res, req)) return;
    if (path.startsWith('gh/')) {
      if (path.endsWith('/releases/latest')) {
        if (typeof latest === 'function') return latest(res);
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
      if (raw[1] !== TAG) {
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
  const sockets = new Set();
  server.on('connection', (socket) => { sockets.add(socket); socket.on('close', () => sockets.delete(socket)); });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise((resolve) => { for (const socket of sockets) socket.destroy(); server.close(resolve); }),
  };
}

function makeWorkspace(projectName = 'project') {
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-probe-release-'));
  const cli = join(root, 'cli');
  const fakeColors = join(cli, 'node_modules/picocolors');
  mkdirSync(fakeColors, { recursive: true });
  copyFileSync(join(ROOT, 'cli/index.js'), join(cli, 'index.js'));
  copyFileSync(join(ROOT, 'cli/package.json'), join(cli, 'package.json'));
  writeFileSync(join(fakeColors, 'package.json'), JSON.stringify({ name: 'picocolors', main: 'index.js' }));
  writeFileSync(join(fakeColors, 'index.js'), 'module.exports = new Proxy({}, { get: () => (s) => String(s) });\n');
  const project = join(root, projectName);
  mkdirSync(project);
  return { root, project, cliPath: join(cli, 'index.js'), cleanup: () => { chmodTree(root); rmSync(root, { recursive: true, force: true }); } };
}

// gives write permission back to everything under `dir`, so a read-only case cleans up
function chmodTree(dir) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    chmodSync(full, entry.isDirectory() ? 0o755 : 0o644);
    if (entry.isDirectory()) chmodTree(full);
  }
}

// The module loaded before the CLI: the repository's github.com and raw.githubusercontent.com go
// to the local server, and any other host fails as if offline.
function preload(workspace, server) {
  const file = join(workspace.root, 'preload.mjs');
  writeFileSync(file, [
    `const server = ${JSON.stringify(server.url)};`,
    "const map = [['https://github.com/pe-menezes/vibeflow/', `${server}/gh/pe-menezes/vibeflow/`], ['https://raw.githubusercontent.com/pe-menezes/vibeflow/', `${server}/raw/`]];",
    'const real = globalThis.fetch;',
    'globalThis.fetch = (input, init) => {',
    '  let url = String(input instanceof Request ? input.url : input);',
    '  for (const [from, to] of map) if (url.startsWith(from)) url = to + url.slice(from.length);',
    "  if (!url.startsWith(server)) return Promise.reject(new TypeError(`fetch failed: no network in this test (${url})`));",
    '  return real(url, init);',
    '};',
    '',
  ].join('\n'));
  return { NODE_OPTIONS: `--import=${pathToFileURL(file).href}` };
}

function runCli(workspace, args, extraEnv = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [workspace.cliPath, ...args], { cwd: workspace.project, env: hermeticEnv(workspace.root, extraEnv) });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 30_000);
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, out }); });
  });
}

// the release path (no VIBEFLOW_BASE_URL) and the given-base path, both offline but for the server
const runRelease = (workspace, server, args) => runCli(workspace, args, { ...preload(workspace, server), VIBEFLOW_BASE_URL: undefined });
const runBase = (workspace, server, args) => runCli(workspace, args, { ...preload(workspace, server), VIBEFLOW_BASE_URL: server.url });

// every entry under `dir`, byte for byte, with links as their targets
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
const MINE = '# Mine\n\nRun make test.\n';

// how many requests a full install of `edition` makes, and their paths in order
async function countRequests(edition) {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    writeIn(workspace.project, 'AGENTS.md', MINE);
    const result = await runRelease(workspace, server, [`--${edition}`]);
    assert.equal(result.status, 0, result.out);
    return [...server.requests];
  } finally {
    workspace.cleanup();
    await server.close();
  }
}

// ---- the network

// Contract: a download that answers an HTTP error (404 of a missing file, 403 of a rate limit, 500)
// in the middle of the install stops it with exit 1, names the URL that failed, leaves the project
// byte for byte, and the next run, with the network back, installs everything and records it.
// Breaks when: an error status is read as a body (res.ok unchecked) or skipped like a missing kit
// manifest, so the install ends with a file missing or holding an error page.
// Not covered by: test/cli-release.test.mjs, whose cuts drop the connection; none answers a status.
test('network: a 404, 403 or 500 in the middle of the downloads stops with exit 1, names the URL, leaves the project as it was, and a rerun installs', async () => {
  const paths = await countRequests('cursor');
  const middle = Math.ceil(paths.length / 2);
  for (const status of [404, 403, 500]) {
    let failing = true;
    const server = await startServer({
      hook: (path, n, res) => {
        if (!failing || path !== paths[middle - 1]) return false;
        res.writeHead(status, status === 403 ? { 'x-ratelimit-remaining': '0' } : {});
        res.end(status === 403 ? 'API rate limit exceeded' : 'error');
        return true;
      },
    });
    const workspace = makeWorkspace();
    try {
      writeIn(workspace.project, 'AGENTS.md', MINE);
      const before = snapshot(workspace.project);
      const result = await runRelease(workspace, server, ['--cursor']);
      assert.equal(result.status, 1, `${status}\n${result.out}`);
      assert.ok(result.out.includes(String(status)), `names the status\n${result.out}`);
      assert.ok(result.out.includes(paths[middle - 1].replace(/^raw\/[^/]+\//, '')), `names the file\n${result.out}`);
      assert.match(result.out, /Nothing was written/, result.out);
      assert.ok(!result.out.includes('Done!'), result.out);
      assert.deepEqual(snapshot(workspace.project), before, `${status} changed the project`);
      failing = false;
      const again = await runRelease(workspace, server, ['--cursor']);
      assert.equal(again.status, 0, again.out);
      assert.equal(registryOf(workspace.project).cursor.source, TAG);
      assert.ok(readFileSync(join(workspace.project, 'AGENTS.md'), 'utf8').startsWith(MINE));
    } finally {
      workspace.cleanup();
      await server.close();
    }
  }
});

// Contract: a body cut short (the server promised more bytes than it sent and closed) is a failed
// download like any other: exit 1, the project byte for byte, no "Done!".
// Breaks when: res.text() moves outside the download's error path and a short body is written as
// the file, or its rejection escapes as a raw "Error:" line.
// Not covered by: test/cli-release.test.mjs, whose cuts drop the connection before any header.
test('network: a body cut short in the middle of a download stops with exit 1 and leaves the project as it was', async () => {
  const paths = await countRequests('copilot');
  const middle = paths[Math.ceil(paths.length / 2) - 1];
  const server = await startServer({
    hook: (path, n, res) => {
      if (path !== middle) return false;
      res.writeHead(200, { 'content-length': '5000' });
      res.write('# partial');
      setTimeout(() => res.socket.destroy(), 20);
      return true;
    },
  });
  const workspace = makeWorkspace();
  try {
    writeIn(workspace.project, 'AGENTS.md', MINE);
    writeIn(workspace.project, '.github/copilot-instructions.md', '# My instructions\n');
    const before = snapshot(workspace.project);
    const result = await runRelease(workspace, server, ['--copilot']);
    assert.equal(result.status, 1, result.out);
    assert.ok(!result.out.includes('Done!'), result.out);
    assert.match(result.out, /Nothing was written/, result.out);
    assert.deepEqual(snapshot(workspace.project), before);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

// Contract: the message of a cut body says which file failed, as it does for a status or a refused
// connection ("Failed to download <url>").
// Breaks when: (open) downloadFile returns res.text() outside its try, so the rejection carries only
// undici's "terminated" and the log does not say what was missing.
// Not covered by: test/cli-release.test.mjs, which checks the exit and the tree, not the message.
test('network: a body cut short names the file whose download failed', { todo: 'downloadFile reads the body outside its error path, so a cut body logs only "terminated", without the URL' }, async () => {
  const paths = await countRequests('cursor');
  const middle = paths[Math.ceil(paths.length / 2) - 1];
  const server = await startServer({
    hook: (path, n, res) => {
      if (path !== middle) return false;
      res.writeHead(200, { 'content-length': '5000' });
      res.write('# partial');
      setTimeout(() => res.socket.destroy(), 20);
      return true;
    },
  });
  const workspace = makeWorkspace();
  try {
    const result = await runRelease(workspace, server, ['--cursor']);
    assert.equal(result.status, 1, result.out);
    assert.ok(result.out.includes(middle.replace(/^raw\/[^/]+\//, '')), `names the file\n${result.out}`);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

// Contract: after the network goes down at the first, a middle or the last download, the next run
// (no --force) installs everything and records it: a cut leaves nothing that reads as installed.
// Breaks when: any write (a folder, the record) moves above the downloads, so the rerun sees a
// partial install and stops with exit 1, or calls it installed.
// Not covered by: test/cli-release.test.mjs, which checks the tree after the cut, never the rerun.
test('network: after a cut at the first, a middle or the last download, a plain rerun installs everything', async () => {
  const paths = await countRequests('opencode');
  for (const cutAt of [1, Math.ceil(paths.length / 2), paths.length]) {
    let cut = true;
    const server = await startServer({ hook: (path, n, res) => { if (cut && n === cutAt) { res.socket.destroy(); return true; } return false; } });
    const workspace = makeWorkspace();
    try {
      writeIn(workspace.project, 'AGENTS.md', MINE);
      const first = await runRelease(workspace, server, ['--opencode']);
      assert.equal(first.status, 1, first.out);
      cut = false;
      const again = await runRelease(workspace, server, ['--opencode']);
      assert.equal(again.status, 0, `cut at ${cutAt}\n${again.out}`);
      assert.equal(registryOf(workspace.project).opencode.source, TAG);
      assert.ok(existsSync(join(workspace.project, '.opencode/skills/implement/loop/README.md')), again.out);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  }
});

// ---- the release

// Contract: the tag comes only from a redirect that ends at /releases/tag/vN.N.N; a redirect loop,
// a tag with a line break or an encoded slash, or a page that answers 200 without redirecting
// stops with exit 1 before any download and any write.
// Breaks when: the tag check loosens (a `m` flag, a `startsWith('v')`, the raw pathname instead of
// the decoded name) or a redirect error escapes as a raw "Error:" line.
// Not covered by: test/cli-release.test.mjs, whose shapes are a 404, a non-tag page, two bad names
// and a dropped connection.
test('release: a redirect loop, a tag with a line break or an encoded slash, and a page with no redirect stop before any download', async () => {
  const shapes = [
    (res) => { res.writeHead(302, { location: '/gh/pe-menezes/vibeflow/releases/latest' }); res.end(); },
    (res) => { res.writeHead(302, { location: '/gh/pe-menezes/vibeflow/releases/tag/v1.23.1%0A' }); res.end(); },
    (res) => { res.writeHead(302, { location: '/gh/pe-menezes/vibeflow/releases/tag/v1.23.1%2F..%2F..%2Fmain' }); res.end(); },
    (res) => { res.writeHead(302, { location: '/gh/pe-menezes/vibeflow/releases/tag/v1.23.1/' }); res.end(); },
    (res) => { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html>latest</html>'); },
  ];
  for (const [index, latest] of shapes.entries()) {
    const server = await startServer({ latest });
    const workspace = makeWorkspace();
    try {
      writeIn(workspace.project, 'AGENTS.md', MINE);
      const before = snapshot(workspace.project);
      const result = await runRelease(workspace, server, ['--cursor']);
      assert.equal(result.status, 1, `shape ${index}\n${result.out}`);
      assert.match(result.out, /latest release/, result.out);
      assert.match(result.out, /Nothing was written/, result.out);
      assert.ok(!result.out.includes('Error:'), `a raw error\n${result.out}`);
      assert.deepEqual(server.requests.filter((path) => !path.startsWith('gh/')), [], `shape ${index} downloaded`);
      assert.deepEqual(snapshot(workspace.project), before);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  }
});

// Contract: the version recorded is the plugin's at the base that was downloaded, read from its
// plugin.json, not a constant of the installer nor the repository the installer was packed from.
// Breaks when: the version comes from cli/package.json, a constant, or a plugin.json read from disk.
// Not covered by: test/cli-release.test.mjs, where the base serves this repository's own
// plugin.json, so the version it records equals any local reading.
test('record: the version recorded and logged is the one in the downloaded plugin.json', async () => {
  const server = await startServer({ overrides: { [PLUGIN_MANIFEST]: JSON.stringify({ name: 'vibeflow', version: '9.8.7' }) } });
  const workspace = makeWorkspace();
  try {
    const result = await runRelease(workspace, server, ['--copilot']);
    assert.equal(result.status, 0, result.out);
    assert.deepEqual(registryOf(workspace.project), { copilot: { version: '9.8.7', source: TAG, installer: CLI_VERSION } });
    assert.match(result.out, /Vibeflow 9\.8\.7, from v1\.23\.1/, result.out);
    const again = await runRelease(workspace, server, ['--copilot']);
    assert.equal(again.status, 0, again.out);
    assert.match(again.out, /Vibeflow 9\.8\.7 already installed for Copilot, from v1\.23\.1/, again.out);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

// ---- the record and the rerun

// Contract: a project installed by an older installer (every edition file, no record) rerun with
// --force gets the edition's files from the release, keeps the user's AGENTS.md text above the
// block, and gains the record, so the next plain run names the version.
// Breaks when: --force over an unrecorded install stops like a plain run, or writes no record.
// Not covered by: test/cli-release.test.mjs, whose --force case starts from a lone marker.
test('record: an install by an older installer, rerun with --force, is refreshed, keeps the user text and gains the record', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    const first = await runRelease(workspace, server, ['--cursor']);
    assert.equal(first.status, 0, first.out);
    rmSync(join(workspace.project, '.vibeflow'), { recursive: true });
    writeFileSync(join(workspace.project, '.cursor/rules/vibeflow.mdc'), 'from 0.18\n');
    writeFileSync(join(workspace.project, 'AGENTS.md'), MINE + readFileSync(join(workspace.project, 'AGENTS.md'), 'utf8'));
    const plain = await runRelease(workspace, server, ['--cursor']);
    assert.equal(plain.status, 0, plain.out);
    assert.match(plain.out, /older installer/, plain.out);
    const forced = await runRelease(workspace, server, ['--cursor', '--force']);
    assert.equal(forced.status, 0, forced.out);
    assert.equal(readFileSync(join(workspace.project, '.cursor/rules/vibeflow.mdc'), 'utf8'), readFileSync(join(ROOT, 'cursor/rules/vibeflow.mdc'), 'utf8'));
    const agents = readFileSync(join(workspace.project, 'AGENTS.md'), 'utf8');
    assert.ok(agents.startsWith(MINE), agents);
    assert.equal(agents.split('<!-- vibeflow:start -->').length, 2, agents);
    assert.equal(registryOf(workspace.project).cursor.source, TAG);
    const after = await runRelease(workspace, server, ['--cursor']);
    assert.match(after.out, /already installed for Cursor, from v1\.23\.1/, after.out);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

// Contract: two editions in one project each keep their entry; reinstalling one with --force
// rewrites its own entry and leaves the other's byte for byte, whatever the other entry holds.
// Breaks when: the record is rebuilt from the editions found on disk or from the current run alone.
// Not covered by: test/cli-release.test.mjs, which installs two editions but reinstalls neither.
test('record: reinstalling one of two editions with --force keeps the other entry as it was', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    assert.equal((await runRelease(workspace, server, ['--cursor'])).status, 0);
    assert.equal((await runRelease(workspace, server, ['--opencode'])).status, 0);
    const record = registryOf(workspace.project);
    const older = { ...record, cursor: { version: '1.20.0', source: 'v1.20.0', installer: '0.17.0', note: 'kept' } };
    writeFileSync(join(workspace.project, '.vibeflow/install.json'), JSON.stringify(older));
    const forced = await runRelease(workspace, server, ['--opencode', '--force']);
    assert.equal(forced.status, 0, forced.out);
    const after = registryOf(workspace.project);
    assert.deepEqual(after.cursor, older.cursor);
    assert.deepEqual(after.opencode, record.opencode);
    assert.deepEqual(Object.keys(after).sort(), ['cursor', 'opencode']);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

// Contract: a record that cannot be read as a JSON object (a folder, a BOM before the JSON, a file
// it cannot open) stops the install with exit 1, names the record and changes nothing; it never
// crashes with a raw error and never writes a new record over it.
// Breaks when: a read error escapes parseRegistry (a raw "Error:" line) or is read as an empty record.
// Not covered by: test/cli-release.test.mjs, whose bad records are three texts readable as UTF-8.
test('record: a record that is a folder, starts with a BOM or cannot be read stops with exit 1 and changes nothing', async () => {
  for (const shape of ['folder', 'bom', 'unreadable']) {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      const path = join(workspace.project, '.vibeflow/install.json');
      if (shape === 'folder') mkdirSync(path, { recursive: true });
      else writeIn(workspace.project, '.vibeflow/install.json', shape === 'bom' ? '\ufeff{"cursor":{"version":"1.0.0"}}' : '{}');
      const before = snapshot(workspace.project);
      if (shape === 'unreadable') chmodSync(path, 0o000);
      for (const args of [['--copilot'], ['--copilot', '--force']]) {
        const result = await runRelease(workspace, server, args);
        assert.equal(result.status, 1, `${shape} ${args.join(' ')}\n${result.out}`);
        assert.match(result.out, /install\.json/, result.out);
        assert.ok(!result.out.includes('Error:'), `a raw error\n${result.out}`);
        assert.deepEqual(server.requests, [], `${shape}: asked the network`);
      }
      if (shape === 'unreadable') chmodSync(path, 0o644);
      assert.deepEqual(snapshot(workspace.project), before);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  }
});

// ---- the user's files

// Contract: an empty AGENTS.md is the user's file, read as UTF-8 and given the block, with exit 0.
// Breaks when: the empty text is read as "no file" in one place and as a file in another, so the
// install throws or skips AGENTS.md.
// Not covered by: test/cli-release.test.mjs, whose AGENTS.md always has text.
test('user files: an empty AGENTS.md gains the block and the install records it', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    writeIn(workspace.project, 'AGENTS.md', '');
    const result = await runRelease(workspace, server, ['--cursor']);
    assert.equal(result.status, 0, result.out);
    const agents = readFileSync(join(workspace.project, 'AGENTS.md'), 'utf8');
    assert.ok(agents.startsWith('<!-- vibeflow:start -->'), agents);
    assert.equal(registryOf(workspace.project).cursor.source, TAG);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

// Contract: a read-only AGENTS.md is a write that fails: exit 1, AGENTS.md named, no "Done!", no
// record, and the AGENTS.md bytes as they were.
// Breaks when: the write loop logs the failure and goes on (the old behavior) or records the install.
// Not covered by: test/cli-release.test.mjs, whose failing write is a stand-in writeFileSync, not a
// file the user made read-only.
test('user files: a read-only AGENTS.md ends with exit 1, names it, writes no record and keeps its bytes', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    writeIn(workspace.project, 'AGENTS.md', MINE);
    chmodSync(join(workspace.project, 'AGENTS.md'), 0o444);
    const result = await runRelease(workspace, server, ['--cursor']);
    assert.equal(result.status, 1, result.out);
    assert.ok(result.out.split('\n').some((line) => line.includes('AGENTS.md') && /EACCES/.test(line)), result.out);
    assert.ok(!result.out.includes('Done!'), result.out);
    assert.ok(!existsSync(join(workspace.project, '.vibeflow/install.json')), result.out);
    assert.equal(readFileSync(join(workspace.project, 'AGENTS.md'), 'utf8'), MINE);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

// Contract: an install that stopped at a failed write (here a read-only AGENTS.md, after every
// edition and kit file was written) is not called installed by the next plain run: the run says
// the install stopped part way, points to --force and exits 1, as the cut-install state does.
// Breaks when: (open) installState counts only the edition's own files, so with all of them on disk
// and no record the rerun answers "already installed ... by an older installer", exit 0, for an
// install this same installer left unfinished one run before.
// Not covered by: test/cli-release.test.mjs, whose failed-write cases never run a second time.
test('user files: after a write that failed, a plain rerun does not call the install complete', { todo: 'installState reads a project with every edition file and no record as an older install, so an install stopped at AGENTS.md or in the kit reruns as "already installed", exit 0' }, async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    writeIn(workspace.project, 'AGENTS.md', MINE);
    chmodSync(join(workspace.project, 'AGENTS.md'), 0o444);
    const first = await runRelease(workspace, server, ['--cursor']);
    assert.equal(first.status, 1, first.out);
    const again = await runRelease(workspace, server, ['--cursor']);
    assert.ok(!/already installed/.test(again.out), again.out);
    assert.equal(again.status, 1, again.out);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

// Contract: every write the install makes stays in the project, the record included: a .vibeflow
// folder that is a link out of the project, or an install.json with a second name, refuses the
// whole install before any download, with --force too.
// Breaks when: REGISTRY leaves the list of writes the confinement checks.
// Not covered by: test/cli-release.test.mjs, which has no link; test/cli-kit.test.mjs checks the
// links of the edition files, AGENTS.md and .gitignore, written before the record existed.
test('confinement: a .vibeflow folder linked out of the project, or a hard-linked install.json, refuses the whole install', async () => {
  for (const shape of ['symlink', 'hardlink']) {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      const outside = join(workspace.root, 'outside');
      mkdirSync(outside);
      if (shape === 'symlink') symlinkSync(outside, join(workspace.project, '.vibeflow'));
      else {
        writeFileSync(join(outside, 'other.json'), '{}');
        mkdirSync(join(workspace.project, '.vibeflow'));
        linkSync(join(outside, 'other.json'), join(workspace.project, '.vibeflow/install.json'));
      }
      const before = snapshot(workspace.project);
      const outsideBefore = snapshot(outside);
      for (const args of [['--cursor'], ['--cursor', '--force']]) {
        const result = await runRelease(workspace, server, args);
        assert.equal(result.status, 1, `${shape} ${args.join(' ')}\n${result.out}`);
        assert.match(result.out, /install\.json/, result.out);
        assert.match(result.out, /Nothing was installed/, result.out);
        assert.deepEqual(server.requests.filter((path) => path.startsWith('raw/') && !path.endsWith('plugin.json') && !path.endsWith('manifest.json')), [], 'downloaded edition files');
      }
      assert.deepEqual(snapshot(workspace.project), before);
      assert.deepEqual(snapshot(outside), outsideBefore);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  }
});

// Contract: a project folder whose path has a space and accented letters installs and records,
// and AGENTS.md text with accents and a BOM keeps its bytes.
// Breaks when: a path is passed through a URL or a shell (an unescaped space, a percent-encoded
// accent), or the user text is decoded twice.
// Not covered by: test/cli-release.test.mjs, whose projects sit under a plain ASCII temp name.
test('paths: a project under a name with a space and accents installs, records and keeps the user bytes', async () => {
  const server = await startServer();
  const workspace = makeWorkspace('meu projeto ação');
  try {
    const mine = Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from('# Ação\n\nRésumé.\n', 'utf8')]);
    writeIn(workspace.project, 'AGENTS.md', mine);
    const result = await runRelease(workspace, server, ['--opencode']);
    assert.equal(result.status, 0, result.out);
    assert.ok(readFileSync(join(workspace.project, 'AGENTS.md')).subarray(0, mine.length).equals(mine));
    assert.equal(registryOf(workspace.project).opencode.source, TAG);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});

// ---- the state without a record, at its edges

// the edition files the CLI lists, read from its source
function editionFiles(edition) {
  const src = readFileSync(join(ROOT, 'cli/index.js'), 'utf8');
  const name = { copilot: 'COPILOT_FILES', cursor: 'CURSOR_FILES' }[edition];
  const begin = src.indexOf(`\nconst ${name} = [`);
  assert.ok(begin >= 0, `cli/index.js has const ${name}`);
  return [...src.slice(begin, src.indexOf('\n];\n', begin)).matchAll(/dest: '([^']+)'/g)].map((m) => m[1]);
}

// Contract: without a record, one edition file missing is already an install that stopped part
// way: exit 1, "1 of N" named, --force pointed to, nothing fetched or written.
// Breaks when: the count that reads as complete loosens by one (`missing <= 1`, a `- 1` on the
// list), so a cut that lost the last file reads as installed with exit 0.
// Not covered by: test/cli-release.test.mjs, whose partial case drops five files (sabotage
// `missing === 0` -> `missing <= 1` passed every test of the slice).
test('state: without a record, a single missing edition file is a partial install, exit 1', async () => {
  for (const edition of ['cursor', 'copilot']) {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      const files = editionFiles(edition);
      for (const dest of files.slice(0, -1)) writeIn(workspace.project, dest, 'from an install cut short\n');
      const before = snapshot(workspace.project);
      const result = await runRelease(workspace, server, [`--${edition}`]);
      assert.equal(result.status, 1, result.out);
      assert.ok(result.out.includes(`1 of ${files.length}`), result.out);
      assert.match(result.out, /--force/, result.out);
      assert.ok(!/already installed/.test(result.out), result.out);
      assert.deepEqual(server.requests, []);
      assert.deepEqual(snapshot(workspace.project), before);
    } finally {
      workspace.cleanup();
      await server.close();
    }
  }
});

// Contract: Copilot's old-layout marker reads as an older install only when none of the current
// layout's files is there; the old marker beside some current files is a cut install, exit 1.
// Breaks when: the legacy marker alone decides (`legacy` instead of `legacy && none there`), so a
// current install cut short in a project that once had the old layout reads as installed.
// Not covered by: test/cli-release.test.mjs, which never puts the old marker in a project.
test('state: Copilot\'s old-layout marker beside some current files is a partial install, exit 1', async () => {
  const server = await startServer();
  const workspace = makeWorkspace();
  try {
    writeIn(workspace.project, '.github/prompts/vibeflow/vibeflow-analyze.prompt.md', 'old layout\n');
    const files = editionFiles('copilot');
    for (const dest of files.slice(0, 3)) writeIn(workspace.project, dest, 'cut short\n');
    const result = await runRelease(workspace, server, ['--copilot']);
    assert.equal(result.status, 1, result.out);
    assert.ok(result.out.includes(`${files.length - 3} of ${files.length}`), result.out);
    rmSync(join(workspace.project, '.github/prompts/vibeflow-analyze.prompt.md'));
    for (const dest of files.slice(1, 3)) rmSync(join(workspace.project, dest));
    const legacyOnly = await runRelease(workspace, server, ['--copilot']);
    assert.equal(legacyOnly.status, 0, legacyOnly.out);
    assert.match(legacyOnly.out, /older installer/, legacyOnly.out);
  } finally {
    workspace.cleanup();
    await server.close();
  }
});
