#!/usr/bin/env node
// The lock on a spec's rules. `record` appends to the ledger a `Rules lock:` line with the hash of
// the spec's rules at dispatch; `check` compares the spec with the last such line at every outside
// check, so a rule the person approved cannot change during a round without a recorded decision.

import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

// The kit needs Node 18 or later (Node 16 has no global fetch): below it, say so and exit 64 first.
if (Number(process.versions.node.split('.')[0]) < 18) {
  process.stderr.write(`rules-lock.mjs: needs Node.js 18 or later; found ${process.versions.node}\n`);
  process.exit(64);
}

const USAGE = `usage: rules-lock.mjs record <spec> <ledger>
       rules-lock.mjs check <spec> <ledger>

A rule is a bullet "- R<n> ..." under a "Rules:" label of the spec (also "**Rules:**",
"- Rules:" or "Rules: <note>"), in any column, with every line after it up to the next
bullet at the dash's column or left of it (a bullet deeper than the dash is text of the
rule), the next DoD field label (Scenarios:, Rules:, Risk code:, Documents to read:), the
next numbered DoD item or the next heading: its Source:, its Limits: and any other line, a
Note: or free text, in any column. A numbered line ends the block only at the column of the
Rules: label or left of it; deeper, inside a rule, it is text of the rule. A bullet without
an id ends the block when it sits left of every rule's dash and at the column of a
"- Rules:" label or left of it, or left of a "Rules:" label: it is the next DoD item. Before
the first rule it is under the label. A code fence that opens inside a rule, deeper than its
dash, is text of the rule and does not end the block. Its text is normalized: each line
without the spaces at its ends, inner runs of spaces joined into one, the lines joined with
a line break. Any other "Rules:" inside a code fence is an example, not a field; a fence
left open exits 64. A "Rules:" label with no "- R<n>" bullet under it is not a rules field:
it is named on an "ignored:" line and read as no rules.

After the rules are read, the whole spec is read again from its first line with the look of
a rules label on (a "Rules:" label, or one the reader does not read, in any case: "> Rules:",
"rules:", "*Rules:*", "1. Rules:", "Rules", "Rules :", "### Rules"), outside code fences: a
line that opens with a list marker (-, *, +, 1. or 1), after quote marks too), an optional
decoration (**, __, *, _, a backtick or [) and an id R<n> (a letter after it too, as R2a)
names a rule the lock holds, or record and check exit 64 with that id and line. A locked id
cited again under a later heading than its rule passes; written again outside its rule in the
rule's own section, it exits 64 too. Under a label the reader does not read, the refusal also
says to write that label "Rules:". Before the first such label nothing is read, so a "- R1"
that labels a test case in a spec with no rules label is not a rule.

record  appends one line to the ledger, creating it when it does not exist, and never
        rewrites a line already there:
          Rules lock: <sha256 of all rules> — R1 <8 hex> · R2 <8 hex> · ...
        A spec without rules records "Rules lock: none"; one with property lines written
        before Rules: ("for any <input space>, <invariant>" under a DoD check) records
        "Rules lock: none (<n> property line(s) written before Rules:, not locked)".
check   reads the last "Rules lock:" line of the ledger. It passes when the hash matches,
        when the lock is none and the spec still has no rules, or when every rule that
        changed, came in or went out is named by id on a "Decision:" line after that lock
        (a line that starts with Decision: and cites Rules:). A Decision: accepts only the
        rules it names, and a check it passes says to run record again now, so the next
        change needs a decision of its own. Otherwise it names, by id, the rules that
        changed, came in or went out, and exits 1.

exit 0 recorded or holds · 1 changed without a decision, or no lock · 64 bad arguments`;

const RULE_LINE = /^\s*[-*]\s+(R\d+)\b/;
const BULLET = /^\s*[-*]\s+/;
// A line with the look of a rule, as the invariant reads it: a list marker, an optional
// decoration, an id R<n> with an optional letter after it ("+ R2", "- `R2a`", "1. **R2**").
const RULE_LIKE = /^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+[*_`[]{0,3}(R\d+[A-Za-z]?)(?![A-Za-z0-9])/;
const FENCE = /^\s*(`{3,}|~{3,})/;
// A line with the look of a rules label, read or not by the block reader, case aside: after quote
// marks, a heading mark or a list marker, "Rules" in plain, bold or italic, with or without a colon.
const LABEL_LIKE = /^\s*(?:>\s*)*(?:#{1,6}\s+)?(?:(?:[-*+]|\d+[.)])\s+)?[*_]{0,2}rules[*_]{0,2}\s*(?::[*_]{0,2}(?=\s|$)|$)/i;
const DOD_HEADING = /^(#{1,6})\s+Definition of Done\b/i;
const HEADING = /^(#{1,6})\s/;
const NUMBERED = /^\s*\d+[.)]\s/;
// The Rules label in the forms close to the letter: "Rules:", "**Rules:**" or "**Rules**:",
// after an optional list marker, with or without text after the colon.
const RULES_LABEL = /^\s*(?:[-*]\s+)?(?:\*\*Rules:\*\*|\*\*Rules\*\*:|Rules:)(?=\s|$)/;
// The other DoD field labels the gen-spec writes; one of them ends a Rules: block. Any other
// label (Source:, Limits:, Note:) is text of the rule above it.
const DOD_LABEL = /^\s*(?:[-*]\s+)?(?:\*\*)?(?:Scenarios|Risk code|Documents to read)(?::\*\*|\*\*:|:)(?=\s|$)/;
// A property line: an indented line under a DoD check that opens with "for any", after an
// optional bullet and an optional label such as "Property:".
const PROPERTY = /^\s+(?:[-*]\s+)?(?:\**[A-Za-z][\w ]{0,30}\**:\s*)?for any\b/i;
const LOCK = /^\s*(?:[-*]\s+)?Rules lock:\s*(.*)$/;
const DECISION = /^\s*(?:[-*]\s+)?Decision:/;

function fail(message) {
  console.error(`rules-lock: ${message}`);
  process.exit(64);
}

const indentOf = (line) => line.length - line.trimStart().length;
const normalize = (lines) => lines.map((line) => line.trim().replace(/\s+/g, ' ')).join('\n');
const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

function readText(path, what) {
  try {
    if (!statSync(path).isFile()) fail(`${what} is not a file: ${path}`);
    return readFileSync(path, 'utf8');
  } catch (error) {
    if (error && error.code) fail(`cannot read the ${what} ${path}: ${error.code}`);
    throw error;
  }
}

// A line that closes the fence `open`: the same character, at least as many, nothing after.
function closesFence(line, open) {
  const match = /^\s*(`{3,}|~{3,})\s*$/.exec(line);
  return Boolean(match) && match[1][0] === open.char && match[1].length >= open.length;
}

// Feeds one line to the open Rules: block. Returns false when the line ends the block: the
// next numbered DoD item (a numbered line at the label's column or left of it), the next DoD
// bullet (see below), another Rules: label, or another DoD field label (Scenarios:, Risk code:,
// Documents to read:). A `- R<n>` bullet in any column opens a rule; every other line after
// it, in any column, belongs to it (its Source:, its Limits:, a Note:, free text) up to the
// next bullet at the dash's column or left of it; a bullet deeper than the dash is part of the
// rule. A bullet without an id is the next DoD item, and ends the block, when the block has a
// rule already and it sits left of every rule's dash and at the column of a "- Rules:" label or
// left of it, or left of a "Rules:" label (whose rules may hang at its own column); before the
// first rule it is under the label, so it never closes the block empty. Any other bullet is kept aside: a
// block that mixes it with rules is refused when the block closes. Before the first rule, a
// line of text left of the label ends the block.
function feed(block, line, number, inDod) {
  if (!line.trim()) return true;
  if (RULES_LABEL.test(line) || DOD_LABEL.test(line)) return false;
  const indent = indentOf(line);
  // A numbered line is the next DoD item only at the label's column or left of it; deeper, before
  // or inside a rule, it is text of the block.
  if (NUMBERED.test(line) && indent <= block.indent) return false;
  const rule = RULE_LINE.exec(line);
  if (rule) {
    block.rule = { id: rule[1], lines: [line], at: [number], line: number, dash: indent };
    block.rules.push(block.rule);
    return true;
  }
  if (BULLET.test(line)
    && (block.bulleted ? indent <= block.indent : indent < block.indent)
    && block.rules.length > 0 && block.rules.every((open) => indent < open.dash)) return false;
  if (inDod && PROPERTY.test(line)) block.properties += 1;
  if (BULLET.test(line) && !(block.rule && indent > block.rule.dash)) {
    block.others.push({ line: number, text: line.trim().slice(0, 80) });
    block.rule = null;
    return true;
  }
  if (block.rule) {
    block.rule.lines.push(line);
    block.rule.at.push(number);
    return true;
  }
  return indent >= block.indent;
}

// The spec's rules, in the order the spec writes them, the property lines written before
// Rules: existed, and one note per Rules: label read as no rules.
function parseSpec(text, path) {
  const lines = text.split(/\r?\n/);
  const rules = [];
  const ids = new Set();
  const notes = [];
  let properties = 0;
  let fence = null; // { char, length, line, rule }: `rule` is the rule a fence opened inside of
  const hasDod = lines.some((line) => DOD_HEADING.test(line));
  let dodLevel = 0;
  let inDod = !hasDod;
  let block = null; // { label, line, indent, bulleted, rule, rules, others, properties }

  const close = () => {
    if (!block) return;
    const done = block;
    block = null;
    if (done.rules.length === 0) {
      notes.push(`ignored: ${path}:${done.line} "${done.label}" has no "- R<n>" bullet under it, so it is not a rules field`);
      properties += done.properties;
      return;
    }
    if (done.others.length) {
      const other = done.others[0];
      fail(`${path}:${other.line}: a line under Rules: that is not a rule "- R<n> ...": ${other.text}`);
    }
    for (const rule of done.rules) {
      if (ids.has(rule.id)) fail(`${path}:${rule.line}: rule id ${rule.id} appears twice; ids are unique in a spec`);
      ids.add(rule.id);
      rules.push(rule);
    }
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (fence) {
      if (fence.rule) {
        fence.rule.lines.push(line);
        fence.rule.at.push(i + 1);
      }
      if (closesFence(line, fence)) fence = null;
      continue;
    }
    const open = FENCE.exec(line);
    if (open) {
      // A fence deeper than the dash of the rule above it is that rule's example (the gen-spec
      // layout): its lines, the markers too, are text of the rule, and the block goes on after it.
      const rule = block && block.rule && indentOf(line) > block.rule.dash ? block.rule : null;
      if (rule) {
        rule.lines.push(line);
        rule.at.push(i + 1);
      } else close();
      fence = { char: open[1][0], length: open[1].length, line: i + 1, rule };
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      close();
      const dod = DOD_HEADING.exec(line);
      if (dod) {
        inDod = true;
        dodLevel = dod[1].length;
      } else if (hasDod && inDod && heading[1].length <= dodLevel) {
        inDod = false;
      }
      continue;
    }

    if (block) {
      if (feed(block, line, i + 1, inDod)) continue;
      close();
    }
    if (RULES_LABEL.test(line)) {
      block = { label: line.trim().slice(0, 80), line: i + 1, indent: indentOf(line), bulleted: BULLET.test(line), rule: null, rules: [], others: [], properties: 0 };
      continue;
    }
    if (inDod && PROPERTY.test(line)) properties += 1;
  }
  if (fence) fail(`${path}:${fence.line}: a code fence opened here is never closed, so the rules after it cannot be read`);
  close();
  refuseLooseRules(lines, rules, path);
  return { rules, properties, notes };
}

// What a person who does not know the lock does with a refused line; record refuses until the line
// is inside a block or no longer looks like a rule.
const FIX_LOOSE = 'If it is a rule, write it under a Rules: label, above any bullet without an id at the label\'s column or left of it (that bullet ends the block), with an id of its own, and run record again; if it is only a label, rename it to something that is not R<n>.';

// The invariant, kept apart from the block reader above: from the first line with the look of a
// rules label (LABEL_LIKE: a Rules: label the reader reads, or one it does not, as "> Rules:",
// "rules:", "*Rules:*", "1. Rules:", "Rules", "### Rules") outside a fence to the end of the spec,
// a line with the look of a rule (RULE_LIKE) outside a fence is held by the lock, or the spec is
// refused with its id and line. It is held when its id is a locked rule and the line is that rule's
// own text, or cites the id again under a later heading than the rule. A rule the reader left out,
// in whatever shape, ends here, never in silence; the lock may refuse more than it needs to.
function refuseLooseRules(lines, rules, path) {
  const ruleAt = new Map(rules.map((rule) => [rule.id, rule.line]));
  const lockText = new Set(rules.flatMap((rule) => rule.at));
  let fence = null;
  let label = null; // { line, read }: the last line with the look of a rules label
  let heading = 0; // the line of the last heading outside a fence
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (fence) {
      if (closesFence(line, fence)) fence = null;
      continue;
    }
    const open = FENCE.exec(line);
    if (open) {
      fence = { char: open[1][0], length: open[1].length };
      continue;
    }
    if (HEADING.test(line)) heading = i + 1;
    if (LABEL_LIKE.test(line)) {
      label = { line: i + 1, read: RULES_LABEL.test(line) };
      continue;
    }
    if (!label) continue;
    const like = RULE_LIKE.exec(line);
    if (!like) continue;
    const id = like[1];
    const unread = label.read ? '' : ` The label at line ${label.line} is not read as one: write it exactly "Rules:" (or "**Rules:**", "- Rules:"), so the lock reads the rules under it.`;
    if (!ruleAt.has(id)) {
      fail(`${path}:${i + 1}: rule ${id} sits outside every Rules: block: this line looks like a rule (R<n>) that the lock does not hold. ${FIX_LOOSE}${unread}`);
    }
    if (!lockText.has(i + 1) && heading < ruleAt.get(id)) {
      fail(`${path}:${i + 1}: rule ${id} is written again outside its Rules: block, in the section of the rule the lock holds (line ${ruleAt.get(id)}): this line looks like a rule (R<n>) that the lock does not hold. ${FIX_LOOSE}${unread}`);
    }
  }
}

function lockOf({ rules, properties }) {
  if (rules.length === 0) {
    return properties > 0
      ? `Rules lock: none (${properties} property line(s) written before Rules:, not locked)`
      : 'Rules lock: none';
  }
  const full = sha256(rules.map((rule) => normalize(rule.lines)).join('\n'));
  const short = rules.map((rule) => `${rule.id} ${sha256(normalize(rule.lines)).slice(0, 8)}`).join(' · ');
  return `Rules lock: ${full} — ${short}`;
}

function parseLock(value, ledger, number) {
  if (/^none\b/.test(value)) return { none: true, full: null, ids: new Map() };
  const match = /^([0-9a-f]{64})(?:\s+—\s+(.+))?$/.exec(value.trim());
  if (!match) fail(`${ledger}:${number}: a Rules lock line this script does not write: ${value.slice(0, 80)}`);
  const ids = new Map();
  for (const item of (match[2] ?? '').split(' · ').filter(Boolean)) {
    const entry = /^(R\d+) ([0-9a-f]{8})$/.exec(item.trim());
    if (!entry) fail(`${ledger}:${number}: a Rules lock entry this script does not write: ${item.slice(0, 40)}`);
    ids.set(entry[1], entry[2]);
  }
  return { none: false, full: match[1], ids };
}

function record(specPath, ledgerPath) {
  const spec = parseSpec(readText(specPath, 'spec'), specPath);
  const line = lockOf(spec);
  const before = ledgerExists(ledgerPath) ? readText(ledgerPath, 'ledger') : '';
  // Append only: a ledger that does not end in a line break gets one first, so the lock is a
  // line of its own and every byte already there stays as it was.
  const prefix = before === '' || before.endsWith('\n') ? '' : '\n';
  try {
    mkdirSync(dirname(ledgerPath), { recursive: true });
    appendFileSync(ledgerPath, `${prefix}${line}\n`);
  } catch (error) {
    fail(`cannot write the ledger ${ledgerPath}: ${error.code ?? error.message}`);
  }
  for (const note of spec.notes) console.log(note);
  console.log(line);
  return 0;
}

function ledgerExists(path) {
  try {
    statSync(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    fail(`cannot read the ledger ${path}: ${error.code}`);
  }
}

// A Decision: line names a rule when the rule's id stands on it as a word (R1 never names R10).
const names = (line, id) => new RegExp(`(^|[^A-Za-z0-9_])${id}(?![0-9])`).test(line);

function check(specPath, ledgerPath) {
  const spec = parseSpec(readText(specPath, 'spec'), specPath);
  const ledger = readText(ledgerPath, 'ledger').split(/\r?\n/);
  for (const note of spec.notes) console.log(note);

  let lockAt = -1;
  for (let i = 0; i < ledger.length; i += 1) if (LOCK.test(ledger[i])) lockAt = i;
  if (lockAt === -1) {
    console.log('no Rules lock recorded');
    console.log(`Record it at the part's dispatch: rules-lock.mjs record ${specPath} ${ledgerPath}`);
    return 1;
  }
  const lock = parseLock(LOCK.exec(ledger[lockAt])[1], ledgerPath, lockAt + 1);
  // The Decision: lines that can accept a rule change: after the last lock, starting the line,
  // citing Rules:. Each accepts only the rules whose ids it names.
  const decisions = [];
  for (let i = lockAt + 1; i < ledger.length; i += 1) {
    if (DECISION.test(ledger[i]) && ledger[i].includes('Rules:')) decisions.push({ at: i + 1, line: ledger[i] });
  }

  const now = new Map(spec.rules.map((rule) => [rule.id, sha256(normalize(rule.lines)).slice(0, 8)]));
  const nowFull = spec.rules.length ? sha256(spec.rules.map((rule) => normalize(rule.lines)).join('\n')) : null;

  const changes = []; // { text, ids }
  if (!(lock.none && spec.rules.length === 0) && nowFull !== lock.full) {
    for (const [id, hash] of now) {
      if (!lock.ids.has(id)) changes.push({ text: `added: ${id}`, ids: [id] });
      else if (lock.ids.get(id) !== hash) changes.push({ text: `changed: ${id}`, ids: [id] });
    }
    for (const id of lock.ids.keys()) if (!now.has(id)) changes.push({ text: `removed: ${id}`, ids: [id] });
    if (changes.length === 0 && lock.ids.size) {
      const before = [...lock.ids.keys()];
      const after = [...now.keys()];
      const moved = after.filter((id, i) => before[i] !== id);
      changes.push({ text: `changed: the order of the rules (${moved.join(', ')})`, ids: moved });
    } else if (changes.length === 0) {
      changes.push({ text: 'changed: the rules (the lock line has no per-rule hashes)', ids: [...now.keys()] });
    }
  }

  for (const change of changes) console.log(change.text);
  if (changes.length === 0) {
    console.log(lock.none
      ? `Rules lock holds: none, and the spec still has no rules (ledger line ${lockAt + 1}).`
      : `Rules lock holds: ${spec.rules.length} rule(s) as recorded (ledger line ${lockAt + 1}).`);
    return 0;
  }
  const ids = [...new Set(changes.flatMap((change) => change.ids))];
  const open = ids.filter((id) => !decisions.some((decision) => names(decision.line, id)));
  // A Decision: accepts a change only by naming its ids: a change with no id to name (a lock
  // without per-rule hashes and a spec with no rules left) is never accepted.
  if (ids.length > 0 && open.length === 0) {
    const at = decisions.filter((decision) => ids.some((id) => names(decision.line, id))).map((decision) => decision.at);
    console.log(`The rules changed after the lock (ledger line ${lockAt + 1}); the Decision: line(s) citing Rules: at ledger line(s) ${at.join(', ')} name ${ids.join(', ')} and accept the change.`);
    console.log('A Decision: accepts only the change in front of it: record the lock again now, so the next change needs a decision of its own.');
    console.log(`Run now: rules-lock.mjs record ${specPath} ${ledgerPath}`);
    return 0;
  }
  console.log(`The rules changed after the lock (ledger line ${lockAt + 1}) with no Decision: line that cites Rules: and names ${open.length ? open.join(', ') : 'the rules (the change has no rule id a Decision: could name: record the lock again with the person)'}. Take the change to the person, or amend the spec with a Decision: line that cites Rules: and names the id of each rule that changed, came in or went out.`);
  return 1;
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(USAGE);
    return 0;
  }
  const [command, spec, ledger, ...rest] = argv;
  if (!['record', 'check'].includes(command)) fail(`expected record or check, got ${command ?? 'nothing'}\n\n${USAGE}`);
  if (!spec || !ledger || rest.length) fail(`expected ${command} <spec> <ledger>\n\n${USAGE}`);
  const specPath = resolve(spec);
  const ledgerPath = resolve(ledger);
  if (command === 'record') return record(specPath, ledgerPath);
  return check(specPath, ledgerPath);
}

const code = main(process.argv.slice(2));
// Exit once stdout and stderr have handed over what is queued, without waiting for an open handle.
process.stdout.write('', () => process.stderr.write('', () => process.exit(code)));
