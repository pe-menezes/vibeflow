#!/usr/bin/env node

import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, parse, relative, sep } from 'node:path';
import pc from 'picocolors';

// --- Config ---

const REPO = 'pe-menezes/vibeflow';

// An install comes from one release: the tag that the latest release's page leads to (the page,
// not the API, which limits calls per address), and every file is downloaded from that tag.
const LATEST_URL = `https://github.com/${REPO}/releases/latest`;
const RAW_BASE = `https://raw.githubusercontent.com/${REPO}`;

// Every download starts from this base instead when it is set. It exists for tests and mirrors.
const BASE_URL_ENV = 'VIBEFLOW_BASE_URL';

// The version Vibeflow has at the base, and the first one whose files this installer knows.
const PLUGIN_MANIFEST = 'plugins/vibeflow/.claude-plugin/plugin.json';
const OLDEST = 2;
const LAST_FOR_1X = '0.19.1';

// The install log names this CLI's version, read from the package.json published beside it,
// so whoever runs an older copy through a cached npx sees which one ran.
const CLI_VERSION = (() => {
  try {
    return JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version || 'unknown';
  } catch {
    return 'unknown';
  }
})();

// What each install leaves, written after everything else: per edition, the version, where it
// came from and the installer that wrote it.
const REGISTRY = '.vibeflow/install.json';
// An install under way, per edition: written before the first write and removed right after the
// record, so it stays only when a write failed.
const pendingOf = (key) => `.vibeflow/install.${key}.pending`;

const COMMANDS = ['analyze', 'audit', 'discover', 'gen-spec', 'hotfix', 'implement', 'prompt-pack', 'quick', 'stats', 'teach'];
const forEachCommand = (path) => COMMANDS.map((name) => path.replace('*', name));
// One file for each command: where it is at the base, where it goes, and where 1.x put it when that
// was another place.
const copies = (src, dest, was) => COMMANDS.map((name) => ({ src: src.replace('*', name), dest: dest.replace('*', name), was: was?.replace('*', name) }));

// The loop kit of 1.x: every file that some version of it had.
const KIT_1X = [
  'README.md', 'manifest.json', 'briefings.md', 'keep-rules.md', 'knowledge-base.md', 'orchestrator.md', 'pr-body.md', 'principles.md', 'rule-book.md',
  'analyze/architect-memory.md', 'analyze/rules.md', 'analyze/satellite.md', 'analyze/scope.md',
  'audit/consolidate-hotfixes.md', 'audit/reaudit.md', 'audit/sabotage-and-probes.md',
  'roles/auditor.md', 'roles/executor.md', 'teach/import.md',
  'scripts/check-briefing.mjs', 'scripts/check-probes.mjs', 'scripts/loop-stats.mjs', 'scripts/perimeter.mjs', 'scripts/preflight.mjs', 'scripts/review-package.mjs',
  'scripts/rule-book.mjs', 'scripts/rules-lock.mjs', 'scripts/watch-pr.mjs', 'scripts/watch-round.mjs', 'scripts/who-reads.mjs',
];

// Each edition: the files it writes, the lines that keep them out of git, and what 1.x installed
// and 2.0 does not have (`old`, and the kit in `oldKit`), which --force takes out. `oldIgnored` has
// the lines of 1.x in .gitignore, each with the one that takes its place, or null. OpenCode names an
// agent after its file, so a project may have an architect.md of its own: `says` is the description
// 1.x gave its agent, and a file without it stays.
const EDITIONS = {
  copilot: {
    name: 'Copilot',
    files: [
      ...copies('copilot/github/skills/vibeflow-*/SKILL.md', '.github/skills/vibeflow-*/SKILL.md', '.github/prompts/vibeflow-*.prompt.md'),
      { src: 'copilot/github/instructions/vibeflow/vibeflow.instructions.md', dest: '.github/instructions/vibeflow/vibeflow.instructions.md' },
    ],
    ignored: ['.github/skills/vibeflow-*/', '.github/instructions/vibeflow/'],
    old: [
      { dest: '.github/agents/vibeflow-architect.agent.md' },
      { dest: '.github/prompts/vibeflow-analyze-satellite.prompt.md' },
      { dest: '.github/skills/vibeflow-spec-driven-dev/SKILL.md' },
    ],
    oldKit: '.github/vibeflow/loop',
    oldIgnored: { '.github/prompts/vibeflow-*.prompt.md': '.github/skills/vibeflow-*/', '.github/agents/vibeflow-architect.agent.md': null, '.github/skills/vibeflow-spec-driven-dev/': null, '.github/vibeflow/': null },
    start: 'Type /vibeflow-analyze in Copilot Chat to get started.',
  },
  cursor: {
    name: 'Cursor',
    files: [
      { src: 'cursor/rules/vibeflow.mdc', dest: '.cursor/rules/vibeflow.mdc' },
      ...copies('cursor/skills/vibeflow-*/SKILL.md', '.cursor/skills/vibeflow-*/SKILL.md'),
    ],
    ignored: ['.cursor/rules/vibeflow.mdc', '.cursor/skills/vibeflow-*/'],
    old: [
      { dest: '.cursor/rules/vibeflow-architect.mdc' },
      { dest: '.cursor/skills/vibeflow-analyze-satellite/SKILL.md' },
      { dest: '.cursor/skills/vibeflow-spec-driven-dev/SKILL.md' },
    ],
    oldKit: '.cursor/skills/vibeflow-implement/loop',
    oldIgnored: { '.cursor/rules/vibeflow-architect.mdc': null },
    start: 'Type /vibeflow-analyze in the Agent chat to get started.',
  },
  // OpenCode runs the source itself, under the names it has there: the host loads a skill only
  // when its name is the name of its folder.
  opencode: {
    name: 'OpenCode',
    files: [
      ...copies('opencode/commands/vibeflow-*.md', '.opencode/commands/vibeflow-*.md'),
      ...copies('plugins/vibeflow/skills/*/SKILL.md', '.opencode/skills/*/SKILL.md'),
    ],
    ignored: ['.opencode/commands/vibeflow-*.md', ...forEachCommand('.opencode/skills/*/')],
    old: [
      { dest: '.opencode/agents/architect.md', says: 'description: "Senior software architect and technical PM. Use when planning features, making architectural decisions,' },
      { dest: '.opencode/agents/executor.md', says: 'description: "Executor for one part of a Vibeflow feature' },
      { dest: '.opencode/agents/auditor.md', says: 'description: "Independent auditor for one part of a Vibeflow feature' },
    ],
    oldKit: '.opencode/skills/implement/loop',
    oldIgnored: { '.opencode/agents/architect.md': null, '.opencode/agents/executor.md': null, '.opencode/agents/auditor.md': null },
    start: 'Type /vibeflow-analyze in OpenCode to get started.',
  },
};

const VIBEFLOW_START = '<!-- vibeflow:start -->';
const VIBEFLOW_END = '<!-- vibeflow:end -->';

// The files of the user's that receive a Vibeflow block, and the heading that a block from before
// the markers had.
const AGENTS = { dest: 'AGENTS.md', heading: '## Vibeflow Methodology' };
const COPILOT_INSTRUCTIONS = { dest: '.github/copilot-instructions.md', src: 'copilot/copilot-instructions.md', heading: '## Vibeflow' };

const GITIGNORE_MARKER = '# Vibeflow — installed + generated (remove to track in git)';
const GITIGNORE_FOLDER = '.vibeflow/';

// What --team writes when the project has none, and what 1.x wrote there: untouched, that one is
// brought up to date.
const TEAM_GITIGNORE_PATH = '.vibeflow/.gitignore';
const TEAM_GITIGNORE = `# Vibeflow: what the project shares goes to git, and the documents of each feature stay out.
/*
!/.gitignore
!/index.md
!/rules.md
!/install.json
`;
const TEAM_GITIGNORE_1X = `# Vibeflow: the knowledge base is versioned; the papers of one feature are not.
/*
!/.gitignore
!/index.md
!/conventions.md
!/decisions.md
!/rules.md
!/patterns/
!/hotfixes/
!/loop/
/loop/*
!/loop/config.md
!/install.json
`;
const isTeamGitignore1x = (text) => [TEAM_GITIGNORE_1X, TEAM_GITIGNORE_1X.replace('!/rules.md\n', '')].includes(text.replaceAll('\r\n', '\n'));

const NOTHING = 'Nothing was written.';

// --- Helpers ---

function log(icon, msg) {
  console.log(`  ${icon} ${msg}`);
}

// Ends the run with exit 1, each line on its own.
class Stop extends Error {
  constructor(...lines) {
    super(lines[0]);
    this.lines = lines;
  }
}

// The confinement: where a write lands, and whether it may happen. It takes its path module and
// its lstatSync and readlinkSync as arguments and reaches nothing else, so the suite, which the CI
// runs on Linux, runs the same code under Windows path rules (test/installer.test.mjs).
function confinement(paths, fs) {
  const { sep, dirname, join, isAbsolute, parse, relative } = paths;
  const { lstatSync, readlinkSync } = fs;

  // A path's root comes from the path itself: `/`, a drive (`C:\`) or a share (`\\srv\share\`),
  // never the separator alone, which on Windows is no root at all (`\C:` names nothing). Its
  // names are what follows the root, split at every separator the path rules accept.
  const separators = sep === '\\' ? /[\\/]+/ : /\/+/;
  const rootOf = (path) => {
    const root = parse(path).root;
    return root ? join(root) : root;
  };
  const namesOf = (path, root) => path.slice(root.length).split(separators).filter(Boolean);

  // Where a write to the absolute `path` lands, walked the way the file system walks it: one name
  // at a time from the root, a link replaced by its target where it stands, so a `..` after a link
  // climbs from where the link really leads (`bridge/../x` with `bridge -> ../outside/deep` lands
  // in `outside/x`), never from the name as written. A name that is not there yet is a folder or
  // the file the installer would create, so it stands as written. A loop of links throws ELOOP.
  function landing(path) {
    const start = parse(path).root;
    const names = namesOf(path, start);
    let real = rootOf(path);
    let missing = false;
    let hops = 0;
    while (names.length > 0) {
      const name = names.shift();
      if (name === '.') continue;
      if (name === '..') {
        real = dirname(real);
        missing = false;
        continue;
      }
      const next = join(real, name);
      let stat = null;
      if (!missing) {
        try {
          stat = lstatSync(next);
        } catch (err) {
          if (err.code !== 'ENOENT' && err.code !== 'ENOTDIR') throw err;
        }
      }
      if (stat && stat.isSymbolicLink()) {
        hops += 1;
        if (hops > 40) {
          const err = new Error(`${path} is a loop of links, or a chain of more than 40 links`);
          err.code = 'ELOOP';
          err.path = path;
          throw err;
        }
        // A relative target stands where the link stands; an absolute one starts again at its own
        // root, and one rooted at the separator alone (`\x` on Windows) at the root it is read on.
        const target = readlinkSync(next);
        if (isAbsolute(target)) {
          const own = parse(target).root;
          names.unshift(...namesOf(target, own));
          real = /^[\\/]$/.test(own) ? rootOf(real) : rootOf(target);
        } else {
          names.unshift(...namesOf(target, ''));
        }
        continue;
      }
      missing = !stat;
      real = next;
    }
    return real;
  }

  // Why writing `dest` (relative to cwd) would leave the project, or null when it would not: the
  // file and every folder on its way, links resolved, must land inside the project's real root.
  // --force does not change this: it overwrites Vibeflow's own files, it never follows a link out.
  function landsOutside(root, cwd, dest) {
    const inside = (path) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);
    const parts = dest.split('/');
    for (let i = 1; i <= parts.length; i += 1) {
      const prefix = parts.slice(0, i).join('/');
      const real = landing(join(cwd, prefix));
      if (!inside(real)) return `${prefix} leads to ${real}, outside the project (${root})`;
    }
    return null;
  }

  // Why writing `dest` would change a file under another name, or null when it would not: a
  // regular file with more than one name (a hard link) changes under every name it has, wherever
  // those are, outside the project included, so it is refused even when a link in the project
  // leads to it.
  function hardLinked(root, cwd, dest) {
    const real = landing(join(cwd, dest));
    let stat;
    try {
      stat = lstatSync(real);
    } catch (err) {
      if (err.code === 'ENOENT' || err.code === 'ENOTDIR') return null;
      throw err;
    }
    if (!stat.isFile() || stat.nlink < 2) return null;
    return `${relative(root, real) || real} is a hard link, one of ${stat.nlink} names for the same file: writing it would change the file under each of them, wherever they are`;
  }

  return { landing, landsOutside, hardLinked };
}

const { landing, landsOutside, hardLinked } = confinement({ sep, dirname, join, isAbsolute, parse, relative }, { lstatSync, readlinkSync });

// Checks every path of an install before the first download, so nothing lands half installed or
// outside. Gives the project's real root, or stops with each path refused, why, and the way out of
// each kind of refusal that is there.
function checkPaths(cwd, writes, removals) {
  let root;
  try {
    root = landing(cwd);
  } catch (err) {
    throw new Stop(`the project folder ${cwd} cannot be resolved (${err.code || err.message}). ${NOTHING}`);
  }
  const refused = [];
  const remedies = new Set();
  for (const dest of [...writes, ...removals]) {
    let reason;
    try {
      reason = landsOutside(root, cwd, dest);
      if (reason) {
        remedies.add('Every file of Vibeflow has to be inside the project: replace each link above with a folder or file of its own, or point it inside the project.');
        if (dest === AGENTS.dest) remedies.add(`AGENTS.md is shared through a link: to install with it, run the installer from ${dirname(landing(join(cwd, dest)))}, the folder where the real file is.`);
      } else if (writes.includes(dest)) {
        reason = hardLinked(root, cwd, dest);
        if (reason) remedies.add('Writing a file with more than one name changes it under each of them: give each hard link above a file of its own (copy it, then move the copy over it), and run the installer again.');
      }
    } catch (err) {
      const where = err.path ? relative(cwd, err.path) || '.' : dest;
      reason = err.code === 'ELOOP' ? `${where} is a loop of links, or a chain of more than 40 links, which the installer does not follow` : `${where} cannot be resolved (${err.code || err.message})`;
      remedies.add('Where a path above leads could not be found out, so nothing is written through it: fix what its line names, and run the installer again.');
    }
    if (reason) refused.push(`${dest}: ${reason}`);
  }
  if (refused.length > 0) throw new Stop(...refused, `${NOTHING} --force does not change that.`, ...remedies);
  return root;
}

// Writes `dest` only where landsOutside and hardLinked allow, creating the folders on its way.
function writeInside(root, cwd, dest, content) {
  const reason = landsOutside(root, cwd, dest) || hardLinked(root, cwd, dest);
  if (reason) throw new Error(reason);
  mkdirSync(dirname(join(cwd, dest)), { recursive: true });
  writeFileSync(join(cwd, dest), content, 'utf-8');
}

// Deletes `dest`, inside the project only, and the folders it leaves empty.
function removeInside(root, cwd, dest) {
  const reason = landsOutside(root, cwd, dest);
  if (reason) throw new Error(reason);
  unlinkSync(join(cwd, dest));
  for (let folder = dirname(dest); folder.includes('/'); folder = dirname(folder)) {
    try {
      rmdirSync(join(cwd, folder));
    } catch {
      return; // it still has something in it
    }
  }
}

// --- Where the files come from ---

async function download(base, path) {
  const url = `${base}/${path}`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return await res.text();
  } catch (err) {
    throw new Error(`Failed to download ${url}: ${err.message}${err.cause && err.cause.code ? `: ${err.cause.code}` : ''}`);
  }
}

// The base of every download, and the name it has in the record: VIBEFLOW_BASE_URL as it is, or
// the tag of the latest release, which is where its page redirects. Never a branch.
async function resolveSource() {
  const given = process.env[BASE_URL_ENV];
  if (given) {
    const base = given.replace(/\/+$/, '');
    return { base, name: base };
  }
  let res;
  try {
    res = await fetch(LATEST_URL, { redirect: 'follow' });
  } catch (err) {
    throw new Error(`the latest release could not be asked at ${LATEST_URL} (${err.message}${err.cause && err.cause.code ? `: ${err.cause.code}` : ''})`);
  }
  await res.body?.cancel().catch(() => {}); // the page is not needed, only where it landed
  if (!res.ok) throw new Error(`the latest release could not be read: ${LATEST_URL} answered ${res.status}`);
  const [, tag] = /\/releases\/tag\/(v\d+\.\d+\.\d+)$/.exec(new URL(res.url).pathname) || [];
  if (!tag) throw new Error(`the latest release could not be read: ${LATEST_URL} led to ${res.url}, which is not a release tag of the form vN.N.N`);
  return { base: `${RAW_BASE}/${tag}`, name: tag };
}

// The version of Vibeflow at the base. One from before 2.0 has other files, and what this
// installer would leave of it does not work.
async function readVersion(source, key) {
  let version;
  try {
    ({ version } = JSON.parse(await download(source.base, PLUGIN_MANIFEST)));
  } catch (err) {
    throw err instanceof SyntaxError ? new Error(`${PLUGIN_MANIFEST} at ${source.name} is not valid JSON`) : err;
  }
  const [, major] = /^(\d+)\.\d+\.\d+/.exec(version) || [];
  if (!major) throw new Error(`${PLUGIN_MANIFEST} at ${source.name} has no version`);
  if (Number(major) < OLDEST) throw new Error(`Vibeflow ${version}, from ${source.name}, is too old for this installer, which starts at ${OLDEST}.0. To install it, run npx setup-vibeflow@${LAST_FOR_1X} --${key}`);
  return version;
}

// --- What is in the project ---

// The record of what is installed, one entry per edition. One that cannot be read stops the
// install, so the entries of the other editions are never lost to an overwrite.
function readRegistry(cwd) {
  if (!existsSync(join(cwd, REGISTRY))) return {};
  let reason = 'is not a JSON object';
  try {
    const registry = JSON.parse(readFileSync(join(cwd, REGISTRY), 'utf-8'));
    if (registry && typeof registry === 'object' && !Array.isArray(registry)) return registry;
  } catch (err) {
    reason = err.code ? `cannot be read (${err.code})` : 'is not valid JSON';
  }
  throw new Stop(`${REGISTRY} ${reason}: fix it, or delete it to start the record again, then run the installer again. ${NOTHING}`);
}

// What a run that stopped part way left written: whether the edition was already installed when it
// began, and the mode asked. Only whole lines count, so a marker cut short says nothing.
function readPending(path) {
  let lines = [];
  try {
    lines = readFileSync(path, 'utf-8').split('\n');
  } catch {
    // no marker, or one that cannot be read
  }
  const before = lines.find((line) => /^block: (first|installed|recorded|unrecorded)$/.test(line));
  return { installed: before && before !== 'block: first', team: lines.includes('mode: team') };
}

// What a run without --force finds, before it asks the network for anything. A file counts where 1.x
// had it too. Only one with "vibeflow" in its path tells of an earlier install, because OpenCode's
// skills have plain names (skills/audit/) that a project may use for its own. The record alone
// tells nothing: a clone may carry it and none of the files.
function installState(files, present) {
  const there = files.filter(({ dest, was }) => present(dest) || (was && present(was)));
  const missing = files.length - there.length;
  if (!there.some(({ dest }) => dest.includes('vibeflow'))) return { state: 'fresh', missing };
  return { state: missing === 0 ? 'complete' : 'partial', missing };
}

// A file of the user's that the install edits, as text, or null when it is not there. Its bytes
// must be UTF-8, or writing it back would garble it; a BOM stays in the text, so it is written back.
function readUserText(cwd, dest) {
  if (!existsSync(join(cwd, dest))) return null;
  let bytes;
  try {
    bytes = readFileSync(join(cwd, dest));
  } catch (err) {
    throw new Stop(`${dest} cannot be read (${err.code || err.message}). ${NOTHING}`);
  }
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Stop(`${dest} is not valid UTF-8, and the installer would garble it: save it as UTF-8 (most editors offer "Save with Encoding"), then run the installer again. ${NOTHING}`);
  }
}

// What 1.x left there that 2.0 does not have, split in what is Vibeflow's and what is not.
function leftBy1x(cwd, { files, old, oldKit }) {
  const left = { ours: [], theirs: [] };
  const moved = files.filter(({ was }) => was).map(({ was }) => ({ dest: was }));
  for (const { dest, says } of [...moved, ...old, ...KIT_1X.map((file) => ({ dest: `${oldKit}/${file}` }))]) {
    if (!existsSync(join(cwd, dest))) continue;
    let ours = !says;
    try {
      ours ||= readFileSync(join(cwd, dest), 'utf-8').includes(says);
    } catch {
      // what cannot be read cannot be told to be Vibeflow's
    }
    (ours ? left.ours : left.theirs).push(dest);
  }
  return left;
}

// The highest folder that no longer exists on the way to each removed file, or the file itself.
function goneFrom(cwd, removed) {
  return [...new Set(removed.map((dest) => {
    let top = dest;
    while (dirname(top).includes('/') && !existsSync(join(cwd, dirname(top)))) top = dirname(top);
    return top;
  }))];
}

// --- The block in the user's Markdown ---

// The block of a source file at the base, its markers included.
function blockOf(text, src) {
  const start = text.indexOf(VIBEFLOW_START);
  const end = text.lastIndexOf(VIBEFLOW_END);
  if (start === -1 || end < start) throw new Error(`${src} at the base has no Vibeflow block`);
  return text.slice(start, end + VIBEFLOW_END.length);
}

// The lines of a text as Markdown reads them, the one reading that codeLines and markerLines
// share: a line ends at LF, CRLF or a lone CR, and nothing else ends it. Gives where each line
// starts and its text without the line end; a text that ends with a line end ends with an empty line.
function linesOf(text) {
  const lines = [];
  const lineEnd = /\r\n|\r|\n/g;
  let start = 0;
  for (let match = lineEnd.exec(text); match; match = lineEnd.exec(text)) {
    lines.push({ start, text: text.slice(start, match.index) });
    start = match.index + match[0].length;
  }
  lines.push({ start, text: text.slice(start) });
  return lines;
}

// The column where a line's text starts, a tab advancing to the next multiple of four, and that text.
function indentOf(line) {
  let column = 0;
  let i = 0;
  for (; i < line.length; i += 1) {
    if (line[i] === ' ') column += 1;
    else if (line[i] === '\t') column += 4 - (column % 4);
    else break;
  }
  return { column, rest: line.slice(i) };
}

// The code in a Markdown text: the offset where each code line starts, and the fence still open
// at the end of the text, or null. A fence is a line of three or more backticks or tildes,
// indented less than four columns (a backtick fence's info string has no backtick); the first
// later line of the same character, at least as long and with nothing after it, closes it, and a
// fence never closed runs to the end. A line indented by four columns or more, a tab included,
// is code too. The info string is the rest of the line, whatever it holds: `[\s\S]`, not `.`,
// which in JavaScript stops at U+2028 and U+2029, characters a Markdown line carries as text.
function codeLines(text) {
  const code = new Set();
  let fence = null;
  for (const { start, text: line } of linesOf(text)) {
    const { column, rest } = indentOf(line);
    if (fence) {
      code.add(start);
      const close = column < 4 && rest.match(/^(`{3,}|~{3,})[ \t]*$/);
      if (close && close[1][0] === fence[0] && close[1].length >= fence.length) fence = null;
    } else if (column >= 4) {
      code.add(start);
    } else {
      const open = rest.match(/^(`{3,}|~{3,})([\s\S]*)$/);
      if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
        fence = open[1];
        code.add(start);
      }
    }
  }
  return { code, open: fence };
}

// A delimiter is a marker that is the whole line, spaces around it aside, outside any code. A
// marker quoted inside a line (between backticks, at the head of a sentence) or written in a
// fenced or indented code block (the user's example of the format) is the user's text, never a
// delimiter. Gives the offset of the marker in each such line, in file order.
function markerLines(text, marker) {
  const offsets = [];
  const { code } = codeLines(text);
  const whole = new RegExp(`^([ \\t]*)${marker}[ \\t]*$`);
  for (const { start, text: line } of linesOf(text)) {
    // A BOM heads the text, not the line: the first line is read after it, and it stays where it is.
    const bom = start === 0 && line.startsWith('\uFEFF') ? 1 : 0;
    const match = whole.exec(line.slice(bom));
    if (match && !code.has(start)) offsets.push(start + bom + match[1].length);
  }
  return offsets;
}

// The block goes at the end of the file, outside any code, and every byte the user wrote stays:
// a last line with no line end gets one, a fence the user left open there is closed with its own
// fence, which renders the same, so the block is found on the next run, and a blank line goes
// before the block unless the file already ends in one.
function appendBlock(existing, block) {
  const { open } = codeLines(existing);
  let text = existing;
  if (linesOf(text).at(-1).text !== '') text += '\n';
  if (open) text += `${open}\n`;
  const lines = linesOf(text);
  if (!(lines.length >= 3 && lines.at(-2).text.trim() === '')) text += '\n';
  return `${text}${block}\n`;
}

// The block in the user's file is a real pair: the first end that has a start above it, with the
// last start above that end. A start with no end below it, or an end with no start above it, is
// the user's text and stays where it is, along with everything around it.
function findPair(existing) {
  const starts = markerLines(existing, VIBEFLOW_START);
  for (const end of markerLines(existing, VIBEFLOW_END)) {
    const start = starts.filter((at) => at < end).at(-1);
    if (start !== undefined) return { start, end };
  }
  return null;
}

// The user's text with the Vibeflow block in it, and what that did.
function upsertBlock(existing, block, heading) {
  if (!existing) return { content: `${block}\n`, did: 'created' };
  const pair = findPair(existing);
  if (!pair) {
    const old = existing.includes(heading);
    return { content: appendBlock(existing, block), warn: old, did: old ? 'Vibeflow block added below an old one, which has no markers: delete the old one by hand' : 'Vibeflow block added' };
  }
  // CLI 0.17 and older wrapped a block that already had its markers, and each rerun left one more
  // end: the starts right above the block and the ends right below it, with only blank space
  // between, go with it. Anything else around the pair is left alone.
  const blank = (text) => text.trim() === '';
  let from = pair.start;
  for (const start of markerLines(existing, VIBEFLOW_START).filter((at) => at < pair.start).reverse()) {
    if (!blank(existing.slice(start + VIBEFLOW_START.length, from))) break;
    from = start;
  }
  let to = pair.end + VIBEFLOW_END.length;
  for (const end of markerLines(existing, VIBEFLOW_END).filter((at) => at >= to)) {
    if (!blank(existing.slice(to, end))) break;
    to = end + VIBEFLOW_END.length;
  }
  return { content: existing.slice(0, from) + block + existing.slice(to), did: 'Vibeflow block updated' };
}

// --- The block in .gitignore ---

// It is a marker line and the lines under it, up to the first blank one. Every line keeps its
// bytes, its line end included, and these two functions touch nothing outside the block.

const bare = (line) => line.replace(/\r?\n?$/, '').trim();
const gitignoreLines = (text) => text.match(/[^\n]*\n|[^\n]+$/g) || [];

function gitignoreBlock(lines) {
  const start = lines.findIndex((line) => bare(line) === GITIGNORE_MARKER);
  let end = start + 1;
  while (start !== -1 && end < lines.length && bare(lines[end]) !== '') end += 1;
  return { start, end };
}

// The text with the lines of `changes` out of the block, or with the one that takes the place of
// each. The marker line leaves too when nothing is left under it.
function changeGitignore(existing, changes) {
  const lines = gitignoreLines(existing);
  const { start, end } = gitignoreBlock(lines);
  if (start === -1) return existing;
  const under = lines.slice(start + 1, end);
  const kept = under.flatMap((line) => {
    if (!Object.hasOwn(changes, bare(line))) return [line];
    const next = changes[bare(line)];
    return next ? [line.replace(bare(line), next)] : [];
  });
  if (kept.join('') === under.join('')) return existing;
  const block = kept.length > 0 ? [lines[start], ...kept] : lines[start].startsWith('\uFEFF') ? ['\uFEFF'] : [];
  return [...lines.slice(0, start), ...block, ...lines.slice(end)].join('');
}

// The text with the edition in the block, and whether it is there to keep the files out of git. The
// editions share the marker, so a block that has none of this edition's lines is another's, and
// they go at its end. An edition that was already installed gets no line back: whoever took one
// out did it to track those files.
function addToGitignore(existing, { folder, own, installed }) {
  const lines = gitignoreLines(existing);
  const { start, end } = gitignoreBlock(lines);
  const there = new Set(lines.map(bare));
  if (start !== -1 && own.some((line) => there.has(line))) return { content: existing, hidden: true, did: 'the Vibeflow block is already there' };
  if (installed) return { content: existing, hidden: false, did: 'the lines of this edition were taken out of the Vibeflow block, so they stay out' };
  const lineEnd = /\r\n$/.test(lines[start === -1 ? 0 : start] || '') ? '\r\n' : '\n';
  const added = (start === -1 ? [GITIGNORE_MARKER, ...folder, ...own] : own).join(lineEnd);
  const at = start === -1 ? lines.length : end;
  const head = lines.slice(0, at).join('');
  const open = head !== '' && !head.endsWith('\n');
  // A file whose last line has no line end still ends without one when the block was that last line.
  return { content: `${head}${open ? lineEnd : ''}${added}${open && start !== -1 ? '' : lineEnd}${lines.slice(at).join('')}`, hidden: true, did: 'Vibeflow paths added' };
}

// --- The options ---

// An edition option, in the order that picks one when several are given; then the others. An
// argument that starts with "-" and is not here stops the run, except a lone `--`, which npx
// passes on.
const EDITION_OPTIONS = { '--cursor': 'cursor', '--copilot': 'copilot', '--opencode': 'opencode', '--codex': 'codex', '--claude': 'claude', '--claude-code': 'claude' };
const OPTIONS = [...Object.keys(EDITION_OPTIONS), '--force', '--team', '--help', '-h'];

function printClaudeInstructions() {
  console.log(`
  ${pc.bold(pc.cyan('Vibeflow'))} ${pc.dim('for Claude Code')}

  Claude Code installs a plugin, so there are no files to write here.

  ${pc.bold('In the terminal')}
  ${pc.cyan(`claude plugin install vibeflow --marketplace ${REPO}`)}

  ${pc.dim('An older Claude Code, whose claude plugin install --help does not list --marketplace:')}
  ${pc.dim('run these two inside a Claude Code session in the terminal.')}
  ${pc.cyan(`/plugin marketplace add ${REPO}`)}
  ${pc.cyan('/plugin install vibeflow@vibeflow-marketplace')}

  ${pc.bold('In Claude Desktop')}
  1. In the sidebar, open ${pc.cyan('Customize')}, then ${pc.cyan('Plugins')} ${pc.dim('(some versions show Plugins right in the sidebar)')}
  2. Click ${pc.cyan('Add')}, then ${pc.cyan('Add marketplace')}, and enter ${pc.cyan(REPO)}
  3. Under ${pc.cyan('Discover')}, select ${pc.bold('Vibeflow')} and install it

  Then type ${pc.cyan('/vibeflow:analyze')} to get started.
`);
}

function printCodexInstructions() {
  console.log(`
  ${pc.bold(pc.cyan('Vibeflow'))} ${pc.dim('for Codex')}

  Codex installs a plugin, so there are no files to write here.

  ${pc.cyan(`codex plugin marketplace add ${REPO}`)}
  ${pc.cyan('codex plugin add vibeflow@vibeflow-marketplace')}

  Then start a new task and ask it to analyze the project with Vibeflow.
`);
}

function printUsage() {
  console.log(`
  ${pc.bold(pc.cyan('Vibeflow'))} ${pc.dim(`setup-vibeflow ${CLI_VERSION}`)}

  ${pc.bold('Usage:')} npx setup-vibeflow@latest ${pc.cyan('<edition>')} ${pc.dim('[--force] [--team]')}

  ${pc.bold('Editions:')}
    ${pc.cyan('--cursor')}     Write the ten commands for Cursor ${pc.dim('(.cursor/skills, .cursor/rules)')}
    ${pc.cyan('--copilot')}    Write the ten commands for GitHub Copilot ${pc.dim('(.github/skills, .github/instructions)')}
    ${pc.cyan('--opencode')}   Write the ten commands for OpenCode ${pc.dim('(.opencode/skills, .opencode/commands)')}
    ${pc.cyan('--claude')}     Show how to install the plugin in Claude Code
    ${pc.cyan('--codex')}      Show how to install the plugin in Codex

  ${pc.bold('Options:')}
    ${pc.cyan('--force')}      Install again over what is there, take out the files that 1.x installed
                 and 2.0 does not have, and finish an install that stopped part way
    ${pc.cyan('--team')}       For a team that uses Vibeflow: its files go to git, and ${TEAM_GITIGNORE_PATH}
                 keeps the documents of each feature out. Without it, the install is for you alone,
                 and a block in .gitignore keeps Vibeflow out of git

  ${pc.bold('Source:')}
    Every file comes from the latest release, the tag that
    ${LATEST_URL} leads to, and all of them are
    downloaded before the first write. ${REGISTRY} records what was installed.
    ${pc.cyan(BASE_URL_ENV)} downloads from another base instead, for tests and mirrors.
`);
}

// The edition and the modes asked, or null when the run ends here.
function readOptions(args) {
  const unknown = args.filter((arg) => arg.startsWith('-') && arg !== '--' && !OPTIONS.includes(arg));
  if (unknown.length > 0) throw new Stop(`${unknown.join(', ')}: not an option of setup-vibeflow. The options are ${OPTIONS.join(', ')}. ${NOTHING}`);
  const option = Object.keys(EDITION_OPTIONS).find((name) => args.includes(name));
  const help = args.includes('--help') || args.includes('-h');
  if (help || !option) {
    printUsage();
    process.exitCode = help ? 0 : 1;
    return null;
  }
  const key = EDITION_OPTIONS[option];
  if (key === 'claude') printClaudeInstructions();
  else if (key === 'codex') printCodexInstructions();
  else return { key, force: args.includes('--force'), team: args.includes('--team') };
  return null;
}

// --- Main ---

// Whether there is an install that only --force goes over. Says what is there, and stops with exit 1
// when it is not whole.
function needsForce({ key, edition, team, registry, pending, note, present }) {
  const command = (withTeam) => `npx setup-vibeflow@latest --${key}${withTeam ? ' --team' : ''} --force`;
  const { state, missing } = installState(edition.files, present);
  if (present(pending)) throw new Stop(`An earlier install of Vibeflow for ${edition.name} stopped part way (${pending} is still there). To finish it, run ${command(team || note.team)}`);
  if (state === 'fresh') return false;
  if (state === 'partial') throw new Stop(`${missing} of ${edition.files.length} files of Vibeflow for ${edition.name} are missing: it is from an older version, which had fewer files, or it stopped part way. To bring it up to date, run ${command(team)}`);
  const { version, source } = registry[key] || {};
  log(pc.yellow('!'), registry[key]
    ? `Vibeflow ${version || 'unknown'} is already installed for ${edition.name}, from ${source || 'an unknown source'}. To install the latest release over it, run ${command(false)}`
    : `Vibeflow is already installed for ${edition.name}, by an installer that kept no record of the version. To install the latest release over it, run ${command(false)}`);
  if (team) log(pc.yellow('!'), `--team was not applied: over an install that is there, run ${command(true)}`);
  console.log('');
  return true;
}

async function main() {
  const options = readOptions(process.argv.slice(2));
  if (!options) return;
  const { key, force, team } = options;
  const edition = EDITIONS[key];
  const cwd = process.cwd();
  const present = (dest) => existsSync(join(cwd, dest));

  console.log(`\n  ${pc.dim(`setup-vibeflow ${CLI_VERSION}`)}\n  ${pc.bold(pc.cyan('Vibeflow'))} ${pc.dim(`for ${edition.name}`)}\n`);
  if (parseInt(process.versions.node, 10) < 18) throw new Stop(`Node.js 18 or newer is needed (this is ${process.versions.node}). ${NOTHING}`);

  // What is there already, read before anything is asked of the network or written.
  const registry = readRegistry(cwd);
  const pending = pendingOf(key);
  const note = readPending(join(cwd, pending));
  if (!force && needsForce({ key, edition, team, registry, pending, note, present })) return;
  // Whether the edition was installed when this began, for the lines of .gitignore that the user may
  // have taken out: what a run that stopped found, or what the record and the files say.
  const { state } = installState(edition.files, present);
  const installed = note.installed ?? (registry[key] ? state !== 'fresh' : state === 'complete' && !present(pending));
  const old = force ? leftBy1x(cwd, edition) : { ours: [], theirs: [] };

  const blocks = [{ ...AGENTS, src: `${key}/AGENTS.md` }];
  const writes = [...edition.files.map(({ dest }) => dest), AGENTS.dest, '.gitignore', TEAM_GITIGNORE_PATH, REGISTRY, pending];
  if (key === 'copilot') writes.push(COPILOT_INSTRUCTIONS.dest);
  const root = checkPaths(cwd, writes, old.ours);
  if (key === 'copilot' && present(COPILOT_INSTRUCTIONS.dest)) blocks.push(COPILOT_INSTRUCTIONS);
  const texts = blocks.map(({ dest }) => readUserText(cwd, dest));
  const gitignore = readUserText(cwd, '.gitignore') || '';

  let source;
  let version;
  try {
    source = await resolveSource();
    version = await readVersion(source, key);
  } catch (err) {
    throw new Stop(err.message, NOTHING);
  }
  log(pc.cyan('→'), `Vibeflow ${version}, from ${source.name}\n`);

  // Every download ends before the first write: a network that fails at any point leaves the
  // project as it was.
  const steps = [];
  let skipped = 0;
  try {
    for (const { src, dest } of edition.files) {
      if (!force && present(dest)) {
        log(pc.dim('-'), pc.dim(`${dest} (exists, skipped)`));
        skipped += 1;
      } else {
        steps.push({ dest, content: await download(source.base, src) });
      }
    }
    for (const [i, { src, dest, heading }] of blocks.entries()) {
      steps.push({ dest, ...upsertBlock(texts[i], blockOf(await download(source.base, src), src), heading) });
    }
  } catch (err) {
    throw new Stop(err.message, `${NOTHING} Every file is downloaded before the first write: run the installer again.`);
  }
  const count = edition.files.length - skipped;

  // .gitignore. Alone (the default), Vibeflow's paths go into a block, so they stay out of git. With
  // --team there is no block, one already there loses this edition's lines, and .vibeflow/.gitignore
  // keeps the documents of each feature out. A project that has that file decides by it what of
  // .vibeflow/ goes to git, so a block written now leaves the folder out.
  const shared = present(TEAM_GITIGNORE_PATH);
  const none = Object.fromEntries([GITIGNORE_FOLDER, ...edition.ignored, ...Object.keys(edition.oldIgnored)].map((line) => [line, null]));
  const changed = changeGitignore(gitignore, team ? none : force ? edition.oldIgnored : {});
  const block = team ? { content: changed, hidden: false, did: 'no block, with --team' } : addToGitignore(changed, { folder: shared ? [] : [GITIGNORE_FOLDER], own: edition.ignored, installed });
  if (block.content === gitignore) {
    log(pc.dim('-'), pc.dim(`.gitignore (${block.did})`));
  } else {
    const did = [changed !== gitignore && (team ? `the lines of ${edition.name} left the Vibeflow block` : 'the lines of 1.x in the Vibeflow block are now the ones of 2.0'), block.content !== changed && block.did];
    steps.push({ dest: '.gitignore', content: block.content, did: did.filter(Boolean).join('; ') });
  }
  if (team && (!shared || (force && isTeamGitignore1x(readFileSync(join(cwd, TEAM_GITIGNORE_PATH), 'utf-8'))))) {
    steps.push({ dest: TEAM_GITIGNORE_PATH, content: TEAM_GITIGNORE, did: 'keeps the documents of each feature out of git' });
  }

  for (const dest of old.theirs) log(pc.dim('-'), pc.dim(`${dest} (yours, kept)`));
  for (const dest of old.ours) steps.push({ dest, remove: true });
  const record = { ...registry, [key]: { version, source: source.name, installer: CLI_VERSION } };
  steps.push({ dest: REGISTRY, content: `${JSON.stringify(record, null, 2)}\n`, did: `${edition.name}: ${version} from ${source.name}` });

  // The marker goes first and leaves last, so an install that stops at any step in between is told
  // apart from a finished one. It holds, for the run that finishes it, what this one found and the
  // mode asked.
  const command = `npx setup-vibeflow@latest --${key}${team ? ' --team' : ''} --force`;
  try {
    writeInside(root, cwd, pending, `An install of Vibeflow for ${edition.name} started here and has not finished. To finish it, run ${command}\nblock: ${installed ? 'installed' : 'first'}\nmode: ${team ? 'team' : 'alone'}\n`);
  } catch (err) {
    throw new Stop(`${pending}: ${err.message}`, 'No file was written. Fix what the line above names, then run the installer again.');
  }
  for (const [done, { dest, content, did, warn, remove }] of steps.entries()) {
    try {
      if (remove) removeInside(root, cwd, dest);
      else writeInside(root, cwd, dest, content);
    } catch (err) {
      throw new Stop(`${dest}: ${err.message}`, `The install stopped part way, at step ${done + 1} of ${steps.length}. Fix what the line above names, then run ${command}`);
    }
    if (remove) log(pc.yellow('-'), `${dest} ${pc.dim('(removed: 1.x installed it, and 2.0 does not have it)')}`);
    else log(warn ? pc.yellow('!') : pc.green('+'), did ? `${dest} ${warn ? `(${did})` : pc.dim(`(${did})`)}` : dest);
  }
  if (old.ours.length > 0 && present(edition.oldKit)) log(pc.dim('-'), pc.dim(`${edition.oldKit}/ (kept: what is left in it is not Vibeflow's)`));
  try {
    unlinkSync(join(cwd, pending));
  } catch (err) {
    throw new Stop(`${pending}: ${err.message}. The install is done and recorded, but this file says it stopped part way: delete it.`);
  }

  console.log('');
  log(pc.green('✓'), pc.bold(`Done: ${count} files of Vibeflow ${version} for ${edition.name}.`));
  console.log('');
  if (team) {
    const add = [AGENTS.dest, '.vibeflow', ...edition.ignored, ...steps.filter(({ dest }) => dest === '.gitignore' || dest === COPILOT_INSTRUCTIONS.dest).map(({ dest }) => dest)];
    log(pc.cyan('→'), `Mode: team. ${TEAM_GITIGNORE_PATH} keeps the documents of each feature out of git. Commit the rest:`);
    log(' ', `git add ${add.join(' ')}`);
    if (old.ours.length > 0) log(' ', `git rm -r -q --cached --ignore-unmatch ${goneFrom(cwd, old.ours).join(' ')}`);
  } else {
    log(pc.cyan('→'), `Mode: alone. ${block.hidden ? 'A block in .gitignore keeps these files out of git. ' : ''}For a team that uses Vibeflow, run it again with --team --force.`);
  }
  log(pc.cyan('→'), `${edition.start}${old.ours.length > 0 ? ' Coming from 1.x, do it once: it writes .vibeflow/index.md again, as one page.' : ''}`);
  if (old.ours.length > 0) log(pc.cyan('→'), `2.0 changes how the commands work. What changed, and how to go back: https://github.com/${REPO}/blob/main/docs/install.md#coming-from-1x`);
  console.log('');
}

main().catch((err) => {
  for (const line of err instanceof Stop ? err.lines : [`Error: ${err.message}`]) log(pc.red('x'), line);
  console.log('');
  process.exit(1);
});
