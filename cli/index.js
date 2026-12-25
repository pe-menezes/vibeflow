#!/usr/bin/env node

import { existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, parse, relative, sep } from 'node:path';
import pc from 'picocolors';

// --- Config ---

const REPO = 'pe-menezes/vibeflow';
const PLUGIN_MARKETPLACE_REPO = 'pe-menezes/vibeflow';

// An install comes from one release: the tag that the latest release's page leads to (the page,
// not the API, which limits calls per address), and every file is downloaded from that tag.
const RELEASE = {
  latestUrl: `https://github.com/${REPO}/releases/latest`,
  rawBase: `https://raw.githubusercontent.com/${REPO}`,
};

// The install log names this CLI's version, read from the package.json published beside it,
// so whoever runs an older copy through a cached npx sees which one ran.
const CLI_VERSION = (() => {
  try {
    return JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version || 'unknown';
  } catch {
    return 'unknown';
  }
})();

// Every download starts from one base: the release's, or this one when it is set. The override
// exists for tests and mirrors.
const BASE_URL_ENV = 'VIBEFLOW_BASE_URL';

// What each install leaves, written after everything else: per edition, the version, where it
// came from and the installer that wrote it. The version is the plugin's, at the base.
const REGISTRY = '.vibeflow/install.json';
// An install under way, per edition: written before the first write of the install and removed
// right after the record, so it stays only when a write failed. No installer before the record
// wrote it, which is what tells an install this one left unfinished from one an older one finished.
const pendingOf = (editionKey) => `.vibeflow/install.${editionKey}.pending`;
const PLUGIN_MANIFEST = 'plugins/vibeflow/.claude-plugin/plugin.json';

// The loop kit has one source, inside the plugin's implement skill; its manifest lists the
// files, so a kit file added later needs no change here. Paths below are under the base.
const KIT_DIR = 'plugins/vibeflow/skills/implement/loop';
// The shared skills, which an edition that runs them unchanged installs from their one source.
const SKILLS_DIR = 'plugins/vibeflow/skills';
const KIT_MANIFEST = 'manifest.json';
// A manifest entry is a plain relative path: no absolute path, no "..", no hidden segment. That
// stops lexical traversal only: a link already in the user's project can still lead out of it,
// and what keeps every write inside the project is the check in landsOutside, before any write.
const KIT_PATH_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;

const COPILOT_FILES = [
  { src: 'github/prompts/vibeflow-analyze.prompt.md', dest: '.github/prompts/vibeflow-analyze.prompt.md' },
  { src: 'github/prompts/vibeflow-audit.prompt.md', dest: '.github/prompts/vibeflow-audit.prompt.md' },
  { src: 'github/prompts/vibeflow-discover.prompt.md', dest: '.github/prompts/vibeflow-discover.prompt.md' },
  { src: 'github/prompts/vibeflow-gen-spec.prompt.md', dest: '.github/prompts/vibeflow-gen-spec.prompt.md' },
  { src: 'github/prompts/vibeflow-hotfix.prompt.md', dest: '.github/prompts/vibeflow-hotfix.prompt.md' },
  { src: 'github/prompts/vibeflow-implement.prompt.md', dest: '.github/prompts/vibeflow-implement.prompt.md' },
  { src: 'github/prompts/vibeflow-prompt-pack.prompt.md', dest: '.github/prompts/vibeflow-prompt-pack.prompt.md' },
  { src: 'github/prompts/vibeflow-quick.prompt.md', dest: '.github/prompts/vibeflow-quick.prompt.md' },
  { src: 'github/prompts/vibeflow-stats.prompt.md', dest: '.github/prompts/vibeflow-stats.prompt.md' },
  { src: 'github/prompts/vibeflow-teach.prompt.md', dest: '.github/prompts/vibeflow-teach.prompt.md' },
  { src: 'github/agents/vibeflow-architect.agent.md', dest: '.github/agents/vibeflow-architect.agent.md' },
  { src: 'github/instructions/vibeflow/vibeflow.instructions.md', dest: '.github/instructions/vibeflow/vibeflow.instructions.md' },
];

const CURSOR_FILES = [
  { src: 'rules/vibeflow.mdc', dest: '.cursor/rules/vibeflow.mdc' },
  { src: 'rules/vibeflow-architect.mdc', dest: '.cursor/rules/vibeflow-architect.mdc' },
  { src: 'skills/vibeflow-analyze/SKILL.md', dest: '.cursor/skills/vibeflow-analyze/SKILL.md' },
  { src: 'skills/vibeflow-audit/SKILL.md', dest: '.cursor/skills/vibeflow-audit/SKILL.md' },
  { src: 'skills/vibeflow-discover/SKILL.md', dest: '.cursor/skills/vibeflow-discover/SKILL.md' },
  { src: 'skills/vibeflow-gen-spec/SKILL.md', dest: '.cursor/skills/vibeflow-gen-spec/SKILL.md' },
  { src: 'skills/vibeflow-hotfix/SKILL.md', dest: '.cursor/skills/vibeflow-hotfix/SKILL.md' },
  { src: 'skills/vibeflow-implement/SKILL.md', dest: '.cursor/skills/vibeflow-implement/SKILL.md' },
  { src: 'skills/vibeflow-prompt-pack/SKILL.md', dest: '.cursor/skills/vibeflow-prompt-pack/SKILL.md' },
  { src: 'skills/vibeflow-quick/SKILL.md', dest: '.cursor/skills/vibeflow-quick/SKILL.md' },
  { src: 'skills/vibeflow-teach/SKILL.md', dest: '.cursor/skills/vibeflow-teach/SKILL.md' },
  { src: 'skills/vibeflow-stats/SKILL.md', dest: '.cursor/skills/vibeflow-stats/SKILL.md' },
];

// OpenCode runs the shared skills as they are: each goes to .opencode/skills/<name>/, keeping
// its name, because the host loads a skill only when its name matches its folder, and the
// implement skill reaches the kit as loop/ beside its SKILL.md. An entry with its own `from` is
// fetched from that folder of the base instead of the edition's folder.
const OPENCODE_WORKFLOWS = ['analyze', 'audit', 'discover', 'gen-spec', 'hotfix', 'implement', 'prompt-pack', 'quick', 'stats', 'teach'];

const OPENCODE_FILES = [
  { src: 'agents/architect.md', dest: '.opencode/agents/architect.md' },
  { src: 'agents/executor.md', dest: '.opencode/agents/executor.md' },
  { src: 'agents/auditor.md', dest: '.opencode/agents/auditor.md' },
  ...OPENCODE_WORKFLOWS.map((name) => ({ src: `commands/vibeflow-${name}.md`, dest: `.opencode/commands/vibeflow-${name}.md` })),
  ...OPENCODE_WORKFLOWS.map((name) => ({ src: `${name}/SKILL.md`, dest: `.opencode/skills/${name}/SKILL.md`, from: SKILLS_DIR })),
];

const EDITIONS = {
  copilot: {
    name: 'Copilot',
    dir: 'copilot',
    files: COPILOT_FILES,
    kitDest: '.github/vibeflow/loop',
    marker: '.github/prompts/vibeflow-analyze.prompt.md',
    markerLegacy: '.github/prompts/vibeflow/vibeflow-analyze.prompt.md',
    agentsSrc: 'AGENTS.md',
    doneMessage: `Run ${pc.bold('/vibeflow-analyze')} in Copilot Chat to get started.`,
    handleCopilotInstructions: true,
  },
  cursor: {
    name: 'Cursor',
    dir: 'cursor',
    files: CURSOR_FILES,
    kitDest: '.cursor/skills/vibeflow-implement/loop',
    marker: '.cursor/rules/vibeflow.mdc',
    markerLegacy: null,
    agentsSrc: 'AGENTS.md',
    doneMessage: `Type ${pc.bold('/vibeflow-analyze')} in Cursor Agent chat to get started.`,
    handleCopilotInstructions: false,
  },
  opencode: {
    name: 'OpenCode',
    dir: 'opencode',
    files: OPENCODE_FILES,
    kitDest: '.opencode/skills/implement/loop',
    marker: '.opencode/commands/vibeflow-analyze.md',
    markerLegacy: null,
    agentsSrc: 'AGENTS.md',
    doneMessage: `Type ${pc.bold('/vibeflow-analyze')} in OpenCode to get started.`,
    handleCopilotInstructions: false,
  },
};

const VIBEFLOW_START = '<!-- vibeflow:start -->';
const VIBEFLOW_END = '<!-- vibeflow:end -->';

const GITIGNORE_MARKER = '# Vibeflow — installed + generated (remove to track in git)';

const GITIGNORE_BLOCKS = {
  copilot: `
# Vibeflow — installed + generated (remove to track in git)
.vibeflow/
.github/prompts/vibeflow-*.prompt.md
.github/agents/vibeflow-architect.agent.md
.github/instructions/vibeflow/
.github/vibeflow/
`,
  cursor: `
# Vibeflow — installed + generated (remove to track in git)
.vibeflow/
.cursor/rules/vibeflow.mdc
.cursor/rules/vibeflow-architect.mdc
.cursor/skills/vibeflow-*/
`,
  opencode: `
# Vibeflow — installed + generated (remove to track in git)
.vibeflow/
.opencode/agents/architect.md
.opencode/agents/executor.md
.opencode/agents/auditor.md
.opencode/commands/vibeflow-*.md
${OPENCODE_WORKFLOWS.map((name) => `.opencode/skills/${name}/`).join('\n')}
`,
};

// What --team writes when the project has none: the knowledge base goes to git, the papers of
// each feature stay out. It is the same text `analyze` writes.
const VIBEFLOW_GITIGNORE_PATH = '.vibeflow/.gitignore';
const VIBEFLOW_GITIGNORE = `# Vibeflow: the knowledge base is versioned; the papers of one feature are not.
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

// What a reinstall may add to a Vibeflow block that is already in .gitignore. An edition that
// was installed when the install began (recorded in .vibeflow/install.json, or an install from
// before the record with every file there: blockState) never gives back a line of its first
// release that the file does not have: the user may have taken it out on purpose, to track those
// files (the hotfix carve-out swaps `.vibeflow/` for `.vibeflow/*` + `!.vibeflow/hotfixes/`). A
// recorded edition adds nothing; one from before the record adds only its `since` lines that the
// file lacks. An edition not installed yet, over a block with none of its first-release lines,
// reads the block as another edition's (they share the marker) and adds all of its own lines.
// The limit: the block keeps no version, so on an install from before the record a `since` line
// the user deleted from a block that already had it comes back once. `shared` lines belong to every
// edition's block and never enter a block that exists. `since` lists, per edition, the lines
// that entered its block after its first release, each with the version that added it; a new
// line in GITIGNORE_BLOCKS goes here too, or existing installs never get it.
const GITIGNORE_UPDATES = {
  shared: ['.vibeflow/'],
  since: {
    copilot: [
      '.github/vibeflow/', // 0.17.0: the loop kit folder
    ],
    cursor: [],
    opencode: [],
  },
};

// --- Helpers ---

function log(icon, msg) {
  console.log(`  ${icon} ${msg}`);
}

function ensureDir(dirPath) {
  if (!existsSync(dirPath)) {
    mkdirSync(dirPath, { recursive: true });
  }
}

// The confinement: where a write lands, and whether it may happen. It takes its path module and
// its lstatSync and readlinkSync as arguments and reaches nothing else, so the same code runs
// under Windows path rules in the suite (test/cli-kit.test.mjs), which the CI cannot run otherwise.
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

// Writes `dest` only where landsOutside and hardLinked allow, creating the folders on its way.
function writeInside(root, cwd, dest, content) {
  const reason = landsOutside(root, cwd, dest) || hardLinked(root, cwd, dest);
  if (reason) throw new Error(reason);
  const destPath = join(cwd, dest);
  ensureDir(dirname(destPath));
  writeFileSync(destPath, content, 'utf-8');
}

async function downloadFile(baseUrl, srcPath) {
  const url = `${baseUrl}/${srcPath}`;
  let res;
  try {
    res = await fetch(url);
  } catch (err) {
    const code = err.cause && err.cause.code ? `: ${err.cause.code}` : '';
    throw new Error(`Failed to download ${url}: ${err.message}${code}`);
  }
  if (!res.ok) {
    const error = new Error(`Failed to download ${url}: ${res.status} ${res.statusText}`);
    error.status = res.status;
    throw error;
  }
  try {
    return await res.text();
  } catch (err) {
    const code = err.cause && err.cause.code ? `: ${err.cause.code}` : '';
    throw new Error(`Failed to download ${url}: ${err.message}${code}`);
  }
}

// Where the install comes from: { base, source }. A `given` base (VIBEFLOW_BASE_URL) is used as
// it is, its trailing slashes aside, and is its own source. Otherwise `fetch` asks for the latest
// release's page and follows its redirect: the last name of the URL it lands on, after
// /releases/tag/, is the tag, which must read vN.N.N, and the base is `rawBase` at that tag.
// Anything else throws, and nothing falls back to a branch. It takes `fetch` and the two URLs as
// arguments and reaches nothing else, so the suite runs it alone (test/cli-release.test.mjs).
async function resolveSource(given, fetch, { latestUrl, rawBase }) {
  if (given) {
    const base = given.replace(/\/+$/, '');
    return { base, source: base };
  }
  let res;
  try {
    res = await fetch(latestUrl, { redirect: 'follow' });
  } catch (err) {
    const code = err.cause && err.cause.code ? `: ${err.cause.code}` : '';
    throw new Error(`the latest release could not be asked at ${latestUrl} (${err.message}${code})`);
  }
  if (!res.ok) throw new Error(`the latest release could not be read: ${latestUrl} answered ${res.status}`);
  try {
    if (res.body && typeof res.body.cancel === 'function') await res.body.cancel();
  } catch {
    // the page itself is not needed, only where it landed
  }
  let tag = null;
  try {
    const match = /\/releases\/tag\/([^/]+)$/.exec(new URL(res.url).pathname);
    if (match) tag = decodeURIComponent(match[1]);
  } catch {
    tag = null;
  }
  if (!tag || !/^v\d+\.\d+\.\d+$/.test(tag)) {
    throw new Error(`the latest release could not be read: ${latestUrl} led to ${res.url}, which is not a release tag of the form vN.N.N`);
  }
  return { base: `${rawBase}/${tag}`, source: tag };
}

// The version an install records: the plugin's, from its manifest (`name`) at the base.
function pluginVersion(text, name) {
  let manifest;
  try {
    manifest = JSON.parse(text);
  } catch {
    throw new Error(`${name} at the base is not valid JSON`);
  }
  const version = manifest && typeof manifest.version === 'string' ? manifest.version : '';
  if (!/^\d+\.\d+\.\d+/.test(version)) throw new Error(`${name} at the base has no version`);
  return version;
}

// A file of the user's that the install edits, as text: its bytes must be UTF-8, a BOM kept as
// it is (ignoreBOM leaves it in the text, so it is written back), or it throws with what to
// do. Pure: the caller reads the bytes.
function decodeUserText(bytes, name) {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Error(`${name} is not valid UTF-8, and the installer would garble it: save it as UTF-8 (most editors offer "Save with Encoding"), then run the installer again`);
  }
}

// The record of what is installed: an object with one entry per edition. A text that is not a
// JSON object throws, so a record nobody can read is never overwritten.
function parseRegistry(text) {
  let registry;
  try {
    registry = JSON.parse(text);
  } catch {
    throw new Error('is not valid JSON');
  }
  if (!registry || typeof registry !== 'object' || Array.isArray(registry)) throw new Error('is not a JSON object');
  return registry;
}

// What a run without --force finds, before it asks the network for anything: `pending` says
// whether an install of this edition left its pending marker (it stopped at a write), `recorded`
// is the edition's entry in the record, `present` says which of the edition's `files` are in the
// project, `legacy` whether the old layout's marker is. Gives 'unfinished' (the marker, over any
// record: a --force reinstall can stop part way too), 'recorded' (the entry and every file),
// 'recorded-partial' with the count missing (the entry and part of the files), 'unrecorded'
// (every file there, or the old layout alone: an installer before the record), 'partial' with the
// count missing (an install that stopped part way), or 'fresh'. A record counts only with the
// edition's files in the project: an entry with none of them (a clone of a repository where only
// the record went to git, or files deleted and the entry kept) is a first install. Only a file
// with "vibeflow" in its path tells of an earlier install (hasOwnFile): OpenCode's agents and
// skills carry plain names (architect.md, skills/audit/) that a project may have of its own, and
// those are skipped without --force, as before.
function installState(pending, recorded, files, present, legacy) {
  if (pending) return { state: 'unfinished' };
  const there = files.filter((dest) => present(dest));
  const missing = files.length - there.length;
  if (recorded && hasOwnFile(files, present)) {
    return missing === 0 ? { state: 'recorded' } : { state: 'recorded-partial', missing, total: files.length };
  }
  if (recorded) return { state: 'fresh' };
  if (missing === 0 || (legacy && there.length === 0)) return { state: 'unrecorded' };
  if (hasOwnFile(files, present)) return { state: 'partial', missing, total: files.length };
  return { state: 'fresh' };
}

function hasOwnFile(files, present) {
  return files.some((dest) => dest.includes('vibeflow') && present(dest));
}

// What the .gitignore block takes the edition to be, read before the first write: 'recorded' (an
// entry in the record with the edition's files there, all or part of them, even with the pending
// marker: a --force reinstall of a recorded edition that stopped part way), 'unrecorded' (no
// pending marker and every file there: an install from before the record), or null (a first
// install, a record with none of the edition's files, one that stopped part way before it was ever
// recorded, or one with files missing), which gets the block as a first install does. Only the
// first two keep out the lines the user took out.
function blockState(pending, recorded, files, present) {
  if (recorded && hasOwnFile(files, present)) return 'recorded';
  if (!pending && files.every((dest) => present(dest))) return 'unrecorded';
  return null;
}

// What the pending marker says the run that stopped decided, read as data and never run: `block`
// is the state of the block it read (its line `block: first`, null as blockState gives it, or
// `block: recorded`, `block: unrecorded`), `team` whether its line is `mode: team`. Only those
// whole lines count: a marker with none of them (empty, cut, written by hand, CRLF line ends)
// leaves `block` undefined, and the state of the block is read from the signals, as before.
function pendingNote(text) {
  const lines = text.split('\n');
  const block = ['first', 'recorded', 'unrecorded'].find((state) => lines.includes(`block: ${state}`));
  return { block: block === 'first' ? null : block, team: lines.includes('mode: team') };
}

// The kit's files, or null when the base has no manifest (404): a base published before the
// kit, or a mirror without it, still installs the edition. A manifest that is there but
// malformed throws, so nothing is written from a list nobody can trust.
async function loadKitFiles(kitBaseUrl, kitDest) {
  let raw;
  try {
    raw = await downloadFile(kitBaseUrl, KIT_MANIFEST);
  } catch (err) {
    if (err.status === 404) return null;
    throw err;
  }
  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch {
    throw new Error(`loop kit ${KIT_MANIFEST} is not valid JSON`);
  }
  if (!manifest || !Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new Error(`loop kit ${KIT_MANIFEST} has no "files" list`);
  }
  for (const path of manifest.files) {
    if (typeof path !== 'string' || !KIT_PATH_PATTERN.test(path)) {
      throw new Error(`loop kit ${KIT_MANIFEST} lists ${JSON.stringify(path)}, which is not a plain path inside the kit folder`);
    }
  }
  return manifest.files.map((path) => ({ src: path, dest: `${kitDest}/${path}`, from: KIT_DIR }));
}

// The text below the source's `---`.
function extractAgentsAppendContent(fullContent) {
  const separatorIndex = fullContent.indexOf('\n---\n');
  return separatorIndex === -1 ? fullContent : fullContent.slice(separatorIndex + '\n---\n'.length);
}

function extractCopilotInstructionsSnippet(fullContent) {
  const match = fullContent.match(/```markdown\n([\s\S]*?)```/);
  if (!match) return null;
  return match[1].trim();
}

// A source that carries its own delimiters, for whoever copies the file by hand (the editions'
// AGENTS.md and the Copilot snippet do), gives what is between them: upsertDelimitedBlock adds the pair.
function withoutOwnDelimiters(block) {
  const starts = markerLines(block, VIBEFLOW_START);
  const ends = markerLines(block, VIBEFLOW_END);
  if (starts.length === 0 || ends.length === 0) return block;
  const startIdx = starts[0];
  const endIdx = ends[ends.length - 1];
  if (endIdx < startIdx) return block;
  return block.slice(startIdx + VIBEFLOW_START.length, endIdx);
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
function appendBlock(existing, delimited) {
  const { open } = codeLines(existing);
  let text = existing;
  if (linesOf(text).at(-1).text !== '') text += '\n';
  if (open) text += `${open}\n`;
  const lines = linesOf(text);
  if (!(lines.length >= 3 && lines.at(-2).text.trim() === '')) text += '\n';
  return text + delimited + '\n';
}

// The block in the user's file is a real pair: the first end that has a start above it, with the
// last start above that end. A start with no end below it, or an end with no start above it, is
// the user's text and stays where it is, along with everything around it.
function findDelimitedPair(existing) {
  const starts = markerLines(existing, VIBEFLOW_START);
  for (const endIdx of markerLines(existing, VIBEFLOW_END)) {
    const above = starts.filter((startIdx) => startIdx < endIdx);
    if (above.length > 0) return { startIdx: above[above.length - 1], endIdx };
  }
  return null;
}

function upsertDelimitedBlock(existing, newBlock, legacyMarker) {
  const delimited = `${VIBEFLOW_START}\n${withoutOwnDelimiters(newBlock).trim()}\n${VIBEFLOW_END}`;

  if (!existing) {
    return { content: delimited + '\n', action: 'created' };
  }

  const pair = findDelimitedPair(existing);

  if (pair) {
    // An older CLI wrapped a source that had its own delimiters, and each rerun left one more
    // end delimiter: the extra start right above the block and the ends right below it, with
    // only blank space between, go with it. Only delimiter lines go; anything else around the
    // pair, a marker quoted in the user's text included, is left alone.
    const blank = (text) => text.trim() === '';
    let blockStart = pair.startIdx;
    const starts = markerLines(existing, VIBEFLOW_START);
    for (let i = starts.length - 1; i >= 0; i -= 1) {
      if (starts[i] >= blockStart) continue;
      if (!blank(existing.slice(starts[i] + VIBEFLOW_START.length, blockStart))) break;
      blockStart = starts[i];
    }
    const before = existing.slice(0, blockStart);
    let blockEnd = pair.endIdx + VIBEFLOW_END.length;
    for (const endIdx of markerLines(existing, VIBEFLOW_END)) {
      if (endIdx < blockEnd) continue;
      if (!blank(existing.slice(blockEnd, endIdx))) break;
      blockEnd = endIdx + VIBEFLOW_END.length;
    }
    const after = existing.slice(blockEnd);
    const content = before + delimited + after;
    return { content, action: 'replaced' };
  }

  if (legacyMarker && existing.includes(legacyMarker)) {
    return { content: appendBlock(existing, delimited), action: 'legacy-append', warning: true };
  }

  return { content: appendBlock(existing, delimited), action: 'appended' };
}

// The .gitignore block is a marker comment line followed by its paths, up to the first blank
// line. Pure, like upsertDelimitedBlock, and like `confinement` it reaches nothing outside its
// arguments (the suite runs it alone, test/cli-gitignore-reinstall.test.mjs): `marker` is the
// marker line, `shared` and `since` the edition's entries of GITIGNORE_UPDATES, `installed` says
// whether the edition was installed when the install began (recorded, or an install from before
// the record with every file there: blockState, or what the pending marker of a run that stopped
// says: pendingNote), and `recorded` whether it was recorded. Marker line
// absent → the whole block is appended, after a line end when the file's last line has none,
// with the file's line end (CRLF when its first line ends so), and every byte before it stays.
// Marker line present → only the candidates the file does not have yet (anywhere, as a whole
// line) are inserted right after the block, with the marker line's line end. The candidates are
// the `since` lines when the edition was installed, or when the file has one of its
// first-release lines; otherwise the block there is another edition's, and they are all of this
// edition's lines except the shared ones. An edition that was installed and whose lines are all
// gone (no marker line, or none of its own lines under it) was taken out, by the user or by
// --team: nothing goes back, and the action says so ('taken-out'). A recorded edition gets no
// line back at all, not even a `since` line: one missing from its block was taken out too.
function upsertGitignoreBlock(existing, block, { marker, shared, since, installed, recorded = false }) {
  const paths = block.trim().split('\n').filter((line) => line !== marker);
  const lines = existing.split('\n');
  const bare = (line) => line.replace(/\r$/, '').trim();
  const markerIdx = lines.findIndex((line) => bare(line) === marker);
  const own = paths.filter((path) => !shared.includes(path));
  if (markerIdx === -1) {
    if (installed) return { content: existing, action: 'taken-out', added: [] };
    const eol = /^[^\n]*\r\n/.test(existing) ? '\r\n' : '\n';
    const head = existing === '' || existing.endsWith('\n') ? existing : existing + eol;
    return { content: head + block.trim().split('\n').join(eol) + eol, action: 'appended', added: paths };
  }
  const present = new Set(lines.map(bare));
  if (installed && !own.some((path) => present.has(path))) return { content: existing, action: 'taken-out', added: [] };
  const firstRelease = own.filter((path) => !since.includes(path));
  const ownBlock = installed || firstRelease.some((path) => present.has(path));
  const candidates = ownBlock ? since : own;
  const missing = candidates.filter((path) => !present.has(path));
  if (missing.length === 0) return { content: existing, action: 'present', added: [] };
  if (recorded) return { content: existing, action: 'taken-out', added: [] };
  let end = markerIdx + 1;
  while (end < lines.length && bare(lines[end]) !== '') end += 1;
  const eol = lines[markerIdx].endsWith('\r') ? '\r' : '';
  if (end === lines.length) {
    // The block runs to the end of a file whose last line has no line end: each new line goes
    // after one, and the file still ends without one.
    return { content: existing + missing.map((path) => `${eol}\n${path}`).join(''), action: 'updated', added: missing };
  }
  lines.splice(end, 0, ...missing.map((path) => path + eol));
  return { content: lines.join('\n'), action: 'updated', added: missing };
}

// What --team does to a Vibeflow block already in .gitignore: `.vibeflow/` and this edition's
// lines (`block`, its entry of GITIGNORE_BLOCKS) leave the block, which is the marker line and
// the lines under it up to the first blank one; another edition's lines and the user's own stay,
// and the marker line leaves too when no line is left under it. Every other line keeps its
// bytes, its line end included. Pure, like upsertGitignoreBlock. Gives the action 'absent' (no
// block), 'present' (none of those lines in it) or 'dropped', and the lines removed.
function dropGitignoreLines(existing, block, { marker }) {
  const paths = block.trim().split('\n').filter((line) => line !== marker);
  const chunks = existing.match(/[^\n]*\n|[^\n]+$/g) || [];
  const bare = (chunk) => chunk.replace(/\n$/, '').replace(/\r$/, '').trim();
  const markerIdx = chunks.findIndex((chunk) => bare(chunk) === marker);
  if (markerIdx === -1) return { content: existing, action: 'absent', removed: [] };
  let end = markerIdx + 1;
  while (end < chunks.length && bare(chunks[end]) !== '') end += 1;
  const under = chunks.slice(markerIdx + 1, end);
  const removed = under.filter((chunk) => paths.includes(bare(chunk))).map(bare);
  if (removed.length === 0) return { content: existing, action: 'present', removed: [] };
  const kept = under.filter((chunk) => !paths.includes(bare(chunk)));
  const blockChunks = kept.length > 0 ? [chunks[markerIdx], ...kept] : chunks[markerIdx].startsWith('\uFEFF') ? ['\uFEFF'] : [];
  return { content: [...chunks.slice(0, markerIdx), ...blockChunks, ...chunks.slice(end)].join(''), action: 'dropped', removed };
}

// The options the installer takes. An edition option, in the order that picks one when several
// are given; then the others. An argument that starts with "-" and is not here stops the run,
// except a lone `--`, which npx passes on and CLI 0.18.1 ignored: it is ignored, and an option
// after it still counts.
const EDITION_OPTIONS = { '--cursor': 'cursor', '--copilot': 'copilot', '--opencode': 'opencode', '--codex': 'codex', '--claude': 'claude', '--claude-code': 'claude' };
const OPTIONS = [...Object.keys(EDITION_OPTIONS), '--force', '--team', '--help', '-h'];

function detectEdition() {
  const args = process.argv.slice(2);
  const option = Object.keys(EDITION_OPTIONS).find((name) => args.includes(name));
  return option ? EDITION_OPTIONS[option] : null;
}

function printClaudeInstructions() {
  console.log('');
  console.log(`  ${pc.bold(pc.cyan('Vibeflow'))} ${pc.dim('— Claude Code Edition')}`);
  console.log('');
  console.log(`  Claude Code uses a ${pc.bold('plugin system')} — not file downloads.`);
  console.log('');
  console.log(`  ${pc.bold(pc.underline('Claude Desktop (Cowork)'))}`);
  console.log(`  ${pc.bold('1.')} Sidebar → ${pc.cyan('Customize')}`);
  console.log(`  ${pc.bold('2.')} Click ${pc.cyan('+')} next to "Personal plugins" → ${pc.cyan('Add marketplace')}`);
  console.log(`  ${pc.bold('3.')} Paste: ${pc.cyan(PLUGIN_MARKETPLACE_REPO)}`);
  console.log(`  ${pc.bold('4.')} Click ${pc.cyan('Sync')}`);
  console.log(`  ${pc.bold('5.')} ${pc.cyan('Browse plugins')} → Install ${pc.bold('Vibeflow')}`);
  console.log('');
  console.log(`  ${pc.bold(pc.underline('Claude Code CLI (terminal)'))}`);
  console.log(`  ${pc.cyan(`claude plugin install vibeflow --marketplace ${PLUGIN_MARKETPLACE_REPO}`)}`);
  console.log('');
  console.log(`  ${pc.dim('An older Claude Code, whose claude plugin install --help does not list --marketplace:')}`);
  console.log(`  ${pc.dim('run these two inside a Claude Code session in the terminal.')}`);
  console.log(`  ${pc.bold('1.')} ${pc.cyan(`/plugin marketplace add ${PLUGIN_MARKETPLACE_REPO}`)}`);
  console.log(`  ${pc.bold('2.')} ${pc.cyan('/plugin install vibeflow@vibeflow-marketplace')}`);
  console.log('');
  console.log(`  ${pc.bold('Then run:')} ${pc.cyan('/vibeflow:analyze')} to get started.`);
  console.log('');
  console.log(`  ${pc.dim('Plugin repo:')} ${pc.dim(`https://github.com/${PLUGIN_MARKETPLACE_REPO}`)}`);
  console.log('');
}

function printCodexInstructions() {
  console.log('');
  console.log(`  ${pc.bold(pc.cyan('Vibeflow'))} ${pc.dim('— Codex Edition')}`);
  console.log('');
  console.log(`  ${pc.bold('1.')} ${pc.cyan(`codex plugin marketplace add ${PLUGIN_MARKETPLACE_REPO}`)}`);
  console.log(`  ${pc.bold('2.')} ${pc.cyan('codex plugin add vibeflow@vibeflow-marketplace')}`);
  console.log('');
  console.log(`  ${pc.bold('Then:')} start a new Codex task and ask it to analyze the project with Vibeflow.`);
  console.log('');
  console.log(`  ${pc.dim('Plugin repo:')} ${pc.dim(`https://github.com/${PLUGIN_MARKETPLACE_REPO}`)}`);
  console.log('');
}

function printUsage() {
  console.log('');
  console.log(`  ${pc.bold(pc.cyan('Vibeflow'))} ${pc.dim('— Setup')}`);
  console.log('');
  console.log(`  ${pc.bold('Usage:')} npx setup-vibeflow@latest ${pc.cyan('<edition>')}`);
  console.log('');
  console.log(`  ${pc.bold('Editions:')}`);
  console.log(`    ${pc.cyan('--copilot')}   Install for GitHub Copilot ${pc.dim('(.github/prompts, agents, instructions, vibeflow/loop)')}`);
  console.log(`    ${pc.cyan('--cursor')}    Install for Cursor ${pc.dim('(.cursor/rules, skills, the loop kit in skills/vibeflow-implement/loop)')}`);
  console.log(`    ${pc.cyan('--opencode')}  Install for OpenCode ${pc.dim('(.opencode/agents, commands, skills, the loop kit in skills/implement/loop)')}`);
  console.log(`    ${pc.cyan('--codex')}     Show install instructions for Codex ${pc.dim('(plugin system)')}`);
  console.log(`    ${pc.cyan('--claude')}    Show install instructions for Claude Code ${pc.dim('(plugin system)')}`);
  console.log('');
  console.log(`  ${pc.bold('Options:')}`);
  console.log(`    ${pc.cyan('--force')}     Overwrite existing files, and finish an install that stopped part way`);
  console.log(`    ${pc.cyan('--team')}      For a team that uses Vibeflow: the knowledge base and the edition go to git`);
  console.log(`                ${pc.dim(`(no .gitignore block; ${VIBEFLOW_GITIGNORE_PATH} keeps each feature's papers out of git)`)}`);
  console.log(`                ${pc.dim('Without it, the install is for you alone: a .gitignore block keeps Vibeflow out of git.')}`);
  console.log('');
  console.log(`  ${pc.bold('Source:')}`);
  console.log(`    Every file comes from the latest release of ${REPO}, the tag that`);
  console.log(`    ${pc.dim(RELEASE.latestUrl)} leads to. If it cannot be found, nothing is written.`);
  console.log(`    Everything is downloaded before the first write, and ${pc.cyan(REGISTRY)} records,`);
  console.log(`    per edition, the version installed, where it came from and the installer.`);
  console.log('');
  console.log(`  ${pc.bold('Environment:')}`);
  console.log(`    ${pc.cyan(BASE_URL_ENV)}   Download from this base instead of the latest release`);
  console.log(`    ${' '.repeat(BASE_URL_ENV.length)}   ${pc.dim('(for tests and mirrors; the layout below it must match the repository)')}`);
  console.log('');
  console.log(`  ${pc.bold('Examples:')}`);
  console.log(`    ${pc.dim('$')} npx setup-vibeflow@latest --copilot`);
  console.log(`    ${pc.dim('$')} npx setup-vibeflow@latest --cursor`);
  console.log(`    ${pc.dim('$')} npx setup-vibeflow@latest --opencode`);
  console.log(`    ${pc.dim('$')} npx setup-vibeflow@latest --codex`);
  console.log(`    ${pc.dim('$')} npx setup-vibeflow@latest --claude`);
  console.log(`    ${pc.dim('$')} npx setup-vibeflow@latest --cursor --force`);
  console.log(`    ${pc.dim('$')} npx setup-vibeflow@latest --cursor --team`);
  console.log('');
}

// --- Main ---

async function main() {
  const force = process.argv.includes('--force');
  const team = process.argv.includes('--team');
  const help = process.argv.includes('--help') || process.argv.includes('-h');
  const cwd = process.cwd();

  const unknown = process.argv.slice(2).filter((arg) => arg.startsWith('-') && arg !== '--' && !OPTIONS.includes(arg));
  if (unknown.length > 0) {
    console.log('');
    log(pc.red('x'), `${unknown.length === 1 ? 'Not an option' : 'Not options'} of setup-vibeflow: ${unknown.join(', ')}. The options are ${OPTIONS.join(', ')}. Nothing was written.`);
    console.log('');
    process.exit(1);
  }

  if (help) {
    printUsage();
    process.exit(0);
  }

  const editionKey = detectEdition();

  if (!editionKey) {
    printUsage();
    process.exit(1);
  }

  if (editionKey === 'claude') {
    printClaudeInstructions();
    process.exit(0);
  }

  if (editionKey === 'codex') {
    printCodexInstructions();
    process.exit(0);
  }

  const edition = EDITIONS[editionKey];

  console.log('');
  console.log(`  ${pc.dim(`setup-vibeflow ${CLI_VERSION}`)}`);
  console.log(`  ${pc.bold(pc.cyan('Vibeflow'))} ${pc.dim(`— ${edition.name} Edition`)}`);
  console.log('');

  // Check Node.js version
  const nodeVersion = parseInt(process.versions.node.split('.')[0]);
  if (nodeVersion < 18) {
    log(pc.red('x'), `Node.js 18+ required (you have ${process.versions.node})`);
    process.exit(1);
  }

  // What is there already, read before anything is asked of the network or written.
  const markerPath = join(cwd, edition.marker);
  const markerLegacyPath = edition.markerLegacy ? join(cwd, edition.markerLegacy) : null;
  // A .vibeflow/.gitignore already in the project: the knowledge base follows it, so a run
  // without --team does not put `.vibeflow/` into a block that lacks it.
  const baseVersioned = existsSync(join(cwd, VIBEFLOW_GITIGNORE_PATH));
  const nothingWritten = 'Nothing was written.';

  // The record of earlier installs: one that cannot be read stops the install, so the entries of
  // the other editions are never lost to an overwrite.
  let registry = {};
  if (existsSync(join(cwd, REGISTRY))) {
    try {
      registry = parseRegistry(readFileSync(join(cwd, REGISTRY), 'utf-8'));
    } catch (err) {
      log(pc.red('x'), `${REGISTRY} — ${err.code ? `cannot be read (${err.code})` : err.message}: fix it, or delete it to start the record again, then run the installer again`);
      log(pc.red('x'), nothingWritten);
      console.log('');
      process.exit(1);
    }
  }

  // A stopped install's marker holds the state of the block its run read, which the run that
  // finishes it keeps: the files that run wrote say nothing of what was there before it.
  const pending = pendingOf(editionKey);
  let note = { block: undefined, team: false };
  if (existsSync(join(cwd, pending))) {
    try {
      note = pendingNote(readFileSync(join(cwd, pending), 'utf-8'));
    } catch {
      // A marker that cannot be read says nothing: the signals decide.
    }
  }
  const gitignoreState = note.block !== undefined ? note.block : blockState(existsSync(join(cwd, pending)), Boolean(registry[editionKey]), edition.files.map((file) => file.dest), (dest) => existsSync(join(cwd, dest)));
  if (!force) {
    const teamFlag = team ? ' --team' : '';
    const teamNotApplied = `--team was not applied: an install that is there changes only with --force. For a team that uses Vibeflow, run npx setup-vibeflow@latest --${editionKey} --team --force.`;
    const recorded = registry[editionKey];
    const found = installState(existsSync(join(cwd, pending)), recorded, edition.files.map((file) => file.dest), (dest) => existsSync(join(cwd, dest)), Boolean(markerLegacyPath && existsSync(markerLegacyPath)));
    if (found.state === 'unfinished') {
      log(pc.red('x'), `An earlier install of Vibeflow for ${edition.name} stopped part way: ${pending} is still there, and it goes only once the install is recorded. Run npx setup-vibeflow@latest --${editionKey}${team || note.team ? ' --team' : ''} --force to finish it.`);
      console.log('');
      process.exit(1);
    }
    if (found.state === 'recorded') {
      const version = recorded && recorded.version ? recorded.version : 'unknown';
      const source = recorded && recorded.source ? recorded.source : 'an unknown source';
      log(pc.yellow('!'), `Vibeflow ${version} already installed for ${edition.name}, from ${source} (${REGISTRY}). Use --force to reinstall it from the latest release.`);
      if (team) log(pc.yellow('!'), teamNotApplied);
      console.log('');
      process.exit(0);
    }
    if (found.state === 'recorded-partial') {
      const version = recorded.version || 'unknown';
      log(pc.red('x'), `${found.missing} of ${found.total} files of the ${edition.name} edition are missing, though ${REGISTRY} records Vibeflow ${version} for it. Run npx setup-vibeflow@latest --${editionKey}${teamFlag} --force to bring them back.`);
      console.log('');
      process.exit(1);
    }
    if (found.state === 'unrecorded') {
      log(pc.yellow('!'), `Vibeflow already installed for ${edition.name} by an older installer, which kept no ${REGISTRY}, so its version is unknown. Use --force to reinstall it from the latest release and record it.`);
      if (team) log(pc.yellow('!'), teamNotApplied);
      console.log('');
      process.exit(0);
    }
    if (found.state === 'partial') {
      log(pc.red('x'), `${found.missing} of ${found.total} files of the ${edition.name} edition are missing and there is no record of the install: an older version of Vibeflow, which installed fewer files, or an install that stopped part way. Run npx setup-vibeflow@latest --${editionKey}${teamFlag} --force to bring it up to date.`);
      console.log('');
      process.exit(1);
    }
  }

  // The base: the latest release's tag, or VIBEFLOW_BASE_URL. Never a branch.
  let source;
  try {
    source = await resolveSource(process.env[BASE_URL_ENV], fetch, RELEASE);
  } catch (err) {
    log(pc.red('x'), err.message);
    log(pc.red('x'), `${nothingWritten} Check the connection and run the installer again, or set ${BASE_URL_ENV} to install from another base.`);
    console.log('');
    process.exit(1);
  }

  // The version the base holds, and the loop kit's manifest, read and checked before anything is written
  let version;
  try {
    version = pluginVersion(await downloadFile(source.base, PLUGIN_MANIFEST), PLUGIN_MANIFEST);
  } catch (err) {
    log(pc.red('x'), err.message);
    log(pc.red('x'), nothingWritten);
    console.log('');
    process.exit(1);
  }
  log(pc.cyan('→'), `Vibeflow ${version}, from ${source.source}`);
  console.log('');

  const kitBaseUrl = `${source.base}/${KIT_DIR}`;
  let kitFiles;
  try {
    kitFiles = await loadKitFiles(kitBaseUrl, edition.kitDest);
  } catch (err) {
    log(pc.red('x'), `loop kit — ${err.message}`);
    log(pc.red('x'), nothingWritten);
    process.exit(1);
  }
  if (kitFiles === null) {
    log(pc.yellow('!'), `loop kit — ${kitBaseUrl}/${KIT_MANIFEST} answered 404, so this base has no kit; installing ${edition.name} without it (implement --loop and stats need it: rerun with --force once the base has it)`);
    kitFiles = [];
  }
  const files = [...edition.files, ...kitFiles].map((file) => ({ ...file, baseUrl: `${source.base}/${file.from || edition.dir}` }));

  // Every path the install may write is checked before the first download: a link in the project
  // that leads out of it refuses the whole install, so nothing lands half installed or outside.
  // A check that fails refuses like a path that leads out, with its reason: the project folder
  // itself first, since every other path is measured against where it lands. Each refusal has a
  // kind (a link, a hard link, a check that could not run), and the closing lines give the remedy
  // for each kind that is there, since what undoes a link does nothing for a hard link.
  const writes = [...files.map((file) => file.dest), 'AGENTS.md', '.gitignore', VIBEFLOW_GITIGNORE_PATH, REGISTRY, pending];
  if (edition.handleCopilotInstructions) writes.push('.github/copilot-instructions.md');
  const refused = [];
  const unresolved = (err, dest) => {
    const where = err.path ? relative(cwd, err.path) || '.' : dest;
    if (err.code === 'ELOOP') return { dest, reason: `${where} is a loop of links, or a chain of more than 40 links, which the installer does not follow`, kind: 'link' };
    return { dest, reason: `${where} cannot be resolved (${err.code || err.message})`, kind: 'unchecked' };
  };
  let root = null;
  try {
    root = landing(cwd);
  } catch (err) {
    refused.push({ ...unresolved(err, '.'), reason: `the project folder ${cwd} cannot be resolved (${err.code || err.message})` });
  }
  for (const dest of root === null ? [] : writes) {
    try {
      const reason = landsOutside(root, cwd, dest);
      const hardLink = reason ? null : hardLinked(root, cwd, dest);
      if (reason) refused.push({ dest, reason, kind: 'link', outside: true });
      else if (hardLink) refused.push({ dest, reason: hardLink, kind: 'hard link' });
    } catch (err) {
      // A path whose links never land anywhere is refused like one that lands outside.
      refused.push(unresolved(err, dest));
    }
  }
  if (refused.length > 0) {
    for (const { dest, reason } of refused) log(pc.red('x'), `${dest} — ${reason}`);
    log(pc.red('x'), 'Nothing was installed, and --force does not change that.');
    const kinds = new Set(refused.map(({ kind }) => kind));
    if (kinds.has('link')) log(pc.dim('→'), 'Every file Vibeflow writes must land inside the project: replace each link above with a folder or file of its own, or point it inside the project.');
    if (kinds.has('hard link')) log(pc.dim('→'), 'A file with more than one name changes under every one of them when it is written, inside the project or not: give each hard link above a file of its own (copy it, then move the copy over it), and run the installer again.');
    if (kinds.has('unchecked')) log(pc.dim('→'), 'Where each path above leads could not be checked, so nothing is written through it: fix what its line names, and run the installer again.');
    if (refused.some(({ dest, outside }) => dest === 'AGENTS.md' && outside)) {
      const shared = dirname(landing(join(cwd, 'AGENTS.md')));
      log(pc.dim('→'), `AGENTS.md is shared through a link: to install with it, run the installer from ${shared}, the folder where the real file is.`);
    }
    console.log('');
    process.exit(1);
  }

  // The user's files the install edits are read as UTF-8, or the install stops before any write:
  // reading another encoding as UTF-8 would write it back garbled.
  const userText = {};
  const unreadable = [];
  const userFiles = ['AGENTS.md', '.gitignore'];
  if (edition.handleCopilotInstructions) userFiles.push('.github/copilot-instructions.md');
  for (const dest of userFiles) {
    const path = join(cwd, dest);
    if (!existsSync(path)) {
      userText[dest] = null;
      continue;
    }
    try {
      userText[dest] = decodeUserText(readFileSync(path), dest);
    } catch (err) {
      unreadable.push(`${dest} — ${err.code ? `cannot be read (${err.code})` : err.message}`);
    }
  }
  if (unreadable.length > 0) {
    for (const line of unreadable) log(pc.red('x'), line);
    log(pc.red('x'), `${nothingWritten} The files above are yours and stay as they are.`);
    console.log('');
    process.exit(1);
  }

  // Every download ends before the first write: a network that fails at any point leaves the
  // project as it was.
  const planned = [];
  let skipped = 0;
  let agentsSource;
  let snippetSource = null;
  try {
    for (const file of files) {
      if (existsSync(join(cwd, file.dest)) && !force) {
        log(pc.dim('-'), `${pc.dim(file.dest)} ${pc.dim('(exists, skipped)')}`);
        skipped++;
        continue;
      }
      planned.push({ dest: file.dest, content: await downloadFile(file.baseUrl, file.src) });
    }
    agentsSource = await downloadFile(`${source.base}/${edition.dir}`, edition.agentsSrc);
    if (edition.handleCopilotInstructions && userText['.github/copilot-instructions.md'] !== null) {
      snippetSource = await downloadFile(`${source.base}/${edition.dir}`, 'copilot-instructions.md');
    }
  } catch (err) {
    log(pc.red('x'), err.message);
    log(pc.red('x'), `${nothingWritten} Every file is downloaded before the first write: run the installer again.`);
    console.log('');
    process.exit(1);
  }

  // What each edited file becomes, worked out before the first write too.
  const agents = upsertDelimitedBlock(userText['AGENTS.md'], extractAgentsAppendContent(agentsSource), '## Vibeflow Methodology');
  const agentsNote = {
    created: `AGENTS.md ${pc.dim('(created)')}`,
    replaced: `AGENTS.md ${pc.dim('(vibeflow block updated)')}`,
    appended: `AGENTS.md ${pc.dim('(appended vibeflow block)')}`,
    'legacy-append': `AGENTS.md ${pc.dim('(new delimited block appended — please remove the old vibeflow block manually)')}`,
  }[agents.action];
  const edits = [{ dest: 'AGENTS.md', content: agents.content, icon: agents.warning ? pc.yellow('!') : pc.green('+'), note: agentsNote }];

  if (edition.handleCopilotInstructions) {
    const existing = userText['.github/copilot-instructions.md'];
    const snippet = snippetSource === null ? null : extractCopilotInstructionsSnippet(snippetSource);
    if (existing === null) {
      log(pc.dim('-'), `${pc.dim('.github/copilot-instructions.md')} ${pc.dim('(not found, skipping — instructions auto-loaded)')}`);
    } else if (snippet) {
      const result = upsertDelimitedBlock(existing, snippet, '## Vibeflow');
      const note = {
        replaced: `.github/copilot-instructions.md ${pc.dim('(vibeflow snippet updated)')}`,
        appended: `.github/copilot-instructions.md ${pc.dim('(appended vibeflow snippet)')}`,
        'legacy-append': `.github/copilot-instructions.md ${pc.dim('(new delimited snippet appended — please remove the old vibeflow block manually)')}`,
      }[result.action];
      edits.push({ dest: '.github/copilot-instructions.md', content: result.content, icon: result.warning ? pc.yellow('!') : pc.green('+'), note });
    }
  }

  // .gitignore. Alone (the default), Vibeflow's paths go into a block, so they stay out of git;
  // an installed edition (gitignoreState) whose lines were taken out gets none back. With --team, no block: a
  // block already there loses .vibeflow/ and this edition's lines, and .vibeflow/.gitignore
  // keeps each feature's papers out while the knowledge base goes to git.
  const block = GITIGNORE_BLOCKS[editionKey];
  let gitignoreChanged = false;
  let takenOut = false;
  let finalGitignore = userText['.gitignore'] || '';
  if (team) {
    const result = dropGitignoreLines(userText['.gitignore'] || '', block, { marker: GITIGNORE_MARKER });
    if (result.action === 'dropped') {
      gitignoreChanged = true;
      edits.push({ dest: '.gitignore', content: result.content, icon: pc.green('+'), note: `.gitignore ${pc.dim(`(--team: ${result.removed.join(', ')} left the Vibeflow block)`)}` });
    } else {
      log(pc.dim('-'), `${pc.dim('.gitignore')} ${pc.dim(`(--team: no ${edition.name} line in a Vibeflow block, nothing to take out)`)}`);
    }
    if (existsSync(join(cwd, VIBEFLOW_GITIGNORE_PATH))) {
      log(pc.dim('-'), `${pc.dim(VIBEFLOW_GITIGNORE_PATH)} ${pc.dim('(exists, kept)')}`);
    } else {
      edits.push({ dest: VIBEFLOW_GITIGNORE_PATH, content: VIBEFLOW_GITIGNORE, icon: pc.green('+'), note: `${VIBEFLOW_GITIGNORE_PATH} ${pc.dim("(the knowledge base goes to git; each feature's papers stay out)")}` });
    }
  } else {
    // With .vibeflow/.gitignore there, a block written now leaves `.vibeflow/` out.
    const aloneBlock = baseVersioned ? block.split('\n').filter((line) => !GITIGNORE_UPDATES.shared.includes(line)).join('\n') : block;
    const result = upsertGitignoreBlock(userText['.gitignore'] || '', aloneBlock, {
      marker: GITIGNORE_MARKER,
      shared: GITIGNORE_UPDATES.shared,
      since: GITIGNORE_UPDATES.since[editionKey] || [],
      installed: gitignoreState !== null,
      recorded: gitignoreState === 'recorded',
    });
    finalGitignore = result.content;
    if (result.action === 'present') {
      log(pc.dim('-'), `${pc.dim('.gitignore')} ${pc.dim('(Vibeflow block already present)')}`);
    } else if (result.action === 'taken-out') {
      takenOut = true;
      log(pc.dim('-'), `${pc.dim('.gitignore')} ${pc.dim(`(the ${edition.name} lines were taken out of the Vibeflow block, so they stay out)`)}`);
    } else {
      const note = result.action === 'appended'
        ? `.gitignore ${pc.dim('(Vibeflow paths added)')}`
        : `.gitignore ${pc.dim(`(Vibeflow block gained ${result.added.join(', ')})`)}`;
      edits.push({ dest: '.gitignore', content: result.content, icon: pc.green('+'), note });
    }
  }

  // The writes. The pending marker goes first, so the first one after it that fails ends the
  // install with exit 1, no record and the marker left, and the next run without --force sees an
  // install that stopped part way. The marker itself failing leaves no file written. Under its
  // first line, for the run that finishes the install: the state of the block this run read
  // (pendingNote) and the mode asked.
  try {
    writeInside(root, cwd, pending, `An install of Vibeflow for ${edition.name} started here and has not finished. Run npx setup-vibeflow@latest --${editionKey}${team ? ' --team' : ''} --force to finish it.\nblock: ${gitignoreState || 'first'}\nmode: ${team ? 'team' : 'alone'}\n`);
  } catch (err) {
    log(pc.red('x'), `${pending} — ${err.message}`);
    log(pc.red('x'), 'No file was written. Fix what the line above names, then run the installer again.');
    console.log('');
    process.exit(1);
  }
  const record = { ...registry, [editionKey]: { version, source: source.source, installer: CLI_VERSION } };
  const steps = [
    ...planned.map(({ dest, content }) => ({ dest, content, icon: pc.green('+'), note: dest })),
    ...edits,
    { dest: REGISTRY, content: `${JSON.stringify(record, null, 2)}\n`, icon: pc.green('+'), note: `${REGISTRY} ${pc.dim(`(${edition.name}: ${version} from ${source.source})`)}` },
  ];
  let written = 0;
  for (const [index, step] of steps.entries()) {
    if (index === planned.length) console.log('');
    try {
      writeInside(root, cwd, step.dest, step.content);
    } catch (err) {
      log(pc.red('x'), `${step.dest} — ${err.message}`);
      console.log('');
      log(pc.red('x'), `The install stopped part way: ${written} of ${steps.length} writes were done, and ${REGISTRY} does not record it. Fix what the line above names, then run npx setup-vibeflow@latest --${editionKey}${team ? ' --team' : ''} --force.`);
      console.log('');
      process.exit(1);
    }
    written++;
    log(step.icon, step.note);
  }
  try {
    unlinkSync(join(cwd, pending));
  } catch (err) {
    log(pc.red('x'), `${pending} — ${err.message}: the install is done and recorded, but this marker says it stopped part way. Delete it.`);
    console.log('');
    process.exit(1);
  }

  // Summary
  console.log('');
  if (planned.length > 0) {
    log(pc.green('✓'), pc.bold(`Done! ${planned.length} files installed: Vibeflow ${version} from ${source.source}.`));
  } else if (skipped > 0) {
    log(pc.yellow('!'), pc.bold(`All files already exist. Vibeflow ${version} from ${source.source} recorded.`));
  }
  console.log('');
  if (team) {
    const paths = block.trim().split('\n').filter((line) => line !== GITIGNORE_MARKER && !GITIGNORE_UPDATES.shared.includes(line));
    const commit = ['AGENTS.md', '.vibeflow', ...paths];
    if (edits.some(({ dest }) => dest === '.github/copilot-instructions.md')) commit.push('.github/copilot-instructions.md');
    if (gitignoreChanged) commit.push('.gitignore');
    log(pc.cyan('→'), `Mode: team. The knowledge base and the ${edition.name} edition go to git, and ${VIBEFLOW_GITIGNORE_PATH} keeps each feature's papers out. Commit them:`);
    log(' ', `git add ${commit.join(' ')}`);
  } else {
    // The knowledge base follows .vibeflow/.gitignore when no `.vibeflow/` line hides it.
    const baseFollows = baseVersioned && !finalGitignore.split('\n').some((line) => line.replace(/\r$/, '').trim() === '.vibeflow/');
    let kept = takenOut ? `The ${edition.name} lines stay out of .gitignore, as they were left` : baseFollows ? `The .gitignore block keeps the ${edition.name} edition out of git` : 'The .gitignore block keeps Vibeflow out of git';
    if (baseFollows) kept += `, and the knowledge base follows ${VIBEFLOW_GITIGNORE_PATH}`;
    log(pc.cyan('→'), `Mode: alone. ${kept}. For a team that uses Vibeflow, run the installer again with --team --force.`);
  }
  log(pc.cyan('→'), edition.doneMessage);
  console.log('');
}

main().catch((err) => {
  console.error('');
  console.error(`  ${pc.red('Error:')} ${err.message}`);
  console.error('');
  process.exit(1);
});
