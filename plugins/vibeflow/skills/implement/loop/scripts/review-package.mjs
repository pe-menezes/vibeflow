#!/usr/bin/env node
// Review package: the round's diff in one file, for the auditor and the re-auditor to read at once.
// Commits since the base, status, changed files, the diff with 10 lines of context (committed and not) and
// every new file. For a re-audit the base is the commit of the audited round, so the package is
// the fix diff only. A package over the cap names what it left out; an empty one says so. A file
// diff with a line that looks like a secret stays out whole, named with its size and that line,
// and every hunk header comes in as its line numbers only, without the function context. No line
// the package writes looks like a secret: a file diff whose path does stays out whole too, a commit
// title that does leaves its short hash, any other such line becomes a note, and the finished
// text is checked line by line before it is written.
// Nothing under .vibeflow/ counts as a change on its own, but a rule book that is on
// (.vibeflow/rules.md, what the product promises); the loop's artifact folders there stay
// out, counted, and so does the knowledge base when it is untracked (a copy of the main
// checkout's, in a worktree); the rest (specs, PRDs, a tracked knowledge base) comes in as context.

import { spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';

// The kit needs Node 18 or later (Node 16 has no global fetch): below it, say so and exit 64 first.
if (Number(process.versions.node.split('.')[0]) < 18) {
  process.stderr.write(`review-package.mjs: needs Node.js 18 or later; found ${process.versions.node}\n`);
  process.exit(64);
}

const DEFAULT_MAX_BYTES = 400_000;

// Written by the loop itself (state, briefings, progress, packages, reports): never the change under
// review. In a plugin project `.vibeflow/` is not ignored, and an earlier report would otherwise
// turn an empty package into a non-empty one.
const ARTIFACT_FOLDERS = ['loop', 'briefings', 'progress', 'reviews', 'audits'];
const isArtifact = (path) => ARTIFACT_FOLDERS.some((folder) => path.startsWith(`.vibeflow/${folder}/`));
const ARTIFACT_PATHSPEC = ['--', '.', ...ARTIFACT_FOLDERS.map((folder) => `:(exclude).vibeflow/${folder}/`)];
// Specs, PRDs and the knowledge base are context for a change, never a change by themselves.
const isVibeflow = (path) => path.startsWith('.vibeflow/');
const OUTSIDE_VIBEFLOW = ['--', '.', ':(exclude).vibeflow/'];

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

// secret detector: begin
// The same block in check-briefing.mjs and review-package.mjs: a kit script imports only node:
// modules, and a test keeps the two identical. It knows a secret by its format, by the name it is
// set to and by its shape, so a brand or a language it never heard of does not hide one. The
// patterns are split so secret scanners do not flag this file, and every repeat has a ceiling, so
// a long line costs time in proportion to its length.
const SECRET = new RegExp([
  'sk-' + 'proj-', 'sk-' + 'ant-', 'gh' + '[pousr]_[A-Za-z0-9]{20,}', 'github' + '_pat_',
  'AK' + 'IA[0-9A-Z]{16}', 'xox' + '[baprs]-[A-Za-z0-9-]{10,}',
  '-----BEGIN [A-Z ]*PRIVATE ' + 'KEY-----',
  '[sr]k' + '_live_[A-Za-z0-9]{10,}', 'AI' + 'za[0-9A-Za-z_-]{35}',
  // The address of a webhook: who has it can post.
  'hooks\\.slack\\.com/services/T', 'discord(?:app)?\\.com/api/webhooks/\\d',
  // A signed token (JWT): its header and the start of what it carries.
  'ey' + 'J[A-Za-z0-9_-]{8,256}\\.ey' + 'J[A-Za-z0-9_-]{8}',
  // A bearer token; with no digit it is the name of one (YOUR_API_KEY).
  '[Bb]earer[ \\t]{1,16}(?=[A-Za-z._~+/=-]{0,64}\\d)[A-Za-z0-9._~+/=-]{20}',
  // A name that says it holds a secret (any case; it starts at a word boundary and has at most 64
  // characters on each side of the word), set with = or : to a literal value of 8 to 256
  // characters: quoted, with no space and no $; or bare, running to the end of the line (a ; or ,
  // and a comment may follow, and a \r or a Unicode line separator ends the line too). Not a
  // literal value: one read from a call or the environment, the word undefined, null, true, false,
  // none or nil alone (any case; a quote before the word must close right after it), or a path (it
  // starts with / or .).
  '\\b[\\w.-]{0,64}(' + ['PASSWORD', 'PASSWD', 'SECRET', 'TOKEN', 'API[_-]?KEY', 'PRIVATE[_-]KEY', 'ACCESS[_-]KEY']
    .map((word) => word.replace(/[A-Z]/g, (c) => `[${c}${c.toLowerCase()}]`)).join('|') + ')[\\w.-]{0,64}["\']?[ \\t]{0,64}[=:][ \\t]{0,64}'
    + '(?!(?<quote>["\']?)([/.]|(' + ['UNDEFINED', 'NULL', 'TRUE', 'FALSE', 'NONE', 'NIL']
      .map((word) => word.replace(/[A-Z]/g, (c) => `[${c}${c.toLowerCase()}]`)).join('|') + ')\\k<quote>(?![A-Za-z0-9_+/=@:-])))'
    + '("[^\\s"$]{8,256}"|\'[^\\s\'$]{8,256}\'|[A-Za-z0-9_+/=@:-]{8,256}(?=[ \\t]{0,64}[;,]?[ \\t]{0,64}(#|//|[\\r\\n\\u2028\\u2029]|$)))',
].join('|'));
// An address with a password, whatever its scheme, with a user or without one. In an address of
// the web an @ can also be in the path, so there the password has no slash.
const ADDRESS = /(?<![A-Za-z0-9])(?:(?:https?|wss?|ssh):\/\/[^:\s/?#@"'`()]{0,256}:([^@\s/?#"'`()]{1,256})|(?!(?:[a-z]{1,16}\+)?(?:https?|wss?|ssh):)[A-Za-z][A-Za-z0-9+.-]{0,31}:\/\/[^:\s/]{0,256}:([^@\s]{1,256}))@/g;
// A value between quotes, wherever it is; and a bare one, set to a name or inside a tag.
const QUOTED = /(["'`])([^\s"'`]{8,256})\1/g;
const BARE = /(?:=>|:=|[=:>])[ \t]{0,64}(?=([^\s"'`;<]{8,256}))/g;
// The name before a value and what joins the two: name = , "name": , 'name' => , set('name', ,
// key="name" value= , <name> , <item name="name">.
const NAME = /([\p{L}\p{N}_.-]{1,64})(["'`]?\]?[ \t]{0,16}(?:=>|:=|[=:])|["'][ \t]{0,16},|["'][ \t]{1,16}value=|["']?>)[ \t]{0,64}$/u;
// What a password is called where it is not called password, and what a key is called. The words
// are few on purpose: a generated key needs none of them.
const SAYS_SECRET = /passw(?:or)?d|secret|token|api[_-]?key|private[_-]?key|access[_-]?key/i;
const PASSWORD = new Set(['passphrase', 'senha', 'contraseña', 'contrasena', 'passe', 'passwort', 'kennwort', 'wachtwoord']);
const KEY = new Set(['key', 'chave', 'clave', 'llave', 'cle', 'clé', 'chiave', 'schluessel', 'schlüssel', 'sleutel']);
// A name that ends in one of these has something that anybody may read.
const NO_SECRET = new Set(['id', 'ids', 'hash', 'checksum', 'digest', 'integrity', 'etag', 'fingerprint', 'revision', 'commit', 'sha', 'h1']);

const wordsOf = (name) => name.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').toLowerCase().split(/[^\p{L}\p{N}]+/u)
  .map((word) => word.replace(/(?<=\p{L}{3})\d+$/u, '')).filter(Boolean);

// What stands in the place of a value: a variable, a field of a template, a placeholder, a mask.
const isVariable = (value) => /^(?:[$#@%]?\{[^}]*\}+|\$\([^)]*\)|\$\w+|<[^>]*>|%\(?\w*\)?[sdvq]|%\w+%|\[[^\]]*\]|\\\([^)]*\)|[*.…•]+)$/i.test(value);

// A generated key looks like no word: small letters, capitals and digits that change from one to
// the next at almost every character, with a fair share of each and a long run with no hyphen,
// which a name made of short words does not have. A checksum looks the same, and says what it is.
function isGenerated(value) {
  if (!/[\w+/=~-]{24}/.test(value) || /^(?:sha\d+|md5|h1)[-:=]|^0x[\da-f]+$/i.test(value)) return false;
  return value.split(/[.:]/).some((part) => {
    if (!/^[\w+/=~-]{24,}$/.test(part) || !/[A-Za-z\d]{14}/.test(part)) return false;
    const [small, capitals, digits] = [/[a-z]/g, /[A-Z]/g, /\d/g].map((kind) => (part.match(kind) ?? []).length);
    const size = small + capitals + digits;
    const runs = part.match(/[a-z]+|[A-Z]+|\d+/g) ?? [];
    return size >= 24 && size / runs.length < 2.1 && Math.min(small, capitals) >= size * 0.15 && digits > 0;
  });
}

// What a value has to be, whatever the name: letters and digits, and no variable. A bare one that
// has a bracket is a piece of code.
const isLiteral = (value, quote) => /\d/.test(value) && /\p{L}/u.test(value) && (quote || !/[()[\]{}<>|\\;]/.test(value)) && !isVariable(value);

// Whether a literal is a secret, by what is written before it: the name it is set to.
function isSecret(before, value, quote) {
  const [, name, link] = NAME.exec(before) ?? [, '', ''];
  const words = wordsOf(name);
  const last = words.at(-1) ?? '';
  const isKey = words.some((word) => KEY.has(word));
  const saysSecret = SAYS_SECRET.test(name);
  // In an address, a long piece is as a rule what a page or a file is known by.
  const isAddress = /^\/\/|:\/\//.test(value) || (!isKey && !saysSecret && !/^sig/.test(last) && /:\/\/\S*$/.test(before));
  // In a document, what is between backticks can be a file, a command or the name of anything.
  if (isAddress || (quote === '`' && (!name || /[.:/]/.test(value)))) return false;
  if (!NO_SECRET.has(last) && !words.includes('public')) {
    if (isGenerated(value)) return true;
    // Under the name of a key, small letters and digits alone (or hexadecimal) are enough.
    if (isKey && /[a-z\d]{24}/i.test(value) && value.match(/\d+/g).length >= 4) return true;
  }

  // From here on only the name says it, so the value cannot be a path or the name of something:
  // settings.token2, password2, refreshToken2.
  if (/^[/.~]|\$[A-Za-z_{(]/.test(value)) return false;
  if (/^[!&*]?[A-Za-z_$][\w$]*(?:(?:[?!]?\.|::|->)[A-Za-z_$][\w$]*)+[!?]?$/.test(value) && !quote) return false;
  const isName = /^[A-Za-z_-]+\d{1,2}$/.test(value);
  // Two texts given to a function are a name and its value when the first one ends in the word
  // (DB_PASSWORD, and not tokens.json) and the second one could be a password.
  if (link.endsWith(',') && (!quote || isName || !/(?:passw(?:or)?d|secret|token|key|pass|pwd)$/.test(last) || !/^[\w!@#%^&*~?+=.$-]+$/.test(value))) return false;
  // After a >, the name opens the tag that the value is in: not </token>, nor token->next.
  if (link.endsWith('>') && !/=>[ \t]*$|<[^/<>]*>[ \t]*$/.test(before)) return false;
  // A bare value is set as in a .env or a command (NAME=value), in a tag or in YAML.
  const isTight = /[^\s:]=$|>$/.test(before);
  if (!quote && !isTight && !/[^\s:]:[ \t]+$/.test(before)) return false;
  if (saysSecret) return Boolean(quote) || /[!#%^&*~?]/.test(value) || (isTight && !isName);
  if (words.some((word) => PASSWORD.has(word))) return true;
  // "pass:" is as well how a test says that it passed, and how a document counts its rounds.
  if (!/^(?:pass|pwd)$/.test(last)) return false;
  return isTight || /["']/.test(quote) || (words.length > 1 && !quote && !/[.:/]/.test(value));
}

function holdsSecret(text) {
  if (SECRET.test(text)) return true;
  for (const [address, web, other] of text.matchAll(ADDRESS)) {
    const password = web ?? other;
    // Documents are full of https://user:password@host, which is no password. A database is held
    // back all the same.
    const isExample = /^(?:pass(?:word|wd)?|pwd?|secret|token|redacted|x+)$/i.test(password) && !/^(?:postgres|mysql|mongodb|redis|amqp)/.test(address);
    if (!isExample && !isVariable(password)) return true;
  }
  const before = (end) => text.slice(Math.max(0, end - 160), end);
  for (const { index, 1: quote, 2: value } of text.matchAll(QUOTED)) {
    if (isLiteral(value, quote) && isSecret(before(index), value, quote)) return true;
  }
  for (const { index, 0: sign, 1: whole } of text.matchAll(BARE)) {
    const value = whole.replace(/[,)\]}]+$/, '');
    if (isLiteral(value, '') && isSecret(before(index + sign.length), value, '')) return true;
  }
  return false;
}
// secret detector: end

const USAGE = `usage: review-package.mjs <dir> <base> <out> [--max-bytes <n>]

Writes to <out> the commits since <base>, git status, each changed file with its line counts
(every path whole, a rename as both paths, a file git gives as added since <base> ending in
"| new"), the diff from <base> to the worktree with 10 lines
of context, and every untracked, not ignored file. File diffs that do
not fit under --max-bytes (default ${DEFAULT_MAX_BYTES}) are left out and listed at the top.
A file diff with a line that looks like a secret or credential (the detector of
check-briefing.mjs: a known key or token format, an address with a password, a name such as
PASSWORD, SECRET or TOKEN set to a literal value, or a value with the shape of a generated
key, in any language; the kit README has the details) is left out whole and listed under
WITHHELD at the top, with its size and the number of the first line that matched (in the base,
for a removed line): read it with git. A file whose path looks like a secret is withheld the
same way, listed without its path and with the git command that lists it, also where git writes
the path between quotes (a tab, a line break, a quote or a backslash in it). Every other line that
looks like a secret (a commit title, a line of the status, the changed files or the new-file
list, the base or folder name) is replaced by a
note in its place, and a commit keeps its short hash; HEADER LINES LEFT OUT at the top counts
them and says how to read them with git. The package is checked line by line before it is
written: a line that still looks like a secret exits 2, with nothing written, and so does a path
that looks like one still in it, as it is or between quotes. Each hunk header
comes in as its line numbers only, without the function context git prints after it.
Every file comes in as git stores it: no textconv driver and no external diff runs. A new file
outside git under a filter attribute other than lfs, or a diff driver with a textconv, is never
read (on disk it may be in the clear): it is listed under WITHHELD with that reason.
Nothing under .vibeflow/ counts as a change: a change only under .vibeflow/ is empty, and the
message counts its paths. The exception is .vibeflow/rules.md with the line
<!-- vibeflow:rules --> in it, now or at <base>: a rule book that is on is a change by
itself. The loop's artifact folders there
(${ARTIFACT_FOLDERS.map((folder) => `${folder}/`).join(', ')}) are always left out and counted
at the top. The knowledge base the analyze workflow writes there (index.md, conventions.md,
decisions.md and the Markdown documents under patterns/) is left out too while it is
untracked, counted in a line at the top, and so is an untracked rule book equal to the main
checkout's, in a linked worktree; tracked and changed, it comes in like any file, and any
other file under patterns/ always does. The rest of .vibeflow/ (specs, PRDs) is in the
package as context when something changed outside it.

exit 0 written · 1 empty (nothing changed outside .vibeflow/) · 2 error`;

class PackageError extends Error {}

function cleanEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
}

function git(dir, args, { okStatuses = [0], input } = {}) {
  const result = spawnSync('git', ['-c', 'core.quotepath=false', ...args], {
    cwd: dir,
    env: cleanEnv(),
    input,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 1024,
  });
  if (result.error) throw new PackageError(`git could not run: ${result.error.message}`);
  if (!okStatuses.includes(result.status)) {
    throw new PackageError(`git ${args.join(' ')} failed: ${result.stderr.trim().slice(0, 200)}`);
  }
  return result.stdout;
}

function parseArgs(argv) {
  const positional = [];
  let maxBytes = DEFAULT_MAX_BYTES;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--max-bytes') {
      maxBytes = Number(argv[i + 1]);
      i += 1;
      if (!Number.isInteger(maxBytes) || maxBytes <= 0) throw new PackageError('--max-bytes takes a positive integer');
    } else {
      positional.push(argv[i]);
    }
  }
  if (positional.length !== 3) throw new PackageError(`expected <dir> <base> <out>\n\n${USAGE}`);
  return { dir: positional[0], base: positional[1], out: resolve(positional[2]), maxBytes };
}

function realDir(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

// A hunk header, `@@ -a,b +c,d @@`, read from the start of the line only. After it git prints a
// line of the file above the hunk (its function context), cut at 80 bytes; whatever that text
// holds, a carriage return or a line separator included, it never hides the header.
const HUNK_HEADER = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

// The file line of the first diff line that looks like a secret, or 0 when none does. Only the
// hunks are read here; the lines above the first hunk, which hold the paths, are read by
// secretInPath. An added or context line counts in the new
// file, a removed line in the base; each line is tested by looksSecret, so a line of a CRLF file
// is tested without its "\r" and a value followed by a space trim takes off still counts. The
// function context after a hunk header is a line of the file: git gives no number for it, so the
// hunk's first line is named.
function secretLine(chunk) {
  let oldLine = 0;
  let newLine = 0;
  let inHunk = false;
  for (const printed of chunk.split('\n')) {
    const line = printed.endsWith('\r') ? printed.slice(0, -1) : printed;
    const hunk = HUNK_HEADER.exec(line);
    if (hunk) {
      [oldLine, newLine] = [Number(hunk[1]), Number(hunk[2])];
      if (looksSecret(line.slice(hunk[0].length))) return newLine || oldLine || 1;
      inHunk = true;
    } else if (inHunk && line.startsWith('-')) {
      if (looksSecret(line)) return oldLine;
      oldLine += 1;
    } else if (inHunk && (line.startsWith('+') || line.startsWith(' '))) {
      if (looksSecret(line)) return newLine;
      newLine += 1;
      if (line.startsWith(' ')) oldLine += 1;
    }
  }
  return 0;
}

// A line of the diff or the package, or a path, that looks like a secret: tested without a final
// "\r" and also without the spaces at its ends that String.prototype.trim takes off (U+00A0 and
// the other Unicode spaces among them): a bare value followed by such a space, at the end of a
// path or of a line of a file, is not followed by what the detector reads as the end of it. The
// retention of a file diff (secretLine, secretInPath) and the last check use this one test, so a
// line the last check would stop keeps its file diff out instead.
function looksSecret(printed) {
  const line = printed.endsWith('\r') ? printed.slice(0, -1) : printed;
  const trimmed = line.trim();
  return holdsSecret(line) || (trimmed !== line && holdsSecret(trimmed));
}

// Whether a file diff's path looks like a secret: the path, the `## New file:` heading, or a line
// above the first hunk (`diff --git`, `---`, `+++`, a rename, a copy or a binary notice) that
// looks like one or names a path that does. Such a diff stays out whole, like one with a secret
// line.
function secretInPath(chunk, namesHiddenPath) {
  if (looksSecret(chunk.path) || (chunk.heading && looksSecret(chunk.heading))) return true;
  if (namesHiddenPath(chunk.path) || (chunk.heading && namesHiddenPath(chunk.heading))) return true;
  for (const line of chunk.text.split('\n')) {
    if (HUNK_HEADER.test(line)) return false;
    if (looksSecret(line) || namesHiddenPath(line)) return true;
  }
  return false;
}

// Git writes a path holding a control character, a quote or a backslash between quotes, with that
// character escaped (core.quotepath=false leaves every other character as it is). The closing
// quote then follows the path, and the detector may no longer match a line that names it.
const QUOTED_ESCAPES = { '\x07': '\\a', '\b': '\\b', '\t': '\\t', '\n': '\\n', '\v': '\\v', '\f': '\\f', '\r': '\\r', '"': '\\"', '\\': '\\\\' };

// The forms in which a line git prints can hold a path: the path itself and, when git quotes it,
// the escaped text between the quotes.
function printedForms(path) {
  const quoted = path.replace(/[\x00-\x1f"\\\x7f]/g, (c) => QUOTED_ESCAPES[c] ?? `\\${c.charCodeAt(0).toString(8).padStart(3, '0')}`);
  return quoted === path ? [path] : [path, quoted];
}

// The new files outside git that the package reads from the disk although git keeps them in
// another form: a `filter` attribute other than lfs (git-crypt and its kind store the file
// encrypted and leave it in the clear on disk), or a `diff` driver with a textconv (a decrypting
// driver says the stored form is not the readable one). Each maps to the reason it stays out.
// The attributes come from wherever git reads them (.gitattributes, .git/info/attributes, the
// global attributes file) and the driver from any level of the configuration.
function keptInClear(dir, paths) {
  const reasons = new Map();
  if (!paths.length) return reasons;
  const fields = git(dir, ['check-attr', '-z', '--stdin', 'filter', 'diff'], { input: `${paths.join('\0')}\0` }).split('\0');
  const textconv = new Map();
  const hasTextconv = (driver) => {
    if (!textconv.has(driver)) {
      textconv.set(driver, git(dir, ['config', '--get', `diff.${driver}.textconv`], { okStatuses: [0, 1] }).trim() !== '');
    }
    return textconv.get(driver);
  };
  const unnamed = new Set(['unspecified', 'unset', 'set']);
  for (let i = 0; i + 2 < fields.length; i += 3) {
    const [path, attribute, value] = [fields[i], fields[i + 1], fields[i + 2]];
    if (reasons.has(path)) continue;
    if (attribute === 'filter' && value !== 'unspecified' && value !== 'unset' && value !== 'lfs') {
      reasons.set(path, `new outside git with filter "${value}", so the disk copy may be in the clear`);
    } else if (attribute === 'diff' && !unnamed.has(value) && hasTextconv(value)) {
      reasons.set(path, `new outside git with diff "${value}", whose driver has a textconv, so the disk copy may be in the clear`);
    }
  }
  return reasons;
}

// The size of a file on disk, 0 when it cannot be read.
function diskBytes(path) {
  try {
    return lstatSync(path).size;
  } catch {
    return 0;
  }
}

// What the New files section says when no file is untracked.
const NO_UNTRACKED = '(no untracked file in the change; a file added since the base and already in git is marked new under Files and lines)';

// What replaces, in the header, a line that looks like a secret or holds a path that does.
const LINE_NOTE = '(line left out: it looks like a secret or credential; see HEADER LINES LEFT OUT at the top)';

// The package carries each hunk header as its line numbers only: the function context is no part
// of the change, and a secret git cut short there no longer looks like one.
function withoutFunctionContext(chunk) {
  return chunk.split('\n').map((line) => HUNK_HEADER.exec(line)?.[0] ?? line).join('\n');
}

// One chunk per file, so the cap can leave out whole files and name them.
function splitDiff(diff) {
  return diff
    .split(/^(?=diff --git )/m)
    .filter((chunk) => chunk.startsWith('diff --git '))
    .map((chunk) => ({ path: chunk.match(/^diff --git a\/(.*?) b\//)?.[1] ?? '?', text: chunk }));
}

// Each changed tracked file as `git diff --numstat -z` gives it: every path whole, never cut
// short, and a rename as its two paths, never the `dir/{old => new}` form of --stat.
function changedFiles(dir, base) {
  const fields = git(dir, ['diff', '--no-ext-diff', '--no-textconv', '--submodule=short', '--numstat', '-z', base, ...ARTIFACT_PATHSPEC]).split('\0');
  const files = [];
  for (let i = 0; i < fields.length; i += 1) {
    const counts = /^(-|\d+)\t(-|\d+)\t([\s\S]*)$/.exec(fields[i]);
    if (!counts) continue;
    // A rename leaves the path field empty, and its two paths follow as fields of their own.
    const paths = counts[3] ? [counts[3]] : [fields[i + 1], fields[i + 2]];
    if (!counts[3]) i += 2;
    files.push({ added: counts[1], removed: counts[2], paths });
  }
  return files;
}

// Every path that `git diff --name-status -z` gives as added (A) since the base, with the same
// rename detection as changedFiles: committed, staged or marked with `git add -N`. A rename or a
// copy carries a score and two paths; every other status, one path.
function addedPaths(dir, base) {
  const fields = git(dir, ['diff', '--no-ext-diff', '--no-textconv', '--name-status', '-z', base, ...ARTIFACT_PATHSPEC]).split('\0');
  const added = new Set();
  for (let i = 0; i < fields.length;) {
    const status = fields[i];
    if (!status) {
      i += 1;
    } else if (/^[RC]/.test(status)) {
      i += 3;
    } else {
      if (status === 'A') added.add(fields[i + 1]);
      i += 2;
    }
  }
  return added;
}

function build({ dir: dirArg, base, out, maxBytes }) {
  const dir = git(resolve(dirArg), ['rev-parse', '--show-toplevel']).trim();
  const baseShort = spawnSync('git', ['rev-parse', '--verify', '--quiet', '--short', `${base}^{commit}`], {
    cwd: dir,
    env: cleanEnv(),
    encoding: 'utf8',
  });
  if (baseShort.status !== 0) throw new PackageError(`base ${base} is not a commit in ${dir}`);
  const head = git(dir, ['rev-parse', '--short', 'HEAD']).trim();
  const baseHash = baseShort.stdout.trim();
  // Every header line that looks like a secret, counted at the top of the package.
  let leftOutOfHeader = 0;
  const named = (name, note) => {
    if (!looksSecret(name)) return name;
    leftOutOfHeader += 1;
    return note;
  };
  const folder = named(basename(dir), '(folder name left out: it looks like a secret or credential)');
  const title = `# Review package · ${folder} · base ${baseHash} · HEAD ${head} · ${new Date().toISOString()}`;

  // A package written inside the worktree must not carry its previous copy.
  const outReal = resolve(realDir(dirname(out)), basename(out));
  const allUntracked = git(dir, ['ls-files', '--others', '--exclude-standard', '-z'])
    .split('\0')
    .filter((path) => path && resolve(dir, path) !== outReal);
  const knowledge = knowledgeOf(dir, allUntracked);
  const untracked = allUntracked.filter((path) => !isArtifact(path) && !knowledge.has(path));
  const trackedArtifacts = git(dir, ['diff', '--no-ext-diff', '--no-textconv', '--name-only', '-z', base, '--'])
    .split('\0')
    .filter((path) => path && isArtifact(path));
  const artifactCount = trackedArtifacts.length + allUntracked.filter(isArtifact).length;
  const artifactLine = `Loop artifacts left out: ${artifactCount} path(s) under .vibeflow/ (${ARTIFACT_FOLDERS.map((folder) => `${folder}/`).join(', ')}); they never count as a change.`;
  // The top of the package: the artifact line and, when the untracked knowledge base was left
  // out, its count right below it.
  const topLines = knowledge.size ? `${artifactLine}\n\n${knowledgeLeftOut(knowledge)}` : artifactLine;
  const vibeflowCount = git(dir, ['diff', '--no-ext-diff', '--no-textconv', '--name-only', '-z', base, '--'])
    .split('\0')
    .filter((path) => path && isVibeflow(path)).length + allUntracked.filter((path) => isVibeflow(path) && !knowledge.has(path)).length;
  // A commit that touches only loop artifacts is not part of the round either. Each line is the
  // short hash and the title, as --oneline prints them.
  const commits = git(dir, ['log', '--no-ext-diff', '--no-textconv', '--format=%h %s', `${base}..HEAD`, ...ARTIFACT_PATHSPEC]);
  // Explicit prefixes: splitDiff reads `a/<path>`, and diff.noprefix or diff.mnemonicPrefix in
  // the user's config would otherwise change them and leave the cap naming files as "?".
  // --submodule=short: under diff.submodule=diff git runs a submodule's own diff without
  // --no-textconv, so its driver would decrypt; the short form is the commit line numstat counts.
  const diff = git(dir, ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--submodule=short', '--src-prefix=a/', '--dst-prefix=b/', '-U10', base, ...ARTIFACT_PATHSPEC]);

  // Empty means nothing changed outside .vibeflow/: a new spec alone is not work to audit.
  // The rule book is the exception, once it is on.
  const changedIn = (pathspec) => git(dir, ['log', '--no-ext-diff', '--no-textconv', '--oneline', `${base}..HEAD`, ...pathspec]).trim()
    || git(dir, ['diff', '--no-ext-diff', '--no-textconv', '--name-only', base, ...pathspec]).trim();
  const changedOutside = changedIn(OUTSIDE_VIBEFLOW)
    || untracked.some((path) => !isVibeflow(path))
    || (ruleBookIsOn(dir, base) && (untracked.includes(RULE_BOOK) || changedIn(['--', RULE_BOOK])));
  if (!changedOutside) {
    const vibeflowNote = `${vibeflowCount} path(s) under .vibeflow/ changed, and .vibeflow/ alone never counts as a change`;
    // With nothing changed at all the base may be the wrong one; with .vibeflow/ changed it is right.
    const advice = vibeflowCount
      ? 'An audit over this file has nothing to read: the work since the base is only under .vibeflow/.'
      : 'An audit over this file has nothing to read; check the base.';
    const baseName = named(base, `${baseHash} (its name left out: it looks like a secret or credential)`);
    return {
      empty: true,
      vibeflowNote,
      text: `${title}\n\n${topLines}\n\n${headerNotice(leftOutOfHeader, baseHash)}EMPTY PACKAGE: nothing changed outside .vibeflow/ between base ${baseName} and the worktree (no commit, no diff, no new file); ${vibeflowNote}. ${advice}\n`,
    };
  }

  // Every path changed since the base or in the status, read whole and unquoted: each one that
  // looks like a secret on its own stays out of every line, in either form git prints it.
  const changedPaths = [
    ...git(dir, ['diff', '--no-ext-diff', '--no-textconv', '--name-only', '-z', '--no-renames', base, ...ARTIFACT_PATHSPEC]).split('\0'),
    ...git(dir, ['status', '--porcelain', '-z', '--no-renames', ...ARTIFACT_PATHSPEC]).split('\0').map((entry) => entry.slice(3)),
    ...untracked,
  ];
  const hiddenForms = [...new Set(changedPaths.filter((path) => path && looksSecret(path)))].flatMap(printedForms);
  const namesHiddenPath = (text) => hiddenForms.some((form) => text.includes(form));

  const inClear = keptInClear(dir, untracked);
  const chunks = [
    ...splitDiff(diff).map((chunk) => ({ ...chunk, heading: null })),
    ...untracked.map((path) => {
      // Never read: its diff would be the clear text on disk.
      if (inClear.has(path)) return { path, text: '', heading: `## New file: ${path}`, inClear: inClear.get(path), bytes: diskBytes(resolve(dir, path)) };
      const text = git(dir, ['diff', '--no-color', '--no-ext-diff', '--no-textconv', '--submodule=short', '--src-prefix=a/', '--dst-prefix=b/', '--no-index', '--', '/dev/null', path], { okStatuses: [0, 1] });
      return { path, text: text || '(empty file)\n', heading: `## New file: ${path}` };
    }),
  ];

  // What looks like a secret leaves first and whole, so the cap never weighs it.
  const withheld = [];
  const candidates = [];
  for (const chunk of chunks) {
    const bytes = chunk.inClear ? chunk.bytes : Buffer.byteLength(chunk.text);
    if (secretInPath(chunk, namesHiddenPath)) {
      withheld.push({ path: chunk.path, bytes, line: 0, untracked: Boolean(chunk.heading) });
      continue;
    }
    if (chunk.inClear) {
      withheld.push({ path: chunk.path, bytes, line: 0, inClear: chunk.inClear });
      continue;
    }
    const line = secretLine(chunk.text);
    if (line) withheld.push({ path: chunk.path, bytes, line });
    else candidates.push({ ...chunk, text: withoutFunctionContext(chunk.text) });
  }

  // A header line goes out when it looks like a secret, or when it names a path that does, where
  // the detector alone may not match the line (the path is followed by more text, or git writes
  // it between quotes). A diff whose path git quotes has no path to name here ("?").
  const secretPaths = withheld.filter((item) => !item.line && !item.inClear && item.path !== '?').map((item) => item.path);
  const namesWithheld = (line) => namesHiddenPath(line) || secretPaths.some((path) => line.includes(path));
  const clean = (text) => text.split('\n').map((line) => {
    if (!looksSecret(line) && !namesWithheld(line)) return line;
    leftOutOfHeader += 1;
    return LINE_NOTE;
  }).join('\n');
  // A commit whose title goes out keeps its short hash, enough to read it with git.
  const commitLines = commits.split('\n').filter(Boolean).map((line) => {
    const hash = line.slice(0, line.indexOf(' '));
    if (!looksSecret(line) && !namesWithheld(line)) return line;
    leftOutOfHeader += 1;
    return `${hash} (title left out: it looks like a secret or credential; read it with git log -1 ${hash})`;
  });
  // One line per changed file, with every path whole: a line goes out when one of its paths
  // looks like a secret on its own, when the line does, or when it names a withheld path. A file
  // git gives as added since the base ends in ` | new`: the New files list names untracked files
  // only, so a new file already in git is marked here.
  const files = changedFiles(dir, base);
  const addedSinceBase = addedPaths(dir, base);
  const fileLines = files.map(({ added, removed, paths }) => {
    const mark = paths.length === 1 && addedSinceBase.has(paths[0]) ? ' | new' : '';
    const line = `${paths.join(' => ')} | ${added === '-' ? 'binary' : `+${added} -${removed}`}${mark}`;
    if (!paths.some(looksSecret) && !looksSecret(line) && !namesWithheld(line)) return line;
    leftOutOfHeader += 1;
    return LINE_NOTE;
  });
  // A new file whose path looks like a secret is one note, even when its path holds a line break.
  const newFileLines = untracked.map((path) => {
    if (!namesHiddenPath(path)) return clean(`- ${path}`);
    leftOutOfHeader += 1;
    return LINE_NOTE;
  });
  const sum = (key) => files.reduce((total, file) => total + (Number(file[key]) || 0), 0);
  if (files.length) fileLines.push(`${files.length} file(s) changed, ${sum('added')} line(s) added, ${sum('removed')} line(s) removed`);
  const headSections = [
    '## Commits since the base', commitLines.join('\n') || '(none: the round is not committed)',
    '## git status --short', clean(statusLines(git(dir, ['status', '--short', ...ARTIFACT_PATHSPEC]), knowledge)) || '(clean)',
    '## Files and lines', fileLines.join('\n') || '(no tracked change)',
    '## New files', newFileLines.join('\n') || NO_UNTRACKED,
  ].join('\n\n');

  let size = Buffer.byteLength(`${title}\n\n${topLines}\n\n${headSections}\n\n## Diff (base to worktree, 10 lines of context)\n\n`);
  const kept = [];
  const leftOut = [];
  for (const chunk of candidates) {
    const piece = chunk.heading ? `\n${chunk.heading}\n\n${chunk.text}` : chunk.text;
    const bytes = Buffer.byteLength(piece);
    if (size + bytes <= maxBytes) {
      kept.push({ ...chunk, piece });
      size += bytes;
    } else {
      leftOut.push({ path: chunk.path, bytes });
    }
  }

  // A project with no new file under a filter or a textconv gets the list as it always was.
  const withheldWhy = withheld.some((item) => item.inClear)
    ? 'because a line looks like a secret or credential, or because a new file outside git is kept through a filter or a textconv driver'
    : 'because a line looks like a secret or credential';
  const withheldNotice = withheld.length
    ? `WITHHELD: ${withheld.length} file diff(s) left out ${withheldWhy}. Read them with git before judging:\n${clean(withheld.map((item) => (item.inClear
      ? `- ${item.path} (${item.bytes} bytes on disk, not read: ${item.inClear})`
      : item.line
      ? `- ${item.path} (${item.bytes} bytes, line ${item.line})`
      : `- a file whose path looks like a secret or credential (${item.bytes} bytes): find it with ${item.untracked ? 'git ls-files --others --exclude-standard' : `git diff --name-only ${baseHash}`}`)).join('\n'))}\n\n`
    : '';
  const truncatedNotice = leftOut.length
    ? `TRUNCATED: ${leftOut.length} of ${candidates.length} file diff(s) left out to stay under ${maxBytes} bytes. Read them with git before judging:\n${clean(leftOut.map((item) => `- ${item.path} (${item.bytes} bytes)`).join('\n'))}\n\n`
    : '';
  const notice = `${headerNotice(leftOutOfHeader, baseHash)}${withheldNotice}${truncatedNotice}`;
  const tracked = kept.filter((chunk) => !chunk.heading).map((chunk) => chunk.piece).join('');
  const added = kept.filter((chunk) => chunk.heading).map((chunk) => chunk.piece).join('');
  const text = `${title}\n\n${topLines}\n\n${notice}${headSections}\n\n## Diff (base to worktree, 10 lines of context)\n\n${tracked || '(no tracked change)\n'}${added}`;
  return { empty: false, text, leftOut, withheld, newFiles: untracked.length, hiddenForms };
}

// Whether the rule book is on in the worktree or was on at the base, so a change that turns it off
// or takes it away counts too.
function ruleBookIsOn(dir, base) {
  let now = '';
  try {
    now = readFileSync(resolve(dir, RULE_BOOK), 'utf8');
  } catch {
    // No rule book in the worktree.
  }
  return ruleBookOn(now) || ruleBookOn(git(dir, ['cat-file', 'blob', `${base}:${RULE_BOOK}`], { okStatuses: [0, 128] }));
}

// git status --short without the untracked knowledge base, which the package leaves out, and
// without the line breaks at the end. Nothing else is cut: a leading space is the X column
// (" M" is changed and not staged, "M " is staged).
function statusLines(status, knowledge) {
  return status
    .split('\n')
    .filter((line) => !(line.startsWith('?? ') && knowledge.has(line.slice(3))))
    .join('\n')
    .replace(/\n+$/, '');
}

// The count at the top of the package of the header lines it left out, with the git commands
// that print them.
function headerNotice(count, baseHash) {
  if (!count) return '';
  return `HEADER LINES LEFT OUT: ${count} line(s) of the header look like a secret or credential, each replaced by a note in its place (a commit keeps its short hash). Read them with git: git log --oneline ${baseHash}..HEAD, git status --short, git diff --numstat ${baseHash}, git ls-files --others --exclude-standard.\n\n`;
}

// The last check before writing: the line number of the first line of the finished package that
// looks like a secret, or 0 when none does.
function leakedLine(text) {
  const index = text.split('\n').findIndex(looksSecret);
  return index + 1;
}

// The same last check for the paths that look like a secret: whether the finished package still
// holds one, as it is or as git writes it between quotes.
function leaksPath(text, forms = []) {
  for (const form of forms) {
    if (text.includes(form)) return true;
  }
  return false;
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  try {
    const args = parseArgs(argv);
    const result = build(args);
    const leaked = leakedLine(result.text);
    if (leaked) {
      throw new PackageError(`line ${leaked} of the package still looks like a secret or credential; nothing was written`);
    }
    if (leaksPath(result.text, result.hiddenForms)) {
      throw new PackageError('the package still holds a path that looks like a secret or credential; nothing was written');
    }
    mkdirSync(dirname(args.out), { recursive: true });
    writeFileSync(args.out, result.text);
    if (result.empty) {
      console.log(`${args.out}: empty package, nothing changed outside .vibeflow/ since ${args.base}; ${result.vibeflowNote}`);
      return 1;
    }
    const lines = result.text.split('\n').length;
    console.log(`${args.out}: ${Buffer.byteLength(result.text)} bytes, ${lines} lines, ${result.newFiles} new file(s)`);
    if (result.withheld.length) {
      console.log(`withheld: ${result.withheld.length} file diff(s) left out because a line looks like a secret, listed at the top of the package`);
    }
    if (result.leftOut.length) {
      console.log(`truncated: ${result.leftOut.length} file diff(s) left out, listed at the top of the package`);
    }
    return 0;
  } catch (error) {
    // Any failure exits 2, never 1: a crash must not read as an empty package.
    console.error(`review-package: ${error instanceof PackageError ? error.message : error.stack}`);
    return 2;
  }
}

const code = await main(process.argv.slice(2));
// Exit once stdout and stderr have handed over what is queued, without waiting for an open handle.
process.stdout.write('', () => process.stderr.write('', () => process.exit(code)));
