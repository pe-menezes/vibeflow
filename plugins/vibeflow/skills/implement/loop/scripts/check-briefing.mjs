#!/usr/bin/env node
// Checks a briefing before dispatch: the sections of its template (read from briefings.md, the
// one source), facts without a time and a source, sentences copied from principles.md instead of
// pointed at, secrets in the text, and length. With --pair, every criterion the auditor will check
// must also be in the executor's "Done when": the criterion only the auditor knows is the one
// the executor misses.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// The kit needs Node 18 or later (Node 16 has no global fetch): below it, say so and exit 64 first.
if (Number(process.versions.node.split('.')[0]) < 18) {
  process.stderr.write(`check-briefing.mjs: needs Node.js 18 or later; found ${process.versions.node}\n`);
  process.exit(64);
}

const OK = 0;
const ATTENTION = 1;
const STOP = 2;
const LABEL = { [OK]: '[ok]', [ATTENTION]: '[attention]', [STOP]: '[stop]' };
const KIT = dirname(dirname(fileURLToPath(import.meta.url)));
const ROLE_HEADINGS = { executor: 'Executor', fix: 'Fix', auditor: 'Auditor', reauditor: 'Re-auditor' };
const NEEDS_KNOWLEDGE = new Set(['executor', 'fix', 'auditor']);
const MAX_LINES = 200;
const MIN_COPIED_WORDS = 14;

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
const TIME = /\b([01]\d|2[0-3])[:h][0-5]\d\b/;
const SOURCE = /\b(measured|read|run|ran|checked|counted|source)\b/i;
const TO_CHECK = /\bto check\b/i;

const USAGE = `usage: check-briefing.mjs <briefing> [--role executor|fix|auditor|reauditor]
                         [--pair <executor-briefing>] [--root <dir>]

Without --role, the role comes from the file name (<feature>-<part>-<role>[-<n>].md).
--pair, on an auditor briefing, checks that every bullet of its "Criteria" section is also in
the "Done when" section of <executor-briefing>, matching whole words.
With a secret in the briefing, no line quotes its text: the facts without time and source are
counted, and a missing criterion is named by its position in "Criteria".

Knowledge files, for the executor, fix and auditor roles: every .vibeflow/index.md,
.vibeflow/conventions.md, .vibeflow/decisions.md or .vibeflow/patterns/<...>.md the briefing
names must exist under the project root; each one missing is a stop. The root is --root, or the
git top of the briefing's folder, or outside git the folder holding the .vibeflow/ the briefing
is in, or the current folder. In a linked worktree without the knowledge base that the main
checkout has, a stop line also gives the command that copies it. With no knowledge base
anywhere, a briefing that names no knowledge file gets an attention line instead.

exit 0 ok · 1 attention · 2 stop (a secret in the text, or a knowledge file or knowledge base
missing) · 64 bad arguments or unreadable file`;

function fail(message) {
  console.error(`check-briefing: ${message}`);
  process.exit(64);
}

function readText(path, what) {
  try {
    return readFileSync(path, 'utf8');
  } catch (error) {
    return fail(`cannot read ${what} ${path}: ${error.code ?? error.message}`);
  }
}

function parseArgs(argv) {
  const options = { file: null, role: null, pair: null, root: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--role' || arg === '--pair' || arg === '--root') {
      if (!argv[i + 1]) fail(`${arg} takes a value`);
      options[arg.slice(2)] = argv[i + 1];
      i += 1;
    } else if (!options.file && !arg.startsWith('--')) {
      options.file = arg;
    } else {
      fail(`unexpected argument ${arg}\n\n${USAGE}`);
    }
  }
  if (!options.file) fail(`expected <briefing>\n\n${USAGE}`);
  if (options.role && !ROLE_HEADINGS[options.role]) fail(`unknown role ${options.role}`);
  return options;
}

const normal = (text) => text
  .normalize('NFKD')
  .replace(/[̀-ͯ]/g, '')
  .toLowerCase()
  .replace(/[*`_>#|]/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

const words = (text) => normal(text).split(/[^a-z0-9]+/).filter(Boolean);

// Required sections per role: the "## " headings inside each template's fence in briefings.md.
function templateSections() {
  const byHeading = Object.fromEntries(Object.entries(ROLE_HEADINGS).map(([role, heading]) => [heading, role]));
  const sections = {};
  let role = null;
  let inFence = false;
  for (const line of readText(join(KIT, 'briefings.md'), 'templates').split('\n')) {
    if (line.startsWith('```')) {
      if (inFence) role = null;
      inFence = !inFence;
    } else if (inFence) {
      if (role && line.startsWith('## ')) sections[role].push(normal(line.slice(3)));
    } else if (line.startsWith('## ')) {
      role = byHeading[line.slice(3).trim()] ?? null;
      if (role) sections[role] = [];
    }
  }
  for (const role of Object.keys(ROLE_HEADINGS)) {
    if (!sections[role]?.length) fail(`briefings.md has no template sections for ${role}`);
  }
  return sections;
}

function roleFromName(path) {
  return basename(path).toLowerCase().match(/-(executor|fix|auditor|reauditor)(-\d+)?\.md$/)?.[1] ?? null;
}

// Items of the section whose heading starts with `name`: bullets or numbered lines, with
// their continuation lines joined. The section runs to the next heading of its own level or
// above; a deeper heading inside it (### under ##) belongs to it.
function sectionItems(text, name) {
  const items = [];
  let level = 0; // level of the open section's heading; 0 when outside
  for (const line of text.split('\n')) {
    const heading = line.match(/^(#{1,6})\s/);
    const inside = level > 0;
    if (heading) {
      const depth = heading[1].length;
      if (inside && depth > level) continue;
      level = normal(line.replace(/^#+/, '')).startsWith(name) ? depth : 0;
    } else if (inside && /^\s*([*-]|\d+[.)])\s+\S/.test(line)) {
      items.push(line.trim().replace(/^([*-]|\d+[.)])\s+/, ''));
    } else if (inside && line.trim() && items.length) {
      items[items.length - 1] += ` ${line.trim()}`;
    }
  }
  return items;
}

function principleSentences() {
  const sentences = new Set();
  for (const piece of readText(join(KIT, 'principles.md'), 'principles').split(/(?<=[.;:])\s+|\n/)) {
    const sentence = normal(piece.replace(/^\s*(\d+\.|[*-])\s+/, ''));
    if (sentence.split(' ').length >= MIN_COPIED_WORDS) sentences.add(sentence);
  }
  return sentences;
}

function containsWords(haystack, needle) {
  if (needle.length === 0) return false;
  for (let i = 0; i + needle.length <= haystack.length; i += 1) {
    if (needle.every((word, j) => haystack[i + j] === word)) return true;
  }
  return false;
}

// With a secret in the auditor briefing, a missing criterion is named by its position in
// "Criteria", never by its text.
function pairFindings(auditorText, executorPath, quote) {
  const criteria = sectionItems(auditorText, 'criteria');
  if (criteria.length === 0) return [[ATTENTION, 'no criteria in the auditor briefing\'s "Criteria" section: --pair has nothing to compare']];
  const done = sectionItems(readText(executorPath, 'executor briefing'), 'done when').map(words);
  if (done.length === 0) return [[ATTENTION, `${executorPath} has no "Done when" items`]];
  const missing = criteria
    .map((criterion, index) => ({ criterion, index }))
    .filter(({ criterion }) => !done.some((item) => containsWords(item, words(criterion))));
  if (missing.length === 0) return [[OK, `all ${criteria.length} auditor criteria are in the executor's "Done when"`]];
  return missing.map(({ criterion, index }) => [ATTENTION, quote
    ? `criterion not in the executor's "Done when": ${criterion}`
    : `criterion ${index + 1} of ${criteria.length} not in the executor's "Done when" (not quoted: the briefing holds a secret)`]);
}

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

// knowledge base state: start
// The same block in preflight.mjs and check-briefing.mjs: a test keeps the two identical.
// The knowledge base is what the analyze workflow writes, and .vibeflow/index.md, which only
// analyze writes, is its sign. present: index.md is in <dir>. missing: it is not, <dir> is in a
// linked worktree, and the main checkout has it. none: neither, or outside git.
// The command that copies the base brings the rule book too, when it is on in the main checkout,
// git does not track it there and <dir> has none. A tracked one is in the branches that have it.
const KNOWLEDGE_ITEMS = ['index.md', 'conventions.md', 'decisions.md', 'patterns'];

// A path for sh between single quotes; a single quote inside it becomes '\''.
const shellQuoted = (path) => `'${path.replaceAll("'", "'\\''")}'`;

function hasRuleBookToBring(checkout) {
  try {
    return ruleBookOn(readFileSync(join(checkout, RULE_BOOK), 'utf8')) && !checkoutGit(checkout, ['ls-files', '--', RULE_BOOK]);
  } catch {
    return false;
  }
}

function knowledgeBase(dir) {
  if (existsSync(join(dir, '.vibeflow', 'index.md'))) return { state: 'present' };
  const main = mainCheckout(dir);
  if (!main || !existsSync(join(main, '.vibeflow', 'index.md'))) return { state: 'none' };
  const items = KNOWLEDGE_ITEMS.filter((item) => existsSync(join(main, '.vibeflow', item)));
  if (hasRuleBookToBring(main) && !existsSync(join(dir, RULE_BOOK))) items.push(basename(RULE_BOOK));
  const sources = items.map((item) => shellQuoted(`${main}/.vibeflow/${item}`)).join(' ');
  const command = `mkdir -p .vibeflow && cp -RL ${sources} .vibeflow/`;
  const line = `knowledge base: missing in this worktree; the main checkout has it in ${main}/.vibeflow/. Copy it before any round: ${command}`;
  return { state: 'missing', main, command, line };
}
// knowledge base state: end

// A knowledge file as a briefing names it: index.md, conventions.md, decisions.md, or a pattern
// doc at any depth under patterns/, with .md ending the path. A placeholder or a glob (a <, > or
// * in it, such as patterns/<name>.md) is not a path.
const KNOWLEDGE_FILE = /^\.vibeflow\/(?:index\.md|conventions\.md|decisions\.md|patterns\/[^<>*\n]+\.md)$/;
// In prose a path runs from .vibeflow/ to the next space, backtick, | (a table cell's edge), dash
// (—), ellipsis (…), * < or > (never in a knowledge file), or ]( (a link's text ending), so a
// closing character glued to the next word still ends it.
const KNOWLEDGE_RUN = /\.vibeflow\/(?:(?!\]\()[^\s`|—…*<>])*/g;
const CLOSERS = { ')': '(', ']': '[', '}': '{' };
// After the .md, a line (:12, :12-30, :12:4) or an anchor (#section), as evidence cites a file.
const KNOWLEDGE_SUFFIX = /(\.md)(?::\d+(?:[-:]\d+)?|#[^#]*)$/;

// The path without what closes it: a trailing . , ; : ! ? ' " or >, a ) ] or } with no opener
// of its own inside the path, and the emphasis and dashes around it (* _ … —). With
// `emphasis` false, only the closing punctuation goes.
function trimRun(run, emphasis = true) {
  let path = run;
  for (;;) {
    const last = path.at(-1);
    const opener = CLOSERS[last];
    const unmatched = opener && path.split(last).length > path.split(opener).length;
    if (!('.,;:!?\'">'.includes(last) || (emphasis && '*_…—'.includes(last)) || unmatched) || !path) return path;
    path = path.slice(0, -1);
  }
}

// One cited path as a knowledge file, or null: in this order, the closing punctuation with the
// emphasis and dashes, a line or anchor suffix, the closing punctuation again; what is left is a
// knowledge file only if it matches KNOWLEDGE_FILE.
function knowledgeFile(cited) {
  const path = trimRun(trimRun(cited).replace(KNOWLEDGE_SUFFIX, '$1'), false);
  return KNOWLEDGE_FILE.test(path) ? path : null;
}

function runsIn(text) {
  return (text.match(KNOWLEDGE_RUN) ?? []).map(knowledgeFile).filter(Boolean);
}

// Every knowledge path the briefing names. A code span with exactly one .vibeflow/ in it is one
// path, the whole span (a ./ in front is dropped), so a name with a space, a parenthesis, a quote
// or a bracket stays whole; a span with more than one, or one that is not a path once read whole
// (a command), is read like the prose around it.
function knowledgePaths(text) {
  const paths = [];
  const prose = text.replace(/`([^`\n]+)`/g, (span, inside) => {
    const whole = inside.split('.vibeflow/').length === 2 ? knowledgeFile(inside.trim().replace(/^\.\//, '')) : null;
    paths.push(...(whole ? [whole] : runsIn(inside)));
    return ' ';
  });
  return [...new Set([...paths, ...runsIn(prose)])];
}

// The project root the knowledge files are checked under: --root; the git top of the briefing's
// folder; outside git, the folder holding the .vibeflow/ the briefing is in; the current folder.
function projectRoot(options) {
  if (options.root) return resolve(options.root);
  const folder = dirname(resolve(options.file));
  const top = checkoutGit(folder, ['rev-parse', '--show-toplevel'])?.trim();
  if (top) return top;
  const parts = folder.split(sep);
  const at = parts.lastIndexOf('.vibeflow');
  if (at > 0) return parts.slice(0, at).join(sep) || sep;
  return process.cwd();
}

function knowledgeFindings(text, root, secret) {
  const findings = [];
  const named = knowledgePaths(text);
  for (const path of named) {
    if (existsSync(join(root, path))) continue;
    const shown = secret && holdsSecret(path) ? '(not quoted: the path looks like a secret)' : path;
    findings.push([STOP, `knowledge file the briefing points at does not exist: ${shown}`]);
  }
  const base = knowledgeBase(root);
  if (base.state === 'missing') findings.push([STOP, base.line]);
  if (base.state === 'none') {
    if (named.length === 0) findings.push([ATTENTION, 'knowledge base: none in this project; the briefing runs the round without it']);
  } else if (!text.includes('.vibeflow/index.md')) {
    findings.push([ATTENTION, 'the briefing does not point at the project knowledge (.vibeflow/index.md)']);
  }
  return findings;
}

function check(options) {
  const text = readText(options.file, 'briefing');
  const lines = text.split('\n');
  const role = options.role ?? roleFromName(options.file);
  const findings = [];
  // With a secret in the briefing, no line quotes the briefing's text. An item can go on in the next
  // line, and its value with it.
  const secret = holdsSecret(text) || holdsSecret(text.replace(/\n[ \t]+/g, ' '));

  if (role) {
    const headings = lines.filter((line) => /^#{1,6}\s/.test(line)).map((line) => normal(line.replace(/^#+/, '')));
    const missing = templateSections()[role].filter((section) => !headings.some((heading) => heading.startsWith(section)));
    if (missing.length) findings.push([ATTENTION, `${role} template: missing sections: ${missing.join(', ')}`]);
  } else {
    findings.push([ATTENTION, 'role not found in the file name (<feature>-<part>-<role>.md): pass --role']);
  }

  const unsourced = sectionItems(text, 'facts').filter((fact) => !(TIME.test(fact) && SOURCE.test(fact)) && !TO_CHECK.test(fact));
  if (unsourced.length) {
    const quoted = secret
      ? 'not quoted: the briefing holds a secret'
      : unsourced.slice(0, 3).map((fact) => fact.slice(0, 90)).join(' | ');
    findings.push([ATTENTION, `${unsourced.length} fact(s) without time and source ("measured HH:MM by <command>" or "to check: <source>"): ${quoted}`]);
  }

  if (NEEDS_KNOWLEDGE.has(role)) findings.push(...knowledgeFindings(text, projectRoot(options), secret));

  const flat = normal(text);
  const copied = [...principleSentences()].filter((sentence) => flat.includes(sentence));
  if (copied.length) {
    findings.push([ATTENTION, `${copied.length} sentence(s) copied from principles.md: point at the principle by number instead ("${copied[0].slice(0, 70)}...")`]);
  }

  if (secret) findings.push([STOP, 'a secret or credential in the text: name the variable instead']);
  if (lines.length > MAX_LINES) findings.push([ATTENTION, `${lines.length} lines: point at rules and at the project knowledge instead of restating them`]);

  if (options.pair) {
    if (role !== 'auditor') findings.push([ATTENTION, `--pair checks an auditor briefing; this one is ${role ?? 'of unknown role'}`]);
    else findings.push(...pairFindings(text, options.pair, !secret));
  }

  if (!findings.some(([level]) => level > OK)) findings.unshift([OK, `${role} briefing matches its template`]);
  return findings;
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  const findings = check(parseArgs(argv));
  for (const [level, message] of findings) console.log(`${LABEL[level]} ${message}`);
  return Math.max(...findings.map(([level]) => level));
}

const code = await main(process.argv.slice(2));
// Exit once stdout and stderr have handed over what is queued, without waiting for an open handle.
process.stdout.write('', () => process.stderr.write('', () => process.exit(code)));
