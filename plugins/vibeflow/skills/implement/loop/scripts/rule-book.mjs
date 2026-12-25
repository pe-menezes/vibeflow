#!/usr/bin/env node
// The rule book, .vibeflow/rules.md: what the product promises, one rule per block. A large one
// does not fit in a session's reading, so nobody opens it whole: `find` gives the rules that the
// files or the change in hand touch, `show` prints a rule by its id, and `check` says where the
// book no longer matches the code or, with --base, what was approved. ../rule-book.md has the format.

import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, posix, relative, resolve } from 'node:path';

// The kit needs Node 18 or later (Node 16 has no global fetch): below it, say so and exit 64 first.
if (Number(process.versions.node.split('.')[0]) < 18) {
  process.stderr.write(`rule-book.mjs: needs Node.js 18 or later; found ${process.versions.node}\n`);
  process.exit(64);
}

// What one run of the analyze workflow maps, and how long a line is before it counts as more than
// one: a paragraph on a single line takes as long to read as the same words on ten.
const AREA_LINES = 2000;
const LINE_CHARS = 100;

const USAGE = `usage: rule-book.mjs find <repo> <path>...
       rule-book.mjs find <repo> --base <commit>
       rule-book.mjs show <repo> <id>...
       rule-book.mjs check <repo> [--base <commit>]
       rule-book.mjs size <repo> <place>...

Reads .vibeflow/rules.md, on only with the line <!-- vibeflow:rules --> in it. Revoked rules are
never listed.

find    with paths: id, title and sentence of each rule whose Covers: or Proof: names one of
        them. With --base, from <commit> to the worktree, new files included:
        REACHED        the change is inside a block the rule names (the lines indented under the
                       line quoted and the decorators above it, or the block, section, paragraph
                       or list item that holds it), or the rule names the whole file
        PROOF CHANGED  the change is in the test that proves the rule
        SAME FILE      the change is elsewhere in a file the rule names
        TESTS TO RUN   the test files of all of them
        The places a rule had at <commit>, or when it was approved if that was later, count too.
        One that is no longer in the book comes marked [gone], and one that only the main
        checkout's copy has, [not here]. One that no longer has the words it was approved with,
        and no new Decision:, comes with those words, [as approved], and so does one that the
        main checkout's copy has with others; show gives the words it has here.
show    the block of each id, as it is written.
check   one finding per line: a block that breaks the format, a path that git does not have in
        that letter case, a quoted text that no line of the file holds. With --base, also what
        changed in an approved rule since <commit> with no new Decision: (its sentence, its
        Limits:, a new Broken:, no test any more, a status that is no longer active), a rule
        that is gone, a new active one with no Approved:, and the test of a revoked rule that
        is still there; and, by id, the rules that are new, the ones promised (undecided at
        <commit>, active now), and the ones changed or revoked. When <commit> has no rule book,
        a linked worktree is compared with the main checkout's copy as it is now. A rule younger
        than either is compared with the first commit since that has it approved. When that copy
        was written after this worktree was made, or either is in git, what differs may be of
        either, and is told apart: newer there, the rules that changed in it; not here, the ones
        it has and this one lacks; not the same here, the ones it revoked, or where only it has
        the decision, the approval or the test that explains the difference.
        It does not say whether a sentence is true, nor who approved it.
size    how much there is to read in each place, a path or a path «text of one line»: the lines
        written by hand, a line of more than ${LINE_CHARS} characters counting as the lines it would take,
        and the rules it already has. Tests, generated files, locks, binaries, links and the
        folders of code copied from somebody else stay out; the last line names them, but for the
        tests. One run of the analyze workflow maps up to ${AREA_LINES} lines: for a single path
        over that, the parts it splits into. It needs no rule book.

exit 0 listed, or sound · 1 findings, or an id that is not there · 2 no rule book, or it is off ·
     64 bad arguments`;

// rule book mark: start
// The same block in every script that looks for it: a test keeps the copies identical.
// The rule book is on only with this line in the file: a project that has a .vibeflow/rules.md of
// its own sees no difference.
const RULE_BOOK = '.vibeflow/rules.md';
const ruleBookOn = (text) => /^\s*<!--\s*vibeflow:rules\s*-->\s*$/m.test(text ?? '');
// rule book mark: end

const FIELDS = ['Source', 'Limits', 'Covers', 'Proof', 'Status', 'Approved', 'Checked', 'Broken', 'Question', 'Supersedes', 'Decision'];
const STATUSES = ['active', 'undecided', 'revoked'];
// A word with a letter that ends in a digit: late-first.R1, todos-04, R12.
const ID = /^(?=.*\p{L})[\p{L}\p{N}][\p{L}\p{N}._-]*\d$/u;
const FIELD = /^(?:[-*+]\s+)?(\p{Lu}\p{L}*):(?:\s+(.*))?$/u;
const FENCE = /^(`{3,}|~{3,})/;
const MAX_IDS = 20;

function fail(message) {
  console.error(`rule-book: ${message}`);
  process.exit(64);
}

function git(dir, args) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  const result = spawnSync('git', args, { cwd: dir, env, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  return result.error || result.status !== 0 ? null : result.stdout;
}

function gitOrFail(dir, args) {
  return git(dir, args) ?? fail(`git ${args.find((arg) => !arg.startsWith('-'))} failed in ${dir}`);
}

function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

// macOS and git may write the same accent in two ways.
const nfc = (path) => path.normalize('NFC');
// A path as git prints it: no ./ before it, no / after it. The root itself is ".".
const clean = (path) => nfc(posix.normalize(path).replace(/\/+$/, ''));

// ---------------------------------------------------------------- reading the book

// The lines that start inside a code fence or a text over several lines (""" ''' ` or <<WORD), each
// with the first line of its text: how they are laid out says nothing about the block that holds
// them. When the last one never closes, a mark of its kind is stray somewhere, and none of that kind
// is taken. A document has only the fences.
// Before a mark, what may hold one without opening a text: an escape, a regular expression, a string.
const TEXT_START = /\\.|\/(?<=(?:^|[(,=:[!&|?~>{};+]|\b(?:return|case|typeof|in|of|do|else|void))\s*\/)(?![*/])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\[])+\/|"(?!"")(?:\\.|[^"\\])*"|'(?!'')(?:\\.|[^'\\])*'|<<[-~]?(["'`]?)(?<word>[A-Za-z_]\w*)\1|(?<mark>"""|'''|`)|(?<brace>[{}])/g;
const TEXT_END = { '"""': /\\.|(?<mark>""")/g, "'''": /\\.|(?<mark>''')/g, '`': /\\.|(?<mark>`)|(?<brace>\$\{)/g };
// A backtick with no pair in its line opens a text after a sign or a word that takes a value, or
// right after a name, as a tag; in a sentence it is a code span that goes on in the next line.
const TAKES_VALUE = /(?:[=([{,:?&|!;+>]|\b(?:return|yield|await|default|case|throw|in|of|typeof|else))$/;
function opensText(lines, i, at) {
  if (/[\w$)\]>]$/.test(lines[i].slice(0, at)) && !/^[\s.,;:)!?]/.test(lines[i].slice(at + 1))) return true;
  return TAKES_VALUE.test(lines[i].slice(0, at).replace(/\/\*.*?\*\/\s*$/, '').trim() || (lines[i - 1] ?? '').trim());
}
function textLines(lines, onlyFences = false) {
  const found = new Map();
  const ended = (line) => line.trim().replace(/[;,)]+$/, '');
  const lastAlone = new Map(lines.map((line, i) => [ended(line), i]));
  // What is open, the outermost first: a mark or, for the code of a `${…}` in a text, its braces.
  const open = [];
  let from = 0;
  for (const [i, line] of lines.entries()) {
    if (open.length) found.set(i, { mark: open[0], from });
    const fence = FENCE.exec(line.trim())?.[1];
    if (open.length ? !TEXT_END[open[0]] : fence) {
      if (!open.length) [open[0], from] = [fence, i + 1];
      else if (fence?.startsWith(open[0]) || ended(line) === open[0]) open.pop();
      continue;
    }
    if (onlyFences || (!open.length && /^(?:#|\/\/|\/?\*|--|<!--)/.test(line.trim()))) continue;
    for (let at = 0; ; ) {
      const inText = TEXT_END[open.at(-1)];
      const marks = inText ?? TEXT_START;
      marks.lastIndex = at;
      const next = marks.exec(line);
      if (!next) break;
      at = marks.lastIndex;
      const { mark, word, brace } = next.groups;
      if (inText) {
        if (mark) open.pop();
        else if (brace) open.push(1);
      } else if (brace && open.length) {
        open[open.length - 1] += brace === '{' ? 1 : -1;
        if (!open.at(-1)) open.pop();
      } else if (word && !open.length && lastAlone.get(word) > i) {
        [open[0], from] = [word, i + 1];
        break;
      } else if (mark && (mark !== '`' || opensText(lines, i, next.index))) {
        if (!open.length) from = line.slice(at).trim() ? i : i + 1;
        open.push(mark);
      } else if (mark && line.includes('`', at)) {
        at = line.indexOf('`', at) + 1;
      }
    }
  }
  for (const [i, { mark }] of found) if (mark === open[0]) found.delete(i);
  return found;
}

// The rules of the book. A block goes from a heading of level one or two to the next; one with
// neither an id nor a known field is prose, and so are a comment on one line and what a smaller
// heading opens after the fields. A line with no label goes on with the sentence or the field above
// it, until a blank line; `loose` is the first one that has nothing to go on with, or is in a code
// fence, which the lock would not see change.
function parse(text) {
  const start = (id, title, line, first) => ({ id, title, line, sentence: '', fields: new Map(), twice: [], loose: null, notes: false, text: first });
  let block = start(null, 'the top of the file', 1, []);
  const blocks = [block];
  let field = null;
  const lines = text.split(/\r?\n/);
  const fenced = textLines(lines, true);
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim();
    if (fenced.has(index)) {
      field = null;
      block.text.push(raw);
      if (!block.notes) block.loose ??= index + 1;
      continue;
    }
    const heading = /^(##?)\s+(\S+)\s*(.*)$/.exec(raw);
    if (heading) {
      field = null;
      const id = heading[1] === '##' && ID.test(heading[2]) ? heading[2] : null;
      block = start(id, id ? heading[3].trim() : line.replace(/^#+\s+/, ''), index + 1, [raw]);
      blocks.push(block);
      continue;
    }
    block.text.push(raw);
    if (/^<!--.*-->$/.test(line)) continue;
    const label = FIELD.exec(line);
    if (label && block.fields.has(label[1])) {
      block.twice.push({ label: label[1], line: index + 1 });
      field = null;
    } else if (label) {
      field = { value: label[2] ?? '', line: index + 1 };
      block.fields.set(label[1], field);
    } else if (!line || /^#{3,6}\s/.test(line)) {
      field = null;
      if (line && block.fields.size) block.notes = true;
    } else if (field) {
      field.value = `${field.value} ${line}`.trim();
    } else if (block.fields.size === 0) {
      block.sentence = `${block.sentence} ${line}`.trim();
    } else if (!block.notes && /[\p{L}\p{N}]/u.test(line)) {
      block.loose ??= index + 1;
    }
  }
  return blocks.filter((one) => one.id || FIELDS.some((label) => one.fields.has(label)));
}

const valueOf = (rule, label) => (rule.fields.get(label)?.value ?? '').trim();
const sameText = (a, b) => a.replace(/\s+/g, ' ') === b.replace(/\s+/g, ' ');
const statusOf = (rule) => valueOf(rule, 'Status');
const isLive = (rule) => statusOf(rule) !== 'revoked';
const nameOf = (rule) => rule.id ?? `"${rule.title}"`;

// The places of a Covers: or a Proof:, separated by ";" outside « »: a path, a path and a text
// quoted from one of its lines, or `outside: <where>` for what is not in the repository.
function placesIn(value) {
  const parts = [''];
  let depth = 0;
  for (const char of value) {
    if (char === '«') depth += 1;
    if (char === '»') depth -= 1;
    if (char === ';' && depth <= 0) parts.push('');
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim()).filter(Boolean).map((text) => {
    if (/^outside:\s*\S/.test(text)) return { text, outside: true };
    const [, , written, quoted] = /^(`?)([^`«»]+)\1(?:\s*«(.*)»)?$/.exec(text) ?? [];
    if (!written || quoted?.trim() === '') return { text, bad: 'write a place as `path` or `path «text of one line»`, with ";" between two' };
    const path = clean(written.trim());
    if (/^[/~]|^[A-Za-z]:[\\/]/.test(written.trim()) || path.split('/').includes('..')) return { text, bad: 'the path starts at the root of the repository and stays inside it' };
    return { text, path, quoted };
  });
}

const coversOf = (rule) => placesIn(valueOf(rule, 'Covers'));

// How the rule is proven: by tests, outside the repository, by a reading, or by nothing yet.
function proofOf(rule) {
  const parts = placesIn(valueOf(rule, 'Proof'));
  const places = parts.filter(({ text }) => !/^(?:reading|none)(?![\w./-])/.test(text));
  let kind = parts.some(({ text }) => text.startsWith('reading')) ? 'reading' : 'none';
  if (places.length) kind = places.every((place) => place.outside) ? 'outside' : 'test';
  return { kind, places };
}

const testsOf = (rule) => proofOf(rule).places.filter((place) => !place.outside).length;
const usable = (place) => !place.bad && !place.outside;

// The files git has, tracked or new, and their folders; null outside git.
function namesInGit(top) {
  const listed = git(top, ['ls-files', '-z', '--cached', '--others', '--exclude-standard']);
  if (listed === null) return null;
  const names = new Set(['.']);
  for (let path of listed.split('\0').filter(Boolean)) {
    for (path = clean(path); !names.has(path); path = posix.dirname(path)) names.add(path);
  }
  return names;
}

function walk(top, folder = '') {
  return readdirSync(join(top, folder), { withFileTypes: true }).filter(({ name }) => !name.startsWith('.')).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return walk(top, path);
    return entry.isFile() ? [clean(path)] : [];
  });
}

// The files of the checkout, by their exact name: a path in another letter case is not there, on
// any file system, because git names the file one way and a rule written the other never matches.
function checkout(top) {
  const inGit = namesInGit(top);
  const names = new Map();
  const lines = new Map();
  // What a folder holds: each name as the book writes it, and as the disk does.
  const list = (folder) => {
    if (!names.has(folder)) {
      let found = [];
      try {
        found = readdirSync(join(top, folder));
      } catch {
        // Not a folder: it holds nothing.
      }
      names.set(folder, new Map(found.map((name) => [nfc(name), name])));
    }
    return names.get(folder);
  };
  const onDisk = (path) => path.split('/').reduce((folder, part) => {
    if (folder === null || part === '.') return folder;
    const name = list(folder).get(part);
    return name === undefined ? null : join(folder, name);
  }, '');
  return {
    top,
    has: (path) => onDisk(path) !== null && (!inGit || inGit.has(path)),
    onDiskOnly: (path) => onDisk(path) !== null && Boolean(inGit) && !inGit.has(path),
    isLink: (path) => lstatSync(join(top, onDisk(path))).isSymbolicLink(),
    // The files git has; outside git, every file under the folder but the hidden ones. A link is
    // not one: what it points at has its own name, or is not of this repository.
    list: () => (inGit ? [...inGit].filter((path) => lstatSync(join(top, onDisk(path) ?? path), { throwIfNoEntry: false })?.isFile()) : walk(top)),
    lines(path) {
      if (!lines.has(path)) lines.set(path, readText(join(top, onDisk(path) ?? path))?.split(/\r?\n/) ?? null);
      return lines.get(path);
    },
  };
}

// ------------------------------------------------------------------------- check

function placeFinding(place, files) {
  if (place.outside) return null;
  if (place.bad) return `${place.bad}: ${place.text}`;
  if (files.onDiskOnly(place.path)) return `${place.path} is on disk and not in git by that name (ignored, behind a link, or in another letter case), so no change would reach the rule`;
  if (!files.has(place.path)) return `no ${place.path} in the repository, in this letter case`;
  if (files.isLink(place.path)) return `${place.path} is a link, and a change to what it points at has another name; write that one`;
  if (place.quoted === undefined) return null;
  if (!files.lines(place.path)) return `${place.path} is not a file with text to quote`;
  if (!files.lines(place.path).some((line) => line.includes(place.quoted))) return `no line of ${place.path} holds «${place.quoted}»`;
  return null;
}

// What breaks the format, or names a place that is not there: [{ line, text }].
function findingsOf(book, files) {
  const found = [];
  const seen = new Map();
  for (const rule of book) {
    const say = (text, line = rule.line) => found.push({ line, text: `${nameOf(rule)}: ${text}` });
    const lineOf = (label) => rule.fields.get(label)?.line;
    if (!rule.id) say('the heading has no id; it comes first, as in "## late-first.R1 Title"');
    else if (seen.has(rule.id)) say(`this id is already the one of the rule at line ${seen.get(rule.id)}`);
    else seen.set(rule.id, rule.line);
    if (!rule.sentence) say('no sentence between the heading and the first field');
    if (rule.loose) say('text that is in no field: write it in the sentence, in a field, or under a "### " heading', rule.loose);
    for (const { label, line } of rule.twice) say(`${label}: is there twice`, line);
    for (const [label, { value, line }] of rule.fields) if (!/[^\s;]/.test(value)) say(`${label}: is empty`, line);

    const status = statusOf(rule);
    if (!rule.fields.has('Status')) say('no Status:');
    else if (status && !STATUSES.includes(status)) say(`Status: is "${status}", and not ${STATUSES.join(', ')}`, lineOf('Status'));
    if (status === 'active' && /^the code\W*$/i.test(valueOf(rule, 'Source'))) say('active, and its Source: is only the code: name the document or the decision that promises it', lineOf('Source'));
    if (status === 'active' && valueOf(rule, 'Question')) say('active, and still has Question: (take it out if the user settled it)', lineOf('Question'));
    if (valueOf(rule, 'Decision') && !/\b\d{4}-\d{2}-\d{2}\b/.test(valueOf(rule, 'Decision'))) say('Decision: has no date, as in 2026-12-24', lineOf('Decision'));
    if (status === 'revoked') {
      if (!rule.fields.has('Decision')) say('revoked, and no Decision:');
      for (const label of ['Covers', 'Proof']) if (rule.fields.has(label)) say(`revoked, and still has ${label}: (take it out: nothing holds the promise any more)`, lineOf(label));
    } else {
      for (const label of ['Source', 'Covers']) if (!rule.fields.has(label)) say(`no ${label}:`);
      for (const [label, places] of [['Covers', coversOf(rule)], ['Proof', proofOf(rule).places]]) {
        for (const place of places) {
          const text = placeFinding(place, files);
          if (text) say(`${label}: ${text}`, lineOf(label));
        }
      }
    }
    if (valueOf(rule, 'Supersedes')) {
      const ids = valueOf(rule, 'Supersedes').split(/[\s,;]+/).filter((word) => ID.test(word));
      if (!ids.length) say('Supersedes: has no rule id', lineOf('Supersedes'));
      for (const id of ids) {
        const old = book.find((one) => one.id === id);
        if (!old) say(`Supersedes: no rule ${id} in the book`, lineOf('Supersedes'));
        else if (isLive(old)) say(`Supersedes: ${id} is not revoked`, lineOf('Supersedes'));
      }
    }
  }
  return found;
}

const namesPlace = (rule, place) => [...coversOf(rule), ...proofOf(rule).places].some(({ text }) => text === place.text);
// Whether the main checkout's rule names a place that this checkout never had, nor this rule names.
const bornThere = (old, copy, rule) => [...coversOf(old), ...proofOf(old).places]
  .some((place) => usable(place) && !copy.had(place) && !(rule && namesPlace(rule, place)));

// Whether <younger> has a decision that <older>, the same rule in another book, does not have.
const decidedAnew = (older, younger) => Boolean(valueOf(younger, 'Decision')) && !sameText(valueOf(younger, 'Decision'), valueOf(older, 'Decision'));
const dayOf = (rule) => /\d{4}-\d{2}-\d{2}/.exec(valueOf(rule, 'Decision'))?.[0] ?? '';

// What is not the same in an approved rule and in <old>, the words it was approved with: the changes
// of this work and, in <there>, that the main checkout may have made one. <copy> is its rule book,
// when it was written after this worktree was made. What explains a change by it is what only it has:
// a decision not older than the one here, the approval, or a test that this checkout did not lose, as
// the fix of a Broken: adds. With a place that this checkout never had, the change is of there. With
// none nobody can tell: taking that line out of the rule here leaves the same two files.
function changesOf(old, rule, copy, files) {
  const decidedThere = copy && decidedAnew(rule, old) && dayOf(old) >= dayOf(rule);
  const approvedThere = copy && Boolean(valueOf(old, 'Approved')) && !valueOf(rule, 'Approved') && statusOf(rule) === 'undecided';
  const reworded = decidedThere || approvedThere;
  const lost = proofOf(old).places.filter((place) => usable(place) && !namesPlace(rule, place));
  const given = copy ? lost.filter((place) => !placeFinding(place, files) || !copy.had(place)).length : 0;
  const changes = [
    ['its sentence changed', !sameText(rule.sentence, old.sentence), reworded],
    ['its Limits: changed', !sameText(valueOf(rule, 'Limits'), valueOf(old, 'Limits')), reworded],
    [copy ? 'Broken: appeared here or left there' : 'Broken: appeared', valueOf(rule, 'Broken') && !valueOf(old, 'Broken'), decidedThere || given],
    ['its test left', isLive(rule) && proofOf(old).kind === 'test' && proofOf(rule).kind !== 'test', given && given === lost.length],
    [`it is ${statusOf(rule) || 'without a status'} now`, isLive(old) && statusOf(rule) !== 'active', approvedThere],
  ].filter(([, changed]) => changed);
  const own = changes.filter(([, , explained]) => !explained).map(([text]) => text);
  const there = own.length < changes.length && (bornThere(old, copy, rule) ? 'newer there' : 'not the same here');
  return { own, there, given };
}

// Whether the words of a rule are the ones approved, or others that a new decision gave it.
function holds(old, rule, copy, files) {
  const { own, there } = changesOf(old, rule, copy, files);
  return !there && (!own.length || decidedAnew(old, rule));
}

// What changed in the approved rules since they were approved with no new Decision:, and what the
// change did to the book, by id. <earlier> is the book it is compared with, and <younger> has the
// rules approved after it.
function lockOf(earlier, younger, now, files) {
  const found = [];
  const was = new Map(earlier.book.filter((rule) => rule.id).map((rule) => [rule.id, rule]));
  const is = new Map(now.filter((rule) => rule.id).map((rule) => [rule.id, rule]));
  const done = { new: [], promised: [], 'changed with a decision': [], revoked: [], 'newer there': [], 'not here': [], 'not the same here': [] };
  const kept = [];
  const fewer = [];
  for (const rule of is.values()) {
    const old = was.get(rule.id);
    if (earlier.nothing || (old && statusOf(old) !== 'undecided')) continue;
    const active = statusOf(rule) === 'active';
    if (old && active) done.promised.push(rule.id);
    else if (!old && isLive(rule)) done.new.push(rule.id);
    // One that left after it was approved is among the revoked ones, below.
    else if (!old && !younger.has(rule.id)) done.new.push(`${rule.id} (already revoked)`);
    if (active && !valueOf(rule, 'Approved')) found.push({ line: rule.line, text: `${rule.id}: ${old ? 'active' : 'new'} since ${earlier.from}${old ? '' : ' and active'}, with no Approved:` });
  }
  const olds = [...[...was.values()].filter((old) => !younger.has(old.id)).map((old) => ({ old, from: earlier.from, copy: earlier.copied && earlier })), ...younger.values()];
  for (const { old, from, copy } of olds) {
    const rule = is.get(old.id);
    if (!rule) {
      // Taken out of the copy, or won by the main checkout after it was made: often nobody can tell.
      if (!copy) found.push({ line: 1, text: `${old.id}: gone since ${from}; a rule leaves with Status: revoked and a Decision:, and its block stays` });
      else if (statusOf(old) === 'active') done[bornThere(old, copy) ? 'newer there' : 'not here'].push(old.id);
      continue;
    }
    const say = (text) => found.push({ line: rule.line, text: `${rule.id}: ${text}` });
    if (!isLive(old) && isLive(rule)) {
      // Revoked there since, or brought back here: the same two files.
      if (copy) done['not the same here'].push(rule.id);
      else say('back after it was revoked; an id never returns, so write a new rule');
      continue;
    }
    const left = isLive(old) && !isLive(rule);
    if (left) {
      done.revoked.push(rule.id);
      const taken = new Set(now.filter(isLive).flatMap((one) => proofOf(one).places).map((place) => `${place.path}\n${place.quoted}`));
      for (const place of proofOf(old).places.filter(usable)) {
        if (taken.has(`${place.path}\n${place.quoted}`) || placeFinding(place, files)) continue;
        if (place.quoted === undefined) kept.push(`${rule.id} (${place.path})`);
        else say(`revoked, and its test is still there: ${place.text} (take it out, or name it in the Proof: of the rule that took its place)`);
      }
    }
    if (statusOf(old) === 'undecided') continue;
    const { own, there, given } = changesOf(old, rule, copy, files);
    if (there) done[there].push(rule.id);
    if (testsOf(rule) && testsOf(rule) < testsOf(old) - given) fewer.push(rule.id);
    if (!own.length) continue;
    if (decidedAnew(old, rule)) {
      if (!left) done['changed with a decision'].push(rule.id);
    } else {
      say(`${own.join(', ')} since ${from}, with no new Decision: (undo it, or write in Decision: the date, who decided and why)`);
    }
  }
  const notes = [];
  if (kept.length) notes.push(`revoked, and the test file it named whole is still there, maybe for others: ${listed(kept)}`);
  if (fewer.length) notes.push(`${fewer.length} rule(s) with fewer tests than they had: ${listed(fewer)}`);
  return { found, done, notes };
}

const listed = (ids) => `${ids.slice(0, MAX_IDS).join(', ')}${ids.length > MAX_IDS ? ` and ${ids.length - MAX_IDS} more` : ''}`;

function counts(book) {
  return STATUSES.map((status) => `${book.filter((rule) => statusOf(rule) === status).length} ${status}`).join(', ');
}

// The book this one is compared with, and where it is: the one at the base or, when the base had
// none, the main checkout's, which a linked worktree works on a copy of. With neither, every rule
// is new, unless git could not have an earlier one: <nothing> says why.
function earlierBook(top, base) {
  const at = bookAt(top, base);
  if (at) return { book: at, from: base };
  const none = (nothing) => ({ book: [], from: base, nothing });
  if (git(top, ['cat-file', '-e', `${base}:${RULE_BOOK}`]) !== null) return none('the rule book was not on there');
  const isLink = (path) => lstatSync(join(top, path), { throwIfNoEntry: false })?.isSymbolicLink();
  if (isLink('.vibeflow') || isLink(RULE_BOOK)) return none('the rule book is behind a link, which git does not follow');
  const main = mainCheckout(top);
  const text = main && readText(join(main, RULE_BOOK));
  // Whether this checkout had a place at the base or in its last commit.
  const had = ({ path, quoted }) => path === '.' || [base, 'HEAD'].some((commit) => (quoted === undefined
    ? git(top, ['cat-file', '-e', `${commit}:${path}`]) !== null
    : git(top, ['cat-file', 'blob', `${commit}:${path}`])?.includes(quoted)));
  if (ruleBookOn(text)) return { book: parse(text), from: "the main checkout's copy", copied: writtenSince(top, main), had };
  return none(git(top, ['check-ignore', '-q', '--', RULE_BOOK]) !== null && 'git ignores the rule book');
}

// Whether the main checkout's rule book may have changed after this one was copied from it: it was
// written after this worktree was made. So may one that came with a branch, this one, which may be
// older, or that one, which may be of other work. When it may not, every difference is of this work.
// A copy that keeps the date sets back the time of the text, and not the one of the file.
function writtenSince(top, main) {
  if (bookAt(top, 'HEAD') || bookAt(main, 'HEAD')) return true;
  const made = statSync(join(git(top, ['rev-parse', '--absolute-git-dir'])?.trim() ?? '', 'commondir'), { throwIfNoEntry: false });
  return !made || statSync(join(main, RULE_BOOK)).ctimeMs > made.mtimeMs;
}

// The rules approved after the base, which <book> lacks or has undecided, each as the first commit
// that has it approved wrote it. A promise younger than the base is one too, and without this a
// change to it would pass for one more new rule. The full history has the commit whose rule a merge
// then dropped.
function approvedSince(top, base, { book }) {
  const known = new Set(book.filter((rule) => statusOf(rule) !== 'undecided').map((rule) => rule.id));
  const younger = new Map();
  const commits = git(top, ['rev-list', '--reverse', '--full-history', `${base}..HEAD`, '--', RULE_BOOK]) ?? '';
  for (const commit of commits.split('\n').filter(Boolean)) {
    for (const rule of bookAt(top, commit) ?? []) {
      if (!rule.id || known.has(rule.id) || younger.has(rule.id) || statusOf(rule) !== 'active' || !valueOf(rule, 'Approved')) continue;
      younger.set(rule.id, { old: rule, from: commit.slice(0, 7) });
    }
  }
  return younger;
}

function check(files, book, base) {
  const found = findingsOf(book, files);
  // -q says whether it is ignored; -v, below, also prints the pattern that takes it back, as !/rules.md.
  const ignored = git(files.top, ['check-ignore', '-q', '--', RULE_BOOK]) !== null;
  let since = '';
  let notes = [];
  if (base) {
    const earlier = earlierBook(files.top, base);
    const lock = lockOf(earlier, approvedSince(files.top, base, earlier), book, files);
    found.push(...lock.found);
    notes = lock.notes;
    const parts = Object.entries(lock.done).filter(([, ids]) => ids.length).map(([what, ids]) => `${what}: ${listed(ids)}`);
    since = `since ${earlier.from}: ${parts.join('; ') || (earlier.nothing ? `nothing to compare, ${earlier.nothing}` : 'no rule is new, decided again or revoked')}`;
  }
  for (const { line, text } of found.sort((a, b) => a.line - b.line)) console.log(`${RULE_BOOK}:${line} ${text}`);
  console.log(`Rule book: ${counts(book)}; ${found.length} finding(s).`);
  if (since) console.log(since);

  const live = book.filter((rule) => rule.id && isLive(rule));
  const note = (what, rules) => {
    if (rules.length) console.log(`note: ${rules.length} rule(s) ${what}: ${listed(rules.map((rule) => rule.id))}`);
  };
  note('with no test', live.filter((rule) => proofOf(rule).kind === 'none'));
  note('proven by reading', live.filter((rule) => proofOf(rule).kind === 'reading'));
  note('proven outside the repository', live.filter((rule) => proofOf(rule).kind === 'outside'));
  note('broken on record', live.filter((rule) => valueOf(rule, 'Broken')));
  // One with a Decision: already got a no.
  note('undecided, with something only the user can settle', live.filter((rule) => statusOf(rule) === 'undecided' && !valueOf(rule, 'Decision') && (valueOf(rule, 'Broken') || valueOf(rule, 'Question'))));
  note('active and never approved', live.filter((rule) => statusOf(rule) === 'active' && !valueOf(rule, 'Approved')));
  for (const text of notes) console.log(`note: ${text}`);
  const lines = files.lines(RULE_BOOK) ?? [];
  const fenced = [...textLines(lines, true).keys()].map((i) => /^##\s+(\S+)/.exec(lines[i])?.[1] ?? '').filter((id) => ID.test(id));
  if (fenced.length) console.log(`note: in a code fence, and so not read as a rule: ${listed(fenced)}`);
  const others = [...new Set(book.flatMap((rule) => [...rule.fields.keys()]).filter((label) => !FIELDS.includes(label)))];
  if (others.length) console.log(`note: other fields, kept as they are: ${others.join(', ')}`);
  if (ignored) {
    const pattern = git(files.top, ['check-ignore', '-v', '--', RULE_BOOK])?.split('\t')[0] ?? '';
    const line = pattern.startsWith('.vibeflow/.gitignore:') ? '; the line !/rules.md in that file puts it in git' : '';
    const main = mainCheckout(files.top);
    const linked = main ? `; it goes away with this worktree, so take the rules that changed to ${join(main, RULE_BOOK)} before that, and not the whole file` : '';
    console.log(`note: git ignores the rule book (${pattern}), so it stays on this machine and git has no earlier version of it${line}${linked}`);
  }
  return found.length ? 1 : 0;
}

// -------------------------------------------------------------------------- find

const indent = (line) => line.length - line.trimStart().length;
const ITEM = /^\s*(?:[-*+]|\d+[.)])\s/;
const HEADING = /^(#{1,6})\s/;
const DOCUMENT = /\.(?:md|mdx|mdc|markdown|rst|adoc|txt)$/i;

// The lines that belong to a block at the depth of the one that opens it: a bracket or a word alone
// that opens it one line below, a bracket or a word that closes it, and a word that goes on with it.
const OPENS = /^(?:[{(]\s*(?:\/[/*][^}]*)?|then|do|begin|where)$/i;
const CLOSES = /^(?:[)\]}]|>(?:$|[(;,]| [=&|{]| .*\{$))/;
const OPENS_AGAIN = /(?:[([{:]|=>)$/;
const COMMENT = /^(?:#|\/\/|\/\*|--)/;
const DECORATOR = /^(?:@\w|#?\[)/;
const ALONE = /^(?:@[\w.]+(?:\(.*\))?|#?\[(?![^\]]*\]\s*=).*\])(?:\s*(?:\/\/|#).*)?$/;
const OVER_LINES = /^(?:@[\w.]+|#?\[[\w.:]+)\(/;
const NOT_DECORATED = /^(?:if|unless|case|while|until|for|begin|do|switch|try|with|loop|return)\b|\bdo(?:\s*\|[^|]*\|)?$/;
const CLOSING_WORD = /^(?:end(?![\w(:=-]|\s+[=:])|(?:fi|done|esac)(?=$|\s*[;|&<>)]))/i;
const GOES_ON = /^(?:(?:else|elif|elsif|elseif|except|rescue)(?=$|[\s:{])|ensure$|finally(?=$|\s*[:{])|catch(?=$|\s*[({])|(?:public|private|protected)\s*:)/i;

// A line without the comment at its end, which holds no closing brace, and the braces it leaves open
// when it ends in one.
const bare = (line) => line.replace(/\s+(?:\/\/|#|\/\*|--)[^}]*$/, '').trimEnd();
const braces = (line) => line.split('{').length - line.split('}').length;
const opened = (line) => (bare(line).endsWith('{') ? Math.max(braces(line), 1) : -Infinity);

// Whether the line `at` is sure to open what comes under it: the next line is deeper, or inside a
// text that starts here; the line ends as one that opens; or a bracket or a word alone opens it below.
function isOpener(lines, at, texts) {
  let next = at + 1;
  while (next < lines.length && !lines[next].trim()) next += 1;
  if (next >= lines.length) return false;
  if (texts.has(at + 1) || indent(lines[next]) > indent(lines[at]) || OPENS_AGAIN.test(bare(lines[at]))) return true;
  return OPENS.test(lines[next].trim()) && !/^begin$/i.test(lines[next].trim()) && !/[;},]$/.test(bare(lines[at]));
}

// The last line of the block the line `at` opens: what is indented under it, those lines, the texts
// it holds and, when a brace opens it, all until that brace closes. A word counts only after
// something indented, since a line of prose may start with the same one; and a comment at a lower
// depth, as a line commented out, does not end the block.
function blockEnd(lines, at, texts) {
  const own = indent(lines[at]);
  let end = at;
  let closed = '';
  let open = opened(lines[at]);
  // Whether the block goes on after the comments that start at the line `from`.
  const goesOn = (from) => {
    for (let i = from, inside = false; i < lines.length; i += 1) {
      const line = lines[i].trim();
      if (inside || line.startsWith('/*')) inside = !line.includes('*/');
      else if (line && !texts.has(i) && !COMMENT.test(line)) return indent(lines[i]) === own && GOES_ON.test(line);
    }
    return false;
  };
  for (let i = at + 1; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (texts.has(i)) end = i;
    if (!line || texts.has(i)) continue;
    if (indent(lines[i]) > own) {
      open += braces(line);
    } else {
      const here = indent(lines[i]) === own;
      const near = end > at || i === at + 1;
      if (here && near && OPENS.test(line) && !/[\]}]/.test(closed)) [closed, open] = ['', opened(line)];
      else if (here && near && CLOSES.test(line)) [closed, open] = [OPENS_AGAIN.test(bare(line)) ? '' : line[0], opened(line)];
      else if (here && end > at && GOES_ON.test(line)) [closed, open] = ['', opened(line)];
      else if (here && end > at && CLOSING_WORD.test(line)) return i;
      else if (COMMENT.test(line) && (!closed || goesOn(i))) continue;
      else if (closed || open <= 0) break;
      else open += braces(line);
    }
    end = i;
  }
  return end;
}

// The line a decorator alone on its lines stands for: the one that opens a block under it, past the
// other decorators and the comments between them; or `at`, when there is none.
function decorated(lines, at, texts) {
  for (let here = at; ;) {
    const line = lines[here].trim();
    let next = blockEnd(lines, here, texts);
    if (!(next > here ? OVER_LINES.test(line) && /^[\]}]*\)/.test(lines[next].trim()) : ALONE.test(line))) return at;
    do next += 1; while (next < lines.length && (texts.has(next) || COMMENT.test(lines[next].trim())));
    if (!lines[next]?.trim() || indent(lines[next]) !== indent(lines[at])) return at;
    if (!DECORATOR.test(lines[next].trim())) return NOT_DECORATED.test(bare(lines[next]).trim()) ? at : next;
    here = next;
  }
}

// The first of the decorators, annotations or attributes right above the line `at`, or the line
// itself: taking @login_required off a function changes what the function promises.
function blockStart(lines, at, texts) {
  let first = at;
  for (let i = at - 1; i >= 0 && (texts.has(i) || (lines[i].trim() && indent(lines[i]) >= indent(lines[at]))); i -= 1) {
    const line = lines[i].trim();
    if (texts.has(i) || indent(lines[i]) > indent(lines[at])) continue;
    if (DECORATOR.test(line)) first = i;
    else if (!/^[)\]}]/.test(line) && !COMMENT.test(line)) break;
  }
  return first;
}

// The line above `at` that holds it, less indented than it, or -1.
function holderOf(lines, at, texts) {
  let up = at - 1;
  while (up >= 0 && (!lines[up].trim() || texts.has(up) || COMMENT.test(lines[up].trim()) || indent(lines[up]) >= indent(lines[at]))) up -= 1;
  return up;
}

// The line that opens the block of `at`, when `at` only closes the opening or goes on with the block:
// the `):` of a signature over lines, a brace alone, an `else`.
function headOf(lines, at, texts) {
  let head = at;
  for (;;) {
    const line = lines[head].trim();
    if (![OPENS, CLOSES, GOES_ON].some((form) => form.test(line))) return head;
    let up = head - 1;
    while (up >= 0 && (!lines[up].trim() || texts.has(up) || COMMENT.test(lines[up].trim()) || indent(lines[up]) > indent(lines[at]))) up -= 1;
    if (up < 0 || indent(lines[up]) < indent(lines[at]) || (line[0] === '{' && /^[\]}]/.test(lines[up].trim()))) return head;
    head = up;
  }
}

// The last line of the section the heading `at` opens: up to the next one of its level or above
// that comes after a blank line. In a script, where `# ` is a comment, that is the comment, the
// lines of it that follow, and the code under it.
function sectionEnd(lines, at, level, texts) {
  for (let i = at + 1; i < lines.length; i += 1) {
    if (!texts.has(i) && HEADING.exec(lines[i])?.[1].length <= level && !lines[i - 1].trim()) return i - 1;
  }
  return lines.length - 1;
}

// The first and last line of the comment over lines that holds the line `at`, or null.
function commentAround(lines, at) {
  let first = at;
  while (first > 0 && !/^\{?\/\*/.test(lines[first].trim())) first -= 1;
  if (!/^\{?\/\*/.test(lines[first].trim())) return null;
  let last = first;
  while (last + 1 < lines.length && !lines[last].includes('*/')) last += 1;
  return last >= at && /\*\/\}?\s*$/.test(lines[last]) ? [first, last] : null;
}

// The first and last line of what the line `at` stands for: its section, when it is a heading; the
// block it opens; the block that holds it; or its paragraph or list item, with what is indented under
// it. In doubt whether it opens one, the larger counts: a rule listed for nothing costs a reading, and
// one left out is a miss. A comment stands for the code right under it too, and a line inside a text,
// as a prompt kept in a constant, is read as if the text were a document.
function blockOf(lines, at, texts, document) {
  if (texts.has(at)) {
    const { from } = texts.get(at);
    let to = at;
    while (texts.get(to + 1)?.from === from) to += 1;
    const text = lines.slice(from, to + 1);
    return blockOf(text, at - from, textLines(text, true), true).map((line) => line + from);
  }
  const level = HEADING.exec(lines[at])?.[1].length;
  if (level) {
    let first = at;
    while (!document && first > 0 && /^#(?:\s|$)/.test(lines[first - 1])) first -= 1;
    return [first, sectionEnd(lines, at, level, texts)];
  }
  const comment = document ? null : commentAround(lines, at);
  if (comment) {
    const under = lines[comment[1] + 1]?.trim() ? comment[1] + 1 : holderOf(lines, comment[0], texts);
    if (under < 0) return comment;
    const [first, last] = blockOf(lines, under, texts);
    return [Math.min(first, comment[0]), Math.max(last, comment[1])];
  }
  const target = decorated(lines, at, texts);
  const end = blockEnd(lines, target, texts);
  const opener = end > target && isOpener(lines, target, texts) ? target : holderOf(lines, target, texts);
  if (opener >= 0 && !document) return [blockStart(lines, headOf(lines, opener, texts), texts), blockEnd(lines, opener, texts)];
  let first = opener >= 0 ? opener : at;
  let last = at;
  const held = blockEnd(lines, first, texts);
  while (first > 0 && lines[first - 1].trim() && !ITEM.test(lines[first])) first -= 1;
  while (last + 1 < lines.length && lines[last + 1].trim() && !ITEM.test(lines[last + 1])) last += 1;
  return [first, Math.max(held, blockEnd(lines, last, texts))];
}

// What changed since the base: each path, with the names git has for it there (`from`, null for a
// new file) and now (`to`); a path that moved points at the new one.
function changesSince(top, base) {
  const changes = new Map();
  const fields = gitOrFail(top, ['diff', '--no-ext-diff', '--no-textconv', '--name-status', '-M', '-z', base, '--']).split('\0');
  for (let i = 0; fields[i]; ) {
    const status = fields[i][0];
    if (status === 'R' || status === 'C') {
      changes.set(nfc(fields[i + 2]), { from: fields[i + 1], to: fields[i + 2] });
      if (status === 'R') changes.set(nfc(fields[i + 1]), { movedTo: nfc(fields[i + 2]) });
      i += 3;
    } else {
      changes.set(nfc(fields[i + 1]), { from: status === 'A' ? null : fields[i + 1], to: fields[i + 1] });
      i += 2;
    }
  }
  for (const path of gitOrFail(top, ['ls-files', '--others', '--exclude-standard', '-z']).split('\0')) {
    if (path) changes.set(nfc(path), { from: null, to: path });
  }
  return changes;
}

// Reads, once per file, its lines at the base and now, and the line ranges that changed on each
// side, whatever the settings of git show in a diff.
function diffReader(files, base) {
  const read = new Map();
  return (path, { from, to }) => {
    if (!read.has(path)) {
      const sides = [{ lines: files.lines(path) ?? [], changed: [] }, { lines: [], changed: [] }];
      if (from === null) {
        sides[0].changed.push([1, Infinity]);
      } else {
        sides[1].lines = git(files.top, ['cat-file', 'blob', `${base}:${from}`])?.split(/\r?\n/) ?? [];
        const diff = gitOrFail(files.top, ['--literal-pathspecs', 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '--text', '-M', '-U0', '--inter-hunk-context=0', base, '--', ...new Set([from, to])]);
        for (const [, a, b = '1', c, d = '1'] of diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
          if (Number(d)) sides[0].changed.push([Number(c), Number(c) + Number(d) - 1]);
          if (Number(b)) sides[1].changed.push([Number(a), Number(a) + Number(b) - 1]);
        }
      }
      const document = DOCUMENT.test(path);
      read.set(path, sides.map((side) => ({ ...side, document, texts: textLines(side.lines, document) })));
    }
    return read.get(path);
  };
}

const under = (path, folder) => folder === '.' || path === folder || path.startsWith(`${folder}/`);

function findSince(files, book, base) {
  const changes = changesSince(files.top, base);
  const sidesOf = diffReader(files, base);
  const earlier = earlierBook(files.top, base);
  const younger = approvedSince(files.top, base, earlier);
  const before = new Map([...earlier.book, ...[...younger.values()].map(({ old }) => old)].map((rule) => [rule.id, rule]));

  // Where the change meets a place: the place with its line in the file as it is now, or null when
  // the change is elsewhere in the file. A quoted text that neither side holds counts as met:
  // nobody can tell.
  const meets = (place, path) => {
    if (place.quoted === undefined) return place.path === path ? path : `${place.path} (${path})`;
    const [now, then] = sidesOf(path, changes.get(path)).map(({ lines, changed, texts, document }) => {
      const held = [...lines.keys()].filter((at) => lines[at].includes(place.quoted));
      const met = held.find((at) => {
        const [first, last] = blockOf(lines, at, texts, document);
        return changed.some(([from, to]) => from <= last + 1 && to >= first + 1);
      });
      return { held, met };
    });
    if (now.met === undefined && then.met === undefined && now.held.length + then.held.length) return null;
    const line = now.met ?? now.held[0];
    return line === undefined ? `${path} «${place.quoted}» (no line holds it any more)` : `${path}:${line + 1} «${place.quoted}»`;
  };

  const groups = { REACHED: [], 'PROOF CHANGED': [], 'SAME FILE': [] };
  const changedUnder = new Set();
  const gone = [...before.values()].filter((old) => old.id && isLive(old) && !book.some((rule) => rule.id === old.id));
  for (const rule of [...book.filter((one) => one.id && isLive(one)), ...gone]) {
    const old = before.get(rule.id);
    const look = (places) => {
      const met = new Set();
      let shared = false;
      for (const place of places.filter(usable)) {
        for (const [path, change] of changes) {
          if (!under(path, place.path)) continue;
          changedUnder.add(path);
          const where = meets(place, change.movedTo ?? path);
          if (where) met.add(where);
          else shared = true;
        }
      }
      return { met: [...met], shared };
    };
    const covers = look([...coversOf(rule), ...(old ? coversOf(old) : [])]);
    const proof = look([...proofOf(rule).places, ...(old ? proofOf(old).places : [])]);
    // The words to judge the change by are the approved ones: a rule loosened here hides no break.
    const copy = earlier.copied && old && !younger.has(rule.id) && earlier;
    const lost = gone.includes(rule);
    const other = old && !lost && statusOf(old) === 'active' && !holds(old, rule, copy, files);
    let mark = copy && !isLive(old) && 'revoked in the main checkout';
    if (lost) mark = copy ? 'not here' : 'gone';
    if (other) mark = 'as approved';
    const entry = { rule: other ? old : rule, old: other ? rule : old, mark, at: covers.met, test: proof.met };
    if (covers.met.length) groups.REACHED.push(entry);
    else if (proof.met.length) groups['PROOF CHANGED'].push(entry);
    else if (covers.shared || proof.shared) groups['SAME FILE'].push(entry);
  }
  console.log(`${changes.size} path(s) changed since ${base}, ${changedUnder.size} of them under a rule.`);

  const heads = {
    REACHED: 'the change is inside what the rule names',
    'PROOF CHANGED': 'the change is in the test that proves the rule; see that it still fails when the rule breaks',
    'SAME FILE': 'the change is elsewhere in a file the rule names; run its test, and show one that may be affected',
  };
  const some = (places) => `${places.slice(0, 3).join('; ')}${places.length > 3 ? `; and ${places.length - 3} more` : ''}`;
  for (const [name, entries] of Object.entries(groups)) {
    if (!entries.length) continue;
    console.log(`\n${name}: ${entries.length} rule(s); ${heads[name]}\n`);
    for (const { rule, mark, at, test } of entries) {
      console.log(titleOf(rule, mark));
      if (name === 'REACHED') {
        console.log(`  ${rule.sentence}`);
        for (const label of ['Limits', 'Broken', 'Question', 'Proof']) if (valueOf(rule, label)) console.log(`  ${label}: ${valueOf(rule, label)}`);
        console.log(`  at: ${some(at)}`);
      }
      if (test.length) console.log(`  test changed: ${some(test)}`);
    }
  }
  const proofs = Object.values(groups).flat().flatMap(({ rule, old }) => [rule, old ?? rule]).flatMap((rule) => proofOf(rule).places.filter(usable));
  const tests = [...new Set(proofs.map(({ path }) => changes.get(path)?.movedTo ?? path))].filter(files.has).sort();
  if (tests.length) console.log(`\nTESTS TO RUN: ${tests.length}\n\n${tests.join('\n')}`);
  if (!changedUnder.size) console.log('No rule names a file of this change.');
}

function titleOf(rule, mark = false) {
  const { kind } = proofOf(rule);
  const marks = [mark, statusOf(rule) === 'undecided' && 'undecided', valueOf(rule, 'Broken') && 'broken', valueOf(rule, 'Question') && 'question', kind === 'none' ? 'no test' : kind !== 'test' && kind];
  return [rule.id, ...marks.filter(Boolean).map((mark) => `[${mark}]`), rule.title].filter(Boolean).join(' ');
}

// A path given to find as the book writes it, from the root of the repository. The folder of an
// absolute one is resolved, since the root may be reached through a link, as /tmp on macOS.
function fromRoot(top, path) {
  if (!isAbsolute(path)) return clean(path);
  const folder = dirname(path);
  const inside = relative(top, existsSync(folder) ? join(realpathSync(folder), basename(path)) : path);
  if (inside.split(/[\\/]/).includes('..') || isAbsolute(inside)) fail(`${path} is not inside ${top}`);
  return clean(inside);
}

function findIn(files, book, paths) {
  const given = paths.map((path) => fromRoot(files.top, path));
  for (const path of given) if (!files.has(path)) console.log(`attention: no ${path} in the repository; a path starts at its root`);
  const rules = book.filter((rule) => rule.id && isLive(rule) && [...coversOf(rule), ...proofOf(rule).places]
    .some((place) => usable(place) && given.some((path) => under(path, place.path) || under(place.path, path))));
  if (!rules.length) console.log(`No rule names ${given.join(', ')}.`);
  for (const rule of rules) console.log(`${titleOf(rule)}: ${rule.sentence}`);
}

function find(files, book, base, paths) {
  console.log(`Rule book: ${counts(book)}.`);
  const { length } = findingsOf(book, files);
  if (length) console.log(`attention: ${length} finding(s) in the book, so a rule may be missing here; run rule-book.mjs check`);
  if (base) findSince(files, book, base);
  else findIn(files, book, paths);
  return 0;
}

// -------------------------------------------------------------------------- show

function show(book, ids) {
  let code = 0;
  for (const id of ids) {
    const rules = book.filter((rule) => rule.id === id);
    if (!rules.length) {
      console.log(`no rule ${id} in ${RULE_BOOK}`);
      code = 1;
    }
    for (const rule of rules) console.log(`${rule.text.join('\n').trim()}\n`);
  }
  return code;
}

// -------------------------------------------------------------------------- size

// What is left out of the count, by its name in any language: a test, what a tool writes, and code
// copied from somebody else.
const TEST_FOLDER = /(?:^|[/.])(?:tests?|testdata|fixtures?|e2e|cypress)\/|(?:^|\/)(?:__\w+__|androidTest|spec\/(?:support|factories))\//i;
const TEST_FILE = /(?:^|\/)tests?[._-][^/]*$|[._-]tests?\.[^/]*$|[._]spec\.[^/]*$|[a-z0-9](?:Tests?|Spec)\.\w+$/;
const TOOL_FILE = /\.lockb?$|[._-]lock\.(?:json|ya?ml|hcl|toml)$|(?:^|\/)(?:npm-shrinkwrap\.json|gradle\.lockfile)$|\.(?:sum|snap|map|svg|csv|tsv|jsonl|log)$|\.min\.\w+$/i;
const OTHERS_FOLDER = /^vendor\/|(?:^|\/)(?:node_modules|third[_-]?party)\//i;
// Nobody edits by hand a file whose first lines say so, or say that it was written automatically, or
// name the file of the project that writes it. A bare "Generated by X" says none of these: a command
// that starts a project leaves it, and so does a model, in a file that people go on editing.
const HEADER_LINES = 5;
const HEADER_CHARS = 200;
const ITSELF = '^\\W*(?:(?:do not (?:edit|modify)|warning|note)\\W+)*(?:this (?:is|(?:\\w+ )?(?:file|code|module|class|script|source|header|package) (?:is|was|has been)) (?:an? |code )*|(?:code|file) )?';
const AUTOMATICALLY = '(?:auto(?:matically)?|machine)[- ]?';
const WRITTEN_BY_TOOL = new RegExp([
  '@generated\\b',
  `${ITSELF}${AUTOMATICALLY}generated(?: (?:code|file))?\\s*(?:$|[^\\w\\s=(]|(?:by|from|with|using)\\b)`,
  `${ITSELF}generated (?:automatically|(?:code|file)\\s*(?:$|[^\\w\\s=(]))`,
].join('|'), 'i');
const GENERATED = new RegExp(`${ITSELF}(?:${AUTOMATICALLY})?generated\\b(?!\\s*[=(])(?: (?:by|from|with|using) (.*?)(?:\\.(?:\\s|$)|$))?`, 'i');
const NOT_BY_HAND = /(?:do(?: not|n't)|(?:should|must) not be)(?: manually)? (?:edit|modif|chang)\w*(?: (?:this (?:\w+ )?\w+|it|manually|directly|by hand))*\s*(?:[^\w\s]|$)/i;
const MAX_LEFT = 5;
const MAX_PARTS = 20;
const MAX_OPENED = 8;

const number = (value) => value.toLocaleString('en-US');
const overLimit = (lines) => (lines > AREA_LINES ? `; over ${number(AREA_LINES)}, so ${number(Math.ceil(lines / AREA_LINES))} runs or more` : '');

function isWrittenByTool(lines, path, names) {
  const head = lines.slice(0, HEADER_LINES).map((line) => line.slice(0, HEADER_CHARS));
  // After the line that opens a block, a comment speaks of what is in it, and not of the file.
  const opens = head.findIndex((line) => /^\s*\w.*[{([:]\s*$/.test(line));
  if (opens !== -1) head.length = opens + 1;
  if (head.some((line) => WRITTEN_BY_TOOL.test(line))) return true;
  const notice = head.map((line) => GENERATED.exec(line)).find(Boolean);
  if (!notice) return false;
  if (head.some((line) => NOT_BY_HAND.test(line))) return true;
  const named = (notice[1]?.match(/[\w./-]+/g) ?? []).filter((word) => /\w[./]\w/.test(word) && !word.startsWith('//'));
  return named.some((word) => names.has(basename(word)) && basename(word) !== basename(path));
}

// The lines of a file, or why it is not counted.
function linesOrWhy(top, path, names) {
  if (TEST_FOLDER.test(path) || TEST_FILE.test(path)) return { why: 'test' };
  if (TOOL_FILE.test(path)) return { why: 'generated or data' };
  if (OTHERS_FOLDER.test(path)) return { why: 'of somebody else' };
  const text = readText(join(top, path)) ?? '\0';
  if (text.includes('\0')) return { why: 'binary' };
  const lines = text.replace(/\r?\n$/, '').split(/\r?\n/);
  if (isWrittenByTool(lines, path, names)) return { why: 'generated or data' };
  return { lines };
}

function size(files, book, given) {
  const places = given.map((text) => (isAbsolute(text) ? text.replace(/^[^«]*[^«\s]/, (path) => fromRoot(files.top, path)) : text)).flatMap(placesIn);
  const bad = places.find((place) => !usable(place));
  if (bad) fail(`${bad.bad ?? 'size takes places of the repository'}: ${bad.text}`);
  const all = files.list().filter((path) => !under(path, '.vibeflow'));
  const names = new Set(all.map((path) => basename(path)));
  const read = new Map();
  const readOnce = (path) => read.get(path) ?? read.set(path, linesOrWhy(files.top, path, names)).get(path);
  // What each file adds to the total: once, though two places hold it.
  const counted = new Map();
  const left = new Map();
  for (const place of places) {
    const paths = all.filter((path) => under(path, place.path));
    if (!paths.length) console.log(`attention: no file to count in ${place.path}: git does not have it by this name, from the root of the repository, or it is a link`);
    let sum = 0;
    let held = 0;
    let block = null;
    for (const path of paths) {
      const { lines, why } = readOnce(path);
      if (why) {
        left.set(path, why);
        continue;
      }
      let own = lines;
      if (place.quoted !== undefined) {
        const document = DOCUMENT.test(path);
        const at = lines.findIndex((line) => line.includes(place.quoted));
        if (at === -1) console.log(`attention: no line of ${path} holds «${place.quoted}»`);
        const [first, last] = at === -1 ? [0, -1] : blockOf(lines, at, textLines(lines, document), document);
        own = lines.slice(first, last + 1);
        block = own;
      }
      const long = (some) => some.reduce((all, line) => all + Math.max(1, Math.ceil(line.length / LINE_CHARS)), 0);
      counted.set(path, Math.min(long(lines), (counted.get(path) ?? 0) + long(own)));
      sum += long(own);
      held += 1;
    }
    // As find with paths does, plus the block: a rule about another block of the file is not of it.
    const holds = (one) => usable(one) && (under(one.path, place.path) || under(place.path, one.path))
      && !(block && one.quoted !== undefined && !block.some((line) => line.includes(one.quoted)));
    const rules = book.filter((rule) => rule.id && isLive(rule) && coversOf(rule).some(holds));
    const undecided = rules.filter((rule) => statusOf(rule) === 'undecided').length;
    console.log(`${place.text}: ${number(sum)} line(s) in ${held} file(s); ${rules.length} rule(s)${undecided ? `, ${undecided} undecided` : ''}${overLimit(sum)}`);
  }
  const total = [...counted.values()].reduce((all, lines) => all + lines, 0);
  if (places.length > 1) console.log(`total: ${number(total)} line(s)${overLimit(total)}`);
  if (left.size) {
    // By name, but for the tests: a file left out by mistake is code that nobody would read.
    const whys = [...new Set(left.values())].map((why) => {
      const paths = [...left.keys()].filter((path) => left.get(path) === why);
      const more = paths.length > MAX_LEFT ? ` and ${number(paths.length - MAX_LEFT)} more` : '';
      return `${number(paths.length)} ${why}${why === 'test' ? '' : ` (${paths.slice(0, MAX_LEFT).join(', ')}${more})`}`;
    });
    console.log(`left out of the count: ${whys.join(', ')}`);
  }
  if (places.length === 1 && total > AREA_LINES) printParts(counted, places[0].path);
  return 0;
}

// What a place over the limit splits into: the largest folder is opened again and again, and the
// largest parts are listed.
function printParts(counted, root) {
  const inside = (folder) => {
    const start = folder === '.' ? 0 : folder.length + 1;
    const sums = new Map();
    for (const [path, lines] of counted) {
      if (!under(path, folder)) continue;
      const end = path.indexOf('/', start);
      const part = end === -1 ? path : path.slice(0, end);
      sums.set(part, (sums.get(part) ?? 0) + lines);
    }
    return [...sums];
  };
  const isFolder = ([path]) => !counted.has(path);
  let parts = inside(root);
  for (let opened = 0; opened < MAX_OPENED; opened += 1) {
    const largest = parts.filter((part) => isFolder(part) && part[1] > AREA_LINES).sort((a, b) => b[1] - a[1])[0];
    if (!largest) break;
    parts = [...parts.filter((part) => part !== largest), ...inside(largest[0])];
  }
  parts.sort((a, b) => b[1] - a[1]);
  console.log('\nPARTS, the largest first\n');
  for (const [path, lines] of parts.slice(0, MAX_PARTS)) {
    const folder = isFolder([path]);
    console.log(`${path}${folder ? '/' : ''}: ${number(lines)}${folder || lines <= AREA_LINES ? overLimit(lines) : `; over ${number(AREA_LINES)} in one file, so take a subject of it`}`);
  }
  const rest = parts.slice(MAX_PARTS);
  if (rest.length) console.log(`and ${rest.length} more, with ${number(rest.reduce((all, [, lines]) => all + lines, 0))} line(s)`);
}

// ------------------------------------------------------------------ on, off, main

// The text of the book, or null when there is no such file. One that is there and cannot be read
// stops the script: a project with a book never passes for one without.
function bookText(top) {
  try {
    return readFileSync(join(top, RULE_BOOK), 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

// The book as it was at a commit, or null when it was not on there.
function bookAt(top, commit) {
  const text = git(top, ['cat-file', 'blob', `${commit}:${RULE_BOOK}`]);
  return ruleBookOn(text) ? parse(text) : null;
}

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

// Why there is no rule book here. In a linked worktree, a book that git does not carry is only in
// the main checkout.
function offReason(top, text) {
  if (text !== null) return `the rule book is off: ${RULE_BOOK} has no line <!-- vibeflow:rules -->`;
  const main = mainCheckout(top);
  if (main && existsSync(join(main, RULE_BOOK))) return `no ${RULE_BOOK} in this worktree; the main checkout has one, ${join(main, RULE_BOOK)}`;
  return `no rule book: there is no ${RULE_BOOK}`;
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  const [command, repo, ...rest] = argv;
  if (!['find', 'show', 'check', 'size'].includes(command)) fail(`expected find, show, check or size, got ${command ?? 'nothing'}\n\n${USAGE}`);
  if (!repo || !statSync(repo, { throwIfNoEntry: false })?.isDirectory()) fail(`${command} takes the folder of the repository first, got ${repo ?? 'nothing'}`);
  let base = null;
  const at = rest.indexOf('--base');
  if (at !== -1 && ['find', 'check'].includes(command)) [, base = ''] = rest.splice(at, 2);
  const flag = rest.find((arg) => arg.startsWith('--'));
  if (flag) fail(`${command} does not take ${flag}`);
  if (base === '') fail('--base takes a commit');
  if (command === 'find' && Boolean(base) === rest.length > 0) fail('find takes paths, or --base <commit>');
  if (command === 'show' && !rest.length) fail('show takes the ids of the rules');
  if (command === 'size' && !rest.length) fail('size takes the places to count, or . for the whole repository');
  if (command === 'check' && rest.length) fail(`check takes no ${rest[0]}`);

  const top = git(repo, ['rev-parse', '--show-toplevel'])?.trim() ?? realpathSync(resolve(repo));
  if (base && git(top, ['rev-parse', '--verify', '--quiet', `${base}^{commit}`]) === null) fail(`base ${base} is not a commit in ${top}`);
  const text = bookText(top);
  if (command === 'size') return size(checkout(top), ruleBookOn(text) ? parse(text) : [], rest);
  if (!ruleBookOn(text)) {
    console.log(offReason(top, text));
    const on = base && (bookAt(top, base) ? base : [...approvedSince(top, base, { book: [] }).values()][0]?.from);
    if (!on) return 2;
    console.log(`${RULE_BOOK}:1 the rule book was on at ${on}, and every rule of it left with no Decision:`);
    return 1;
  }
  const book = parse(text);
  if (command === 'show') return show(book, rest);
  const files = checkout(top);
  return command === 'find' ? find(files, book, base, rest) : check(files, book, base);
}

let code;
try {
  code = main(process.argv.slice(2));
} catch (error) {
  // What nobody expected is an error too, and never a finding.
  fail(error.code ? error.message : error.stack);
}
// Exit once stdout and stderr have handed over what is queued, without waiting for an open handle.
process.stdout.write('', () => process.stderr.write('', () => process.exit(code)));
