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

A rule is a line "- R<n> ..." under a "Rules:" field of the spec, with the lines indented
under it (its Source: and Limits:). Its text is normalized: each line without the spaces at
its ends, inner runs of spaces joined into one, the lines joined with a line break. A
"Rules:" inside a code fence is an example, not a field.

record  appends one line to the ledger, creating it when it does not exist, and never
        rewrites a line already there:
          Rules lock: <sha256 of all rules> — R1 <8 hex> · R2 <8 hex> · ...
        A spec without rules records "Rules lock: none"; one with property lines written
        before Rules: ("for any <input space>, <invariant>" under a DoD check) records
        "Rules lock: none (<n> property line(s) written before Rules:, not locked)".
check   reads the last "Rules lock:" line of the ledger. It passes when the hash matches,
        when the lock is none and the spec still has no rules, or when a "Decision:" line
        citing "Rules:" follows the last lock. Otherwise it names, by id, the rules that
        changed, came in or went out.

exit 0 recorded or holds · 1 changed without a decision, or no lock · 64 bad arguments`;

const RULE_LINE = /^\s*[-*]\s+(R\d+)\b/;
const BULLET = /^\s*[-*]\s+/;
const FENCE = /^\s*(```|~~~)/;
const DOD_HEADING = /^(#{1,6})\s+Definition of Done\b/i;
const HEADING = /^(#{1,6})\s/;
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

// The spec's rules, in the order the spec writes them, and the property lines written before
// Rules: existed.
function parseSpec(text, path) {
  const lines = text.split(/\r?\n/);
  const rules = [];
  const ids = new Set();
  let properties = 0;
  let fenced = false;
  const hasDod = lines.some((line) => DOD_HEADING.test(line));
  let dodLevel = 0;
  let inDod = !hasDod;
  let block = null; // { indent, dashIndent, rule }

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (FENCE.test(line)) {
      fenced = !fenced;
      block = null;
      continue;
    }
    if (fenced) continue;

    const heading = HEADING.exec(line);
    if (heading) {
      block = null;
      const dod = DOD_HEADING.exec(line);
      if (dod) {
        inDod = true;
        dodLevel = dod[1].length;
      } else if (hasDod && inDod && heading[1].length <= dodLevel) {
        inDod = false;
      }
      continue;
    }

    if (block && line.trim()) {
      const indent = indentOf(line);
      const rule = RULE_LINE.exec(line);
      if (rule && indent >= block.indent && (block.dashIndent === null || indent <= block.dashIndent)) {
        if (ids.has(rule[1])) fail(`${path}:${i + 1}: rule id ${rule[1]} appears twice; ids are unique in a spec`);
        ids.add(rule[1]);
        block.dashIndent = indent;
        block.rule = { id: rule[1], lines: [line] };
        rules.push(block.rule);
        continue;
      }
      if (block.rule && indent > block.dashIndent) {
        block.rule.lines.push(line);
        continue;
      }
      if (BULLET.test(line) && indent >= block.indent && (block.dashIndent === null || indent === block.dashIndent)) {
        fail(`${path}:${i + 1}: a line under Rules: that is not a rule "- R<n> ...": ${line.trim().slice(0, 80)}`);
      }
      block = null;
    }

    if (line.trim() === 'Rules:') {
      block = { indent: indentOf(line), dashIndent: null, rule: null };
      continue;
    }
    if (inDod && PROPERTY.test(line)) properties += 1;
  }
  return { rules, properties };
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
  const line = lockOf(parseSpec(readText(specPath, 'spec'), specPath));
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

function check(specPath, ledgerPath) {
  const spec = parseSpec(readText(specPath, 'spec'), specPath);
  const ledger = readText(ledgerPath, 'ledger').split(/\r?\n/);

  let lockAt = -1;
  for (let i = 0; i < ledger.length; i += 1) if (LOCK.test(ledger[i])) lockAt = i;
  if (lockAt === -1) {
    console.log('no Rules lock recorded');
    console.log(`Record it at the part's dispatch: rules-lock.mjs record ${specPath} ${ledgerPath}`);
    return 1;
  }
  const lock = parseLock(LOCK.exec(ledger[lockAt])[1], ledgerPath, lockAt + 1);
  const decisionAt = ledger.findIndex((line, i) => i > lockAt && DECISION.test(line) && line.includes('Rules:'));

  const now = new Map(spec.rules.map((rule) => [rule.id, sha256(normalize(rule.lines)).slice(0, 8)]));
  const nowFull = spec.rules.length ? sha256(spec.rules.map((rule) => normalize(rule.lines)).join('\n')) : null;

  const changes = [];
  if (!(lock.none && spec.rules.length === 0) && nowFull !== lock.full) {
    for (const [id, hash] of now) {
      if (!lock.ids.has(id)) changes.push(`added: ${id}`);
      else if (lock.ids.get(id) !== hash) changes.push(`changed: ${id}`);
    }
    for (const id of lock.ids.keys()) if (!now.has(id)) changes.push(`removed: ${id}`);
    if (changes.length === 0) {
      changes.push(lock.ids.size ? 'changed: the order of the rules' : 'changed: the rules (the lock line has no per-rule hashes)');
    }
  }

  for (const change of changes) console.log(change);
  if (changes.length === 0) {
    console.log(lock.none
      ? `Rules lock holds: none, and the spec still has no rules (ledger line ${lockAt + 1}).`
      : `Rules lock holds: ${spec.rules.length} rule(s) as recorded (ledger line ${lockAt + 1}).`);
    return 0;
  }
  if (decisionAt !== -1) {
    console.log(`The rules changed after the lock (ledger line ${lockAt + 1}); the Decision: line citing Rules: at ledger line ${decisionAt + 1} accepts the change.`);
    return 0;
  }
  console.log(`The rules changed after the lock (ledger line ${lockAt + 1}) with no Decision: line citing Rules: after it. Take the change to the person, or amend the spec with a Decision: line that cites Rules:.`);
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
