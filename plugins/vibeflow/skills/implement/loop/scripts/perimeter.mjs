#!/usr/bin/env node
// Perimeter of a round: what changed since the base outside the globs the briefing allowed.
// Counts what was committed since the base, what is modified in the worktree (staged or not,
// deletions and both sides of a rename included) and what is new and not ignored.

import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';

// The kit needs Node 18 or later (Node 16 has no global fetch): below it, say so and exit 64 first.
if (Number(process.versions.node.split('.')[0]) < 18) {
  process.stderr.write(`perimeter.mjs: needs Node.js 18 or later; found ${process.versions.node}\n`);
  process.exit(64);
}

const USAGE = `usage: perimeter.mjs <dir> <base> <glob>...

Lists every file changed since <base> (committed, modified, deleted, untracked and not
ignored) that no <glob> matches. "**" matches any depth, "*" and "?" stay inside one folder,
a trailing "/" means everything below that folder.
The knowledge base the analyze workflow writes (.vibeflow/index.md, conventions.md,
decisions.md and the Markdown documents under patterns/) is not a change when it is
untracked: it stays out of the changed files, and a line before the count says how many paths
it left out. Tracked, it counts; any other file under patterns/ always counts. An untracked rule
book (.vibeflow/rules.md) equal to the main checkout's, in a linked worktree, stays out with it.

exit 0 inside · 1 outside · 64 bad arguments, unknown base or not a git repository`;

// rule book mark: start
// The same block in every script that looks for it: a test keeps the copies identical.
// The rule book is on only with this line in the file: a project that has a .vibeflow/rules.md of
// its own sees no difference.
const RULE_BOOK = '.vibeflow/rules.md';
const ruleBookOn = (text) => /^\s*<!--\s*vibeflow:rules\s*-->\s*$/m.test(text ?? '');
// rule book mark: end

// main checkout: start
// The same block in every script that looks for it: a test keeps the copies identical.
// The main checkout of the linked worktree that holds <dir>; null when <dir> is in the main one, in
// a worktree of a bare repository or outside git. It is the first "worktree" line of git worktree
// list --porcelain, compared with the top of <dir> by realpath. In a worktree of a submodule that
// line is the submodule's git folder (<super>/.git/modules/<x>), not a checkout: the main checkout
// is its core.worktree, resolved from it.
function checkoutGit(dir, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const result = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8', timeout: 20_000 });
  return result.status === 0 ? result.stdout : null;
}

function checkoutPath(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

function mainCheckout(dir) {
  const top = checkoutGit(dir, ['rev-parse', '--show-toplevel'])?.trim();
  const entry = /^worktree (.+)$/m.exec(checkoutGit(dir, ['worktree', 'list', '--porcelain']) ?? '')?.[1];
  if (!top || !entry) return null;
  const isCheckout = checkoutGit(entry, ['rev-parse', '--is-inside-work-tree'])?.trim() === 'true';
  const worktree = isCheckout ? entry : checkoutGit(entry, ['--git-dir=' + entry, 'config', 'core.worktree'])?.trim();
  const main = worktree ? resolve(entry, worktree) : null;
  return main && checkoutPath(main) !== checkoutPath(top) ? main : null;
}
// main checkout: end

// knowledge base paths: start
// The same block in review-package.mjs and perimeter.mjs: a test keeps the two identical.
// What the analyze workflow writes under .vibeflow/ (index.md, conventions.md, decisions.md and
// the Markdown documents under patterns/): new, untracked and not ignored, it is the project's
// knowledge copied into the checkout, never a change. Tracked and changed, it is a change like
// any other file. Any other file under patterns/ (a script, an image) is a change.
const KNOWLEDGE_FILES = ['.vibeflow/index.md', '.vibeflow/conventions.md', '.vibeflow/decisions.md'];
const isKnowledgeDoc = (path) => KNOWLEDGE_FILES.includes(path) || (path.startsWith('.vibeflow/patterns/') && path.endsWith('.md'));
// The rule book that came with it into a linked worktree is a copy too, as long as it is on and,
// byte for byte, the one of the main checkout. Any other new one is a change.
function isBookCopy(dir, path) {
  const main = path === RULE_BOOK ? mainCheckout(dir) : null;
  if (!main) return false;
  try {
    const here = readFileSync(resolve(dir, path));
    return ruleBookOn(here.toString()) && readFileSync(resolve(main, path)).equals(here);
  } catch {
    return false;
  }
}
// Of the untracked paths of the checkout, those that are the project's knowledge.
const knowledgeOf = (dir, untracked) => new Set(untracked.filter((path) => isKnowledgeDoc(path) || isBookCopy(dir, path)));
const knowledgeLeftOut = (paths) => `Knowledge base left out: ${paths.size} untracked path(s) under .vibeflow/ (index.md, conventions.md, decisions.md, patterns/${paths.has(RULE_BOOK) ? ', rules.md' : ''}); they are the project's knowledge, not a change.`;
// knowledge base paths: end

function cleanEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
}

function fail(message) {
  console.error(`perimeter: ${message}`);
  process.exit(64);
}

function git(dir, args) {
  const result = spawnSync('git', args, { cwd: dir, env: cleanEnv(), encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  if (result.error) fail(`git could not run: ${result.error.message}`);
  if (result.status !== 0) fail(`git ${args.join(' ')} failed: ${result.stderr.trim().slice(0, 200)}`);
  return result.stdout;
}

function paths(output) {
  return output.split('\0').filter(Boolean);
}

function globToRegex(glob) {
  let pattern = glob.replace(/^\.\//, '');
  if (pattern.endsWith('/')) pattern += '**';
  let out = '';
  for (let i = 0; i < pattern.length; i += 1) {
    if (pattern.startsWith('**/', i)) {
      out += '(?:.*/)?';
      i += 2;
    } else if (pattern.startsWith('**', i)) {
      out += '.*';
      i += 1;
    } else if (pattern[i] === '*') {
      out += '[^/]*';
    } else if (pattern[i] === '?') {
      out += '[^/]';
    } else {
      out += pattern[i].replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${out}$`);
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  if (argv.length < 3) fail(`expected <dir> <base> <glob>...\n\n${USAGE}`);
  const [dirArg, base, ...globs] = argv;
  const dir = git(resolve(dirArg), ['rev-parse', '--show-toplevel']).trim();
  const known = spawnSync('git', ['rev-parse', '--verify', '--quiet', `${base}^{commit}`], { cwd: dir, env: cleanEnv() });
  if (known.status !== 0) fail(`base ${base} is not a commit in ${dir}`);

  const rules = globs.map(globToRegex);
  const untracked = paths(git(dir, ['ls-files', '--others', '--exclude-standard', '-z']));
  const knowledge = knowledgeOf(dir, untracked);
  const changed = new Set([
    ...paths(git(dir, ['diff', '--no-ext-diff', '--no-textconv', '--name-only', '--no-renames', '-z', base, '--'])),
    ...untracked.filter((path) => !knowledge.has(path)),
  ]);
  const outside = [...changed].filter((path) => !rules.some((rule) => rule.test(path))).sort();

  if (knowledge.size > 0) console.log(knowledgeLeftOut(knowledge));
  if (changed.size === 0) {
    console.log(`nothing changed since ${base}: no file was checked (is the base right?)`);
    return 0;
  }
  console.log(`${changed.size} file(s) changed since ${base}; ${outside.length} outside the perimeter`);
  for (const path of outside) console.log(`outside ${path}`);
  return outside.length > 0 ? 1 : 0;
}

const code = await main(process.argv.slice(2));
// Exit once stdout and stderr have handed over what is queued, without waiting for an open handle.
process.stdout.write('', () => process.stderr.write('', () => process.exit(code)));
