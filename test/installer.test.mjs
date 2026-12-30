// What setup-vibeflow does to a person's project: the real cli/index.js, run as a program in a
// scratch folder, downloading this repository from a server on this machine. The CI installs no
// package, so a stand-in for picocolors sits beside the copy that runs.

import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFileSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, win32 } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const VERSION = JSON.parse(read('plugins/vibeflow/.claude-plugin/plugin.json')).version;
const INSTALLER = JSON.parse(read('cli/package.json')).version;

const COMMANDS = ['analyze', 'audit', 'discover', 'gen-spec', 'hotfix', 'implement', 'prompt-pack', 'quick', 'stats', 'teach'];
const MARKER = '# Vibeflow — installed + generated (remove to track in git)';
const START = '<!-- vibeflow:start -->';
const END = '<!-- vibeflow:end -->';

// What each edition writes, by where it comes from, with its lines in .gitignore, and what 1.32.0 had
// that 2.0 does not, with the lines it had.
const EDITIONS = {
  copilot: {
    folder: '.github',
    files: {
      ...Object.fromEntries(COMMANDS.map((name) => [`.github/skills/vibeflow-${name}/SKILL.md`, `copilot/github/skills/vibeflow-${name}/SKILL.md`])),
      '.github/instructions/vibeflow/vibeflow.instructions.md': 'copilot/github/instructions/vibeflow/vibeflow.instructions.md',
    },
    ignored: ['.github/skills/vibeflow-*/', '.github/instructions/vibeflow/'],
    old: {
      '.github/agents/vibeflow-architect.agent.md': 'You think, plan, and document.\n',
      ...Object.fromEntries(COMMANDS.map((name) => [`.github/prompts/vibeflow-${name}.prompt.md`, 'the prompt of 1.x\n'])),
    },
    oldKit: '.github/vibeflow/loop',
    ignored1x: ['.github/prompts/vibeflow-*.prompt.md', '.github/agents/vibeflow-architect.agent.md', '.github/instructions/vibeflow/', '.github/vibeflow/'],
  },
  cursor: {
    folder: '.cursor',
    files: {
      '.cursor/rules/vibeflow.mdc': 'cursor/rules/vibeflow.mdc',
      ...Object.fromEntries(COMMANDS.map((name) => [`.cursor/skills/vibeflow-${name}/SKILL.md`, `cursor/skills/vibeflow-${name}/SKILL.md`])),
    },
    ignored: ['.cursor/rules/vibeflow.mdc', '.cursor/skills/vibeflow-*/'],
    old: { '.cursor/rules/vibeflow-architect.mdc': 'You think, plan, and document.\n' },
    oldKit: '.cursor/skills/vibeflow-implement/loop',
    ignored1x: ['.cursor/rules/vibeflow.mdc', '.cursor/rules/vibeflow-architect.mdc', '.cursor/skills/vibeflow-*/'],
  },
  opencode: {
    folder: '.opencode',
    files: {
      ...Object.fromEntries(COMMANDS.map((name) => [`.opencode/commands/vibeflow-${name}.md`, `opencode/commands/vibeflow-${name}.md`])),
      ...Object.fromEntries(COMMANDS.map((name) => [`.opencode/skills/${name}/SKILL.md`, `plugins/vibeflow/skills/${name}/SKILL.md`])),
    },
    ignored: ['.opencode/commands/vibeflow-*.md', ...COMMANDS.map((name) => `.opencode/skills/${name}/`)],
    old: {
      '.opencode/agents/architect.md': '---\ndescription: "Senior software architect and technical PM. Use when planning features, making architectural decisions, reviewing specs."\nmode: primary\n---\nYou think, plan, and document.\n',
      '.opencode/agents/executor.md': '---\ndescription: "Executor for one part of a Vibeflow feature in the execution loop. Use when the orchestrator dispatches an executor or fix round."\nmode: subagent\n---\n# Executor\n',
      '.opencode/agents/auditor.md': '---\ndescription: "Independent auditor for one part of a Vibeflow feature. Use when a part\'s work is done and needs an audit."\nmode: subagent\n---\n# Auditor\n',
    },
    oldKit: '.opencode/skills/implement/loop',
    ignored1x: ['.opencode/agents/architect.md', '.opencode/agents/executor.md', '.opencode/agents/auditor.md', '.opencode/commands/vibeflow-*.md', ...COMMANDS.map((name) => `.opencode/skills/${name}/`)],
  },
};
const NAMES = Object.keys(EDITIONS);
const block = (...lines) => [MARKER, ...lines].join('\n') + '\n';
const aloneBlock = (edition) => block('.vibeflow/', ...EDITIONS[edition].ignored);

// --- A server, a scratch copy of the installer, a project ---

// Serves this repository until the end of the file, and keeps what was asked. `answer(path, n)` may
// answer in its place: a text, a status, or 'cut' to drop the connection as a network that goes
// down does.
const servers = [];
async function serve(answer = () => undefined) {
  const asked = [];
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url).slice(1);
    asked.push(path);
    const given = answer(path, asked.length);
    if (given === 'cut') return req.socket.destroy();
    if (typeof given === 'function') return given(res);
    const file = join(ROOT, path);
    const found = given === undefined && existsSync(file) && statSync(file).isFile();
    res.writeHead(typeof given === 'number' ? given : typeof given === 'string' || found ? 200 : 404);
    return res.end(typeof given === 'string' ? given : found ? readFileSync(file) : '');
  });
  servers.push(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, asked };
}

let scratch;
let repo;
before(async () => {
  scratch = realpathSync(mkdtempSync(join(tmpdir(), 'vibeflow-installer-')));
  put(scratch, { 'cli/node_modules/picocolors/index.js': 'module.exports = new Proxy({}, { get: () => String });\n', 'home/.keep': '' });
  for (const file of ['index.js', 'package.json']) copyFileSync(join(ROOT, 'cli', file), join(scratch, 'cli', file));
  repo = await serve();
});
after(() => {
  for (const server of servers) server.close();
  rmSync(scratch, { recursive: true, force: true });
});

function put(root, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}

let projects = 0;
function project(files = {}) {
  projects += 1;
  const root = join(scratch, `project ${projects}`);
  mkdirSync(root);
  put(root, files);
  return root;
}

// Every file under a folder with its bytes. A link is an entry and is not followed.
function tree(root) {
  const out = {};
  const walk = (folder) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      const full = join(folder, entry.name);
      if (entry.name === '.git') continue;
      if (entry.isDirectory()) walk(full);
      else out[relative(root, full)] = entry.isSymbolicLink() ? 'a link' : readFileSync(full, 'latin1');
    }
  };
  walk(root);
  return out;
}
const text = (root, path) => readFileSync(join(root, path), 'utf8');

const clean = () => ({ ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_'))), HOME: join(scratch, 'home'), GIT_CONFIG_NOSYSTEM: '1' });

function setup(cwd, args, { base = repo.url, env = {} } = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [join(scratch, 'cli/index.js'), ...args], { cwd, env: { ...clean(), VIBEFLOW_BASE_URL: base, ...env } });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    child.on('close', (status) => resolve({ status, out }));
  });
}
async function works(cwd, args, options) {
  const result = await setup(cwd, args, options);
  assert.equal(result.status, 0, result.out);
  return result.out;
}
// The run stops with exit 1, says why, and the project stays byte for byte.
async function refuses(cwd, args, why, options) {
  const before = tree(cwd);
  const result = await setup(cwd, args, options);
  assert.equal(result.status, 1, result.out);
  assert.match(result.out, why);
  assert.deepEqual(tree(cwd), before, result.out);
  return result.out;
}

function sh(cwd, command) {
  const result = spawnSync('sh', ['-c', command], { cwd, env: clean(), encoding: 'utf8' });
  assert.equal(result.status, 0, `${command}\n${result.stdout}${result.stderr}`);
  return result.stdout;
}
const commit = (cwd) => sh(cwd, 'git add -A && git -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -qm x');
const seenByGit = (cwd) => sh(cwd, 'git status --porcelain -uall').split('\n').filter(Boolean).map((line) => line.slice(3));

// --- A first install ---

describe('a first install', { concurrency: true }, () => {
  for (const edition of NAMES) {
    test(`--${edition} writes the ten commands, and nothing that points to a file that is not there`, async () => {
      const root = project();
      assert.ok((await works(root, [`--${edition}`])).includes(`setup-vibeflow ${INSTALLER}`), 'it says which installer ran');
      const { files } = EDITIONS[edition];
      for (const [dest, src] of Object.entries(files)) assert.equal(text(root, dest), read(src), dest);
      assert.deepEqual(Object.keys(tree(root)).sort(), [...Object.keys(files), '.gitignore', '.vibeflow/install.json', 'AGENTS.md'].sort());
      assert.deepEqual(JSON.parse(text(root, '.vibeflow/install.json')), { [edition]: { version: VERSION, source: repo.url, installer: INSTALLER } });
      assert.equal(text(root, '.gitignore'), aloneBlock(edition));
      const lost = [];
      for (const path of [...Object.keys(files), 'AGENTS.md']) {
        const content = text(root, path);
        for (const [, name] of content.matchAll(/`\/?vibeflow-([a-z-]+)/g)) if (!COMMANDS.includes(name)) lost.push(`${path}: vibeflow-${name}`);
        for (const [, pointed] of content.matchAll(/`(\.(?:github|cursor|opencode)\/[^`]*)`/g)) {
          for (const name of COMMANDS) if (!existsSync(join(root, pointed.replace('<command>', name)))) lost.push(`${path}: ${pointed}`);
        }
      }
      assert.deepEqual(lost, []);
    });

    test(`--${edition} alone stays out of git; with --team its files and what the project shares go in, and the papers of each delivery stay out`, async () => {
      const papers = { '.vibeflow/specs/x.md': 'x', '.vibeflow/prds/x.md': 'x', '.vibeflow/audits/x.md': 'x', '.vibeflow/prompt-packs/x.md': 'x' };
      const shared = { '.vibeflow/index.md': 'x', '.vibeflow/rules.md': 'x' };
      const alone = project({ ...papers, ...shared });
      sh(alone, 'git init -q');
      await works(alone, [`--${edition}`]);
      assert.deepEqual(seenByGit(alone).sort(), ['.gitignore', 'AGENTS.md']);

      const team = project({ ...papers, ...shared });
      sh(team, 'git init -q');
      const out = await works(team, [`--${edition}`, '--team']);
      const expected = [...Object.keys(EDITIONS[edition].files), 'AGENTS.md', '.vibeflow/.gitignore', '.vibeflow/install.json', ...Object.keys(shared)].sort();
      assert.deepEqual(seenByGit(team).sort(), expected);
      sh(team, out.split('\n').find((line) => line.includes('git add'))); // the command it prints works as printed
      assert.deepEqual(sh(team, 'git diff --cached --name-only').trim().split('\n').sort(), expected);
    });
  }

  test('two editions share the project: one block in .gitignore, one in AGENTS.md, one record each', async () => {
    const root = project();
    await works(root, ['--copilot']);
    await works(root, ['--cursor']);
    assert.equal(text(root, '.gitignore'), block('.vibeflow/', ...EDITIONS.copilot.ignored, ...EDITIONS.cursor.ignored));
    assert.equal(text(root, 'AGENTS.md').split(START).length, 2);
    assert.deepEqual(Object.keys(JSON.parse(text(root, '.vibeflow/install.json'))), ['copilot', 'cursor']);
  });

  test('a file of the project with the name of a skill of OpenCode stays, and Vibeflow goes around it', async () => {
    const root = project({ '.opencode/skills/audit/SKILL.md': 'ours\n' });
    assert.match(await works(root, ['--opencode']), /skills\/audit\/SKILL\.md \(exists, skipped\)/);
    assert.equal(text(root, '.opencode/skills/audit/SKILL.md'), 'ours\n');
  });
});

// --- Coming from 1.x ---

// A project as 1.32.0 left it: the commands with their old text, which in Copilot were prompts, the
// agents, the kit, the old lines in .gitignore and the old block in AGENTS.md.
const KIT = ['README.md', 'orchestrator.md', 'roles/auditor.md', 'scripts/preflight.mjs', 'analyze/rules.md'];
const TEAM_1X = ['# Vibeflow: the knowledge base is versioned; the papers of one feature are not.', '/*', '!/.gitignore', '!/index.md', '!/conventions.md', '!/decisions.md', '!/rules.md', '!/patterns/', '!/hotfixes/', '!/loop/', '/loop/*', '!/loop/config.md', '!/install.json', ''].join('\n');
function from1x(edition, { team = false } = {}) {
  const { files, old, oldKit, ignored1x } = EDITIONS[edition];
  return {
    ...Object.fromEntries(Object.keys(files).filter((path) => !path.startsWith('.github/skills/')).map((path) => [path, 'the text of 1.x\n'])),
    ...old,
    ...Object.fromEntries(KIT.map((file) => [`${oldKit}/${file}`, 'the kit of 1.x\n'])),
    'AGENTS.md': `${START}\n## Vibeflow Methodology\n\nanalyze → discover → gen-spec\n${END}\n`,
    ...(team ? { '.vibeflow/.gitignore': TEAM_1X } : { '.gitignore': block('.vibeflow/', ...ignored1x) }),
    '.vibeflow/install.json': JSON.stringify({ [edition]: { version: '1.32.0', source: 'v1.32.0', installer: '0.19.1' } }),
  };
}

describe('coming from 1.x', { concurrency: true }, () => {
  for (const edition of NAMES) {
    for (const mode of [[], ['--team']]) {
      test(`--${edition} ${[...mode, '--force'].join(' ')} leaves the project as a first install would, with what is the person's as it was`, async () => {
        const { folder, old, oldKit } = EDITIONS[edition];
        const theirs = {
          [`${folder}/agents/mine.md`]: 'mine\n',
          [`${folder}/skills/mine/SKILL.md`]: 'mine\n',
          [`${folder}/prompts/mine.prompt.md`]: 'mine\n',
          [`${oldKit}/my-notes.md`]: 'mine\n',
          '.vibeflow/index.md': 'mine\n',
          '.vibeflow/patterns/api.md': 'mine\n',
          ...(edition === 'opencode' ? { '.opencode/agents/architect.md': '---\ndescription: "Our architect, who reads the Vibeflow spec"\n---\n' } : {}),
        };
        const fresh = project(theirs);
        await works(fresh, [`--${edition}`, ...mode]);
        const root = project({ ...from1x(edition, { team: mode.length > 0 }), ...theirs });
        const out = await works(root, [`--${edition}`, ...mode, '--force']);
        assert.deepEqual(tree(root), tree(fresh));
        for (const path of [...Object.keys(old), ...KIT.map((file) => `${oldKit}/${file}`)]) assert.ok(path in theirs || out.includes(`${path} (removed`), `${path} is not named\n${out}`);
        assert.ok(!existsSync(join(root, oldKit, 'scripts')), 'no empty folder stays');
        const after = tree(root);
        await works(root, [`--${edition}`, ...mode, '--force']);
        assert.deepEqual(tree(root), after, 'a second run changes nothing');
      });
    }
  }

  test('without --force it says which version is there, writes nothing and asks nothing of the network', async () => {
    const own = await serve();
    for (const edition of NAMES) {
      const root = project(from1x(edition));
      const before = tree(root);
      assert.match(await works(root, [`--${edition}`], { base: own.url }), new RegExp(`1\\.32\\.0 is already installed[^]*--${edition} --force`));
      assert.deepEqual(tree(root), before);
    }
    assert.deepEqual(own.asked, []);
  });

  test('in .gitignore the lines of 1.x give their place to the ones of 2.0, or leave with --team, and the rest stays byte for byte', async () => {
    for (const edition of NAMES) {
      const before = `.env\r\n${block('.vibeflow/', ...EDITIONS[edition].ignored1x).replaceAll('\n', '\r\n')}\r\ndist/`;
      for (const [mode, after] of [[[], `.env\r\n${aloneBlock(edition).replaceAll('\n', '\r\n')}\r\ndist/`], [['--team'], '.env\r\n\r\ndist/']]) {
        const root = project({ ...from1x(edition), '.gitignore': before });
        await works(root, [`--${edition}`, ...mode, '--force']);
        assert.equal(text(root, '.gitignore'), after);
      }
    }
  });

  // Whoever took that line out of the block did it to have the commands in git.
  test('without the line of the prompts in .gitignore, the skills of Copilot do not get one either', async () => {
    const root = project({ ...from1x('copilot'), '.gitignore': block('.vibeflow/', ...EDITIONS.copilot.ignored1x.slice(1)) });
    await works(root, ['--copilot', '--force']);
    assert.equal(text(root, '.gitignore'), block('.vibeflow/', '.github/instructions/vibeflow/'));
  });

  test('one edition is updated and the other one stays as it was', async () => {
    const root = project({ ...from1x('copilot'), ...from1x('cursor'), '.vibeflow/install.json': '{"copilot":{"version":"1.32.0"},"cursor":{"version":"1.32.0"}}' });
    const copilot = Object.entries(tree(root)).filter(([path]) => path.startsWith('.github/'));
    await works(root, ['--cursor', '--force']);
    assert.deepEqual(Object.entries(tree(root)).filter(([path]) => path.startsWith('.github/')), copilot);
    assert.equal(JSON.parse(text(root, '.vibeflow/install.json')).copilot.version, '1.32.0');
  });

  test('in a team, the two commands it prints leave nothing of 1.x in git', async () => {
    for (const edition of NAMES) {
      const root = project(from1x(edition, { team: true }));
      sh(root, 'git init -q');
      commit(root);
      const out = await works(root, [`--${edition}`, '--team', '--force']);
      for (const line of out.split('\n').filter((l) => /^\s+git /.test(l))) sh(root, line);
      assert.deepEqual(sh(root, 'git status --porcelain -uall').split('\n').filter((line) => line && line[1] !== ' '), [], 'nothing is left to stage');
      assert.deepEqual(sh(root, 'git ls-files').split('\n').filter((path) => path in EDITIONS[edition].old || path.includes('/loop/')), []);
    }
  });

  test('a team .gitignore that the person changed stays', async () => {
    const root = project({ ...from1x('cursor', { team: true }), '.vibeflow/.gitignore': `${TEAM_1X}!/specs/\n` });
    await works(root, ['--cursor', '--team', '--force']);
    assert.equal(text(root, '.vibeflow/.gitignore'), `${TEAM_1X}!/specs/\n`);
  });
});

// --- Never outside the project ---

describe('a path that leads out of the project stops the install before anything is asked or written', { concurrency: true }, () => {
  const shapes = {
    'a folder on the way': (root, out) => symlinkSync(out, join(root, '.cursor')),
    'AGENTS.md': (root, out) => symlinkSync(join(out, 'theirs.md'), join(root, 'AGENTS.md')),
    'a file that is not there yet': (root, out) => { mkdirSync(join(root, '.cursor/rules'), { recursive: true }); symlinkSync(join(out, 'new.mdc'), join(root, '.cursor/rules/vibeflow.mdc')); },
    'the folder of the record': (root, out) => symlinkSync(out, join(root, '.vibeflow')),
    // The file system applies `..` where the link really leads: this one is outside/theirs.md.
    'a link and then ..': (root, out) => { mkdirSync(join(out, 'deep')); symlinkSync(join(out, 'deep'), join(root, 'bridge')); symlinkSync('bridge/../theirs.md', join(root, 'AGENTS.md')); },
    'the kit of 1.x that --force would take out': (root, out) => { put(out, { 'README.md': 'theirs\n' }); mkdirSync(join(root, '.cursor/skills/vibeflow-implement'), { recursive: true }); symlinkSync(out, join(root, '.cursor/skills/vibeflow-implement/loop')); },
    'a hard link': (root, out) => linkSync(join(out, 'theirs.md'), join(root, 'AGENTS.md')),
    'a loop of links': (root) => { symlinkSync('b', join(root, '.cursor')); symlinkSync('.cursor', join(root, 'b')); },
  };
  for (const [name, make] of Object.entries(shapes)) {
    test(name, async () => {
      const own = await serve();
      const outside = project({ 'theirs.md': 'theirs\n' });
      const root = project();
      make(root, outside);
      const before = tree(outside);
      await refuses(root, ['--cursor', '--force'], /outside the project|hard link|loop of links/, { base: own.url });
      assert.deepEqual(tree(outside), before);
      assert.deepEqual(own.asked, []);
    });
  }

  test('a link that stays inside is followed', async () => {
    const root = project({ 'CLAUDE.md': '# Mine\n' });
    symlinkSync('CLAUDE.md', join(root, 'AGENTS.md'));
    await works(root, ['--cursor']);
    assert.ok(text(root, 'CLAUDE.md').startsWith('# Mine\n') && text(root, 'CLAUDE.md').includes(START));
  });

  // The CI runs on Linux, so the function that decides runs here under Windows path rules, with a
  // stand-in for the two calls it makes to the file system.
  test('under Windows path rules too', () => {
    const src = read('cli/index.js');
    const begin = src.indexOf('\nfunction confinement(');
    const confinement = new Function(`${src.slice(begin, src.indexOf('\n}\n', begin) + 3)}\nreturn confinement;`)();
    const cwd = 'C:\\Users\\x\\proj';
    const leads = (links, dest = 'AGENTS.md') => {
      const { landsOutside } = confinement(win32, {
        lstatSync: (path) => ({ isSymbolicLink: () => path in links }),
        readlinkSync: (path) => links[path],
      });
      return landsOutside(cwd, cwd, dest);
    };
    for (const target of ['C:\\Users\\x\\out\\a.md', '..\\out\\a.md', 'C:/Users/x/out/a.md', '\\Users\\x\\out\\a.md', 'D:\\shared\\a.md', '\\\\srv\\share\\a.md']) {
      assert.match(leads({ [`${cwd}\\AGENTS.md`]: target }) || '', /outside the project/, target);
    }
    assert.match(leads({ [`${cwd}\\.cursor`]: 'D:\\x' }, '.cursor/rules/vibeflow.mdc'), /^\.cursor leads to D:\\x/);
    assert.equal(leads({ [`${cwd}\\AGENTS.md`]: 'CLAUDE.md' }), null);
    assert.equal(leads({}), null);
  });
});

// --- The network ---

describe('the network', { concurrency: true }, () => {
  for (const [name, answer, why] of [
    ['goes down at the first download', (path, n) => (n === 1 ? 'cut' : undefined), /Failed to download/],
    ['goes down in the middle', (path) => (path.includes('hotfix') ? 'cut' : undefined), /Failed to download \S*hotfix/],
    ['answers with an error at the last download', (path) => (path === 'copilot/copilot-instructions.md' ? 500 : undefined), /copilot-instructions\.md: 500/],
    ['gives half of a file', (path) => (path.includes('teach') ? (res) => { res.writeHead(200, { 'content-length': 100 }); res.write('half'); setTimeout(() => res.destroy(), 20); } : undefined), /Failed to download \S*teach/],
    ['has a version from before 2.0', (path) => (path.endsWith('.claude-plugin/plugin.json') ? '{"version":"1.32.0"}' : undefined), /1\.32\.0[^]*setup-vibeflow@0\.19\.1 --copilot/],
    ['has no version', (path) => (path.endsWith('.claude-plugin/plugin.json') ? '{}' : undefined), /has no version/],
  ]) {
    test(`${name}: exit 1, and the project stays as it was`, async () => {
      const own = await serve(answer);
      const root = project({ 'AGENTS.md': '# Mine\n', '.github/copilot-instructions.md': '# Mine\n' });
      await refuses(root, ['--copilot'], why, { base: own.url });
    });
  }

  // GitHub is this server, by a module loaded before the installer. Any other host fails.
  const github = (server) => {
    const file = join(scratch, `github-${server.url.split(':').at(-1)}.mjs`);
    writeFileSync(file, `const real = fetch;\nglobalThis.fetch = (url, init) => real(String(url).replace('https://github.com/pe-menezes/vibeflow/', '${server.url}/gh/').replace('https://raw.githubusercontent.com/pe-menezes/vibeflow/', '${server.url}/raw/').replace(/^https:.*/, 'http://127.0.0.1:1/'), init);\n`);
    return { base: '', env: { NODE_OPTIONS: `--import=${pathToFileURL(file).href}` } };
  };
  const release = (to) => (path) => {
    if (path === 'gh/releases/latest') return (res) => { res.writeHead(302, { location: `/gh/${to}` }); res.end(); };
    if (path.startsWith('gh/')) return 'a page';
    return path.startsWith('raw/v2.3.4/') ? read(path.slice('raw/v2.3.4/'.length)) : undefined;
  };

  test('every file comes from the tag of the latest release, never from a branch, and the record names it', async () => {
    const own = await serve(release('releases/tag/v2.3.4'));
    const root = project();
    await works(root, ['--opencode'], github(own));
    assert.deepEqual(own.asked.filter((path) => !path.startsWith('gh/') && !path.startsWith('raw/v2.3.4/')), []);
    assert.equal(JSON.parse(text(root, '.vibeflow/install.json')).opencode.source, 'v2.3.4');
  });

  test('a latest release that is not a version stops the install', async () => {
    for (const to of ['releases', 'releases/tag/nightly', 'releases/tag/v2.3.4-rc.1']) {
      const own = await serve(release(to));
      await refuses(project(), ['--cursor'], /latest release could not be read/, github(own));
      assert.deepEqual(own.asked.filter((path) => path.startsWith('raw/')), []);
    }
  });
});

// --- An install that stops part way ---

describe('an install that stops part way', { concurrency: true }, () => {
  for (const mode of [[], ['--team']]) {
    test(`says so, says so again on the next run, and the command it names finishes it${mode.length ? ', with --team' : ''}`, async () => {
      // A folder where a file has to go: that write fails.
      const root = project({ '.gitignore': 'node_modules/\n', '.cursor/skills/vibeflow-quick/SKILL.md/x': '' });
      const first = await setup(root, ['--cursor', ...mode, '--force']);
      assert.equal(first.status, 1, first.out);
      assert.match(first.out, /vibeflow-quick\/SKILL\.md: EISDIR[^]*stopped part way/);
      assert.ok(!existsSync(join(root, '.vibeflow/install.json')), 'no record');
      const out = await refuses(root, ['--cursor'], /stopped part way/);
      const command = `--cursor ${[...mode, '--force'].join(' ')}`;
      assert.ok(first.out.includes(`setup-vibeflow@latest ${command}`) && out.includes(`setup-vibeflow@latest ${command}`), out);
      rmSync(join(root, '.cursor/skills/vibeflow-quick/SKILL.md'), { recursive: true });
      await works(root, command.split(' '));
      // It was a first install, so it gets what a first install gets.
      assert.equal(text(root, '.gitignore'), `node_modules/\n${mode.length ? '' : aloneBlock('cursor')}`);
      assert.deepEqual(readdirSync(join(root, '.vibeflow')).sort(), mode.length ? ['.gitignore', 'install.json'] : ['install.json']);
    });
  }

  test('files missing: it says how many, exits 1, and --force brings them back', async () => {
    const root = project();
    await works(root, ['--cursor']);
    rmSync(join(root, '.cursor/skills/vibeflow-quick'), { recursive: true });
    await refuses(root, ['--cursor'], /1 of 11 files[^]*--cursor --force/);
    await works(root, ['--cursor', '--force']);
    assert.equal(text(root, '.cursor/skills/vibeflow-quick/SKILL.md'), read('cursor/skills/vibeflow-quick/SKILL.md'));
  });

  test('a clone that carries the record and none of the files is a first install', async () => {
    const root = project({ '.vibeflow/install.json': '{"cursor":{"version":"1.32.0","source":"v1.32.0"}}' });
    await works(root, ['--cursor']);
    assert.equal(text(root, '.gitignore'), aloneBlock('cursor'));
  });

  test('a record that cannot be read stops the install, so the other editions are not lost from it', async () => {
    for (const record of ['{ not json', '[]']) await refuses(project({ '.vibeflow/install.json': record }), ['--cursor', '--force'], /install\.json is not/);
  });
});

// --- The person's own texts ---

describe('the text of the person', { concurrency: true }, () => {
  const theBlock = /<!-- vibeflow:start -->\n## Vibeflow\n[^]*?<!-- vibeflow:end -->/g;
  const example = `\`\`\`\n${START}\nmy example\n${END}\n\`\`\`\n`;
  for (const [name, before, around] of [
    ['a file with text', '# Mine\n\nRun make.', ['# Mine\n\nRun make.\n\n', '\n']],
    ['a file with CRLF and a BOM', '\uFEFF# Mine\r\n\r\nRun make.\r\n', ['\uFEFF# Mine\r\n\r\nRun make.\r\n\n', '\n']],
    ['a block with text on both sides', `# Mine\n\n${START}\nold\n${END}\n\n## After\n`, ['# Mine\n\n', '\n\n## After\n']],
    ['a block that CLI 0.17 wrapped twice', `# Mine\n\n${START}\n${START}\nold\n${END}\n${END}\n${END}\n\n## After\n`, ['# Mine\n\n', '\n\n## After\n']],
    ['an example of the block inside code', `# Mine\n\n${example}`, [`# Mine\n\n${example}\n`, '\n']],
    ['an example inside a fence of tildes that has backticks in it', `~~~\n\`\`\`\n${START}\nmine\n${END}\n~~~\n`, [`~~~\n\`\`\`\n${START}\nmine\n${END}\n~~~\n\n`, '\n']],
    ['an example indented as code', `# Mine\n\n    ${START}\n    mine\n    ${END}\n`, [`# Mine\n\n    ${START}\n    mine\n    ${END}\n\n`, '\n']],
    ['an example of the block above the real one', `${example}\n${START}\nold\n${END}\n`, [`${example}\n`, '\n']],
    ['code left open at the end', '# Mine\n\n```\ncode  \n', ['# Mine\n\n```\ncode  \n```\n\n', '\n']],
    ['an end with no start above it', `${END}\n\nmine\n`, [`${END}\n\nmine\n\n`, '\n']],
  ]) {
    test(`AGENTS.md, ${name}: one block, every other byte as it was, however many times it runs`, async () => {
      const root = project({ 'AGENTS.md': before });
      for (const args of [['--cursor'], ['--cursor', '--force'], ['--cursor', '--force']]) {
        await works(root, args);
        const now = text(root, 'AGENTS.md');
        assert.equal(now.match(theBlock)?.length, 1, now);
        assert.deepEqual(now.split(theBlock), around);
      }
    });
  }

  test('AGENTS.md with a block from before the markers keeps it, and the person is told to delete it', async () => {
    const old = '# Mine\n\n## Vibeflow Methodology\n\ndiscover → analyze\n\n## After\n';
    const root = project({ 'AGENTS.md': old });
    assert.match(await works(root, ['--cursor', '--force']), /! AGENTS\.md .*delete the old one by hand/);
    assert.ok(text(root, 'AGENTS.md').startsWith(`${old}\n${START}\n`));
  });

  test('.github/copilot-instructions.md gets its block only when the project has the file', async () => {
    const root = project({ '.github/copilot-instructions.md': '# Mine\n' });
    await works(root, ['--copilot']);
    assert.ok(text(root, '.github/copilot-instructions.md').startsWith(`# Mine\n\n${START}\n`));
  });

  test('a text that is not UTF-8 stops the install before any write', async () => {
    for (const path of ['AGENTS.md', '.gitignore']) await refuses(project({ [path]: Buffer.from('# Caf\xe9\n', 'latin1') }), ['--cursor', '--force'], /not valid UTF-8/);
  });
});

// --- .gitignore ---

describe('.gitignore', { concurrency: true }, () => {
  const { ignored } = EDITIONS.cursor;
  const first = (before, after) => async () => {
    const root = project({ '.gitignore': before });
    await works(root, ['--cursor']);
    assert.equal(text(root, '.gitignore'), after);
  };
  test('a last line with no line end gets one before the block', first('.env', `.env\n${aloneBlock('cursor')}`));
  test('a file with CRLF gets a block with CRLF', first('.env\r\n', `.env\r\n${aloneBlock('cursor').replaceAll('\n', '\r\n')}`));
  test('the lines go into the block of another edition, before what follows it', first(`${aloneBlock('copilot')}\n.env\n`, `${aloneBlock('copilot')}${ignored.join('\n')}\n\n.env\n`));

  // Whoever takes a line out of the block does it to have those files in git.
  for (const [name, now] of [['a line', block('.vibeflow/', ignored[0])], ['the whole block', '.env\n'], ['.vibeflow/ alone', block('.vibeflow/*', '!.vibeflow/index.md', ...ignored)]]) {
    test(`${name} that the person took out of the block does not come back`, async () => {
      const root = project();
      await works(root, ['--cursor']);
      writeFileSync(join(root, '.gitignore'), now);
      await works(root, ['--cursor', '--force']);
      assert.equal(text(root, '.gitignore'), now);
    });
  }

  test('from alone to --team: the lines of the edition leave the block, and the rest stays', async () => {
    const root = project({ '.gitignore': '.env\r\n' });
    await works(root, ['--copilot']);
    await works(root, ['--cursor']);
    await works(root, ['--cursor', '--team', '--force']);
    assert.equal(text(root, '.gitignore'), `.env\r\n${block(...EDITIONS.copilot.ignored).replaceAll('\n', '\r\n')}`);
    await works(root, ['--copilot', '--team', '--force']);
    assert.equal(text(root, '.gitignore'), '.env\r\n');
    await works(root, ['--copilot', '--force']);
    assert.equal(text(root, '.gitignore'), '.env\r\n', 'and a run without --team does not bring them back');
  });

  test('someone alone in a project whose team shares .vibeflow/ hides the edition and not the folder', async () => {
    const root = project({ '.vibeflow/.gitignore': '/*\n!/index.md\n' });
    await works(root, ['--cursor']);
    assert.equal(text(root, '.gitignore'), block(...ignored));
    assert.equal(text(root, '.vibeflow/.gitignore'), '/*\n!/index.md\n');
  });
});

// --- The options ---

describe('the options', { concurrency: true }, () => {
  test('one that does not exist stops the run and names the ones that do', async () => {
    assert.match(await refuses(project(), ['--cursor', '--tema'], /--tema: not an option/), /--team/);
  });
  test('without an edition it shows how to use it, with exit 1; --help shows the same, with exit 0', async () => {
    const asked = await works(project(), ['--help']);
    assert.match(asked, /--cursor[^]*--copilot[^]*--opencode[^]*--force[^]*--team/);
    assert.equal((await setup(project(), ['--force'])).status, 1);
  });
  test('Claude Code and Codex get the commands of their plugin, and no file', async () => {
    for (const [option, command] of [['--claude', 'claude plugin install vibeflow --marketplace pe-menezes/vibeflow'], ['--codex', 'codex plugin add vibeflow@vibeflow-marketplace']]) {
      const root = project();
      assert.ok((await works(root, [option])).includes(command));
      assert.deepEqual(tree(root), {});
    }
  });
  test('--team over an install, without --force, is not applied, and it says how to', async () => {
    const root = project();
    await works(root, ['--cursor']);
    const before = tree(root);
    assert.match(await works(root, ['--', '--cursor', '--team']), /--team was not applied[^]*--cursor --team --force/);
    assert.deepEqual(tree(root), before);
  });
});
