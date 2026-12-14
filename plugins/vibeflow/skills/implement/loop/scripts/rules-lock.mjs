#!/usr/bin/env node
// The lock on a spec during a part. `record` appends to the ledger a `Spec lock:` line with the
// sha256 of the spec's bytes at dispatch; `check` compares the spec with the last such line at
// every outside check, so the spec the person approved cannot change during a part without a
// recorded decision. Nothing in the spec is parsed: any byte that changes is a change.

import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

// The kit needs Node 18 or later (Node 16 has no global fetch): below it, say so and exit 64 first.
if (Number(process.versions.node.split('.')[0]) < 18) {
  process.stderr.write(`rules-lock.mjs: needs Node.js 18 or later; found ${process.versions.node}\n`);
  process.exit(64);
}

const USAGE = `usage: rules-lock.mjs record <spec> <ledger>
       rules-lock.mjs check <spec> <ledger>

Freezes the whole spec during a part: the lock is the sha256 of the spec file's bytes, with
nothing normalized, so any change (a letter, a space, a line ending) is a change.

record  appends "Spec lock: <sha256> <spec>" to the ledger, the spec's path as given;
        it creates the ledger when it does not exist and never rewrites a line in it.
        Recording again requires the spec to be unchanged or a "Decision:" line after
        the last lock that cites the spec's current hash whole.
check   reads the last "Spec lock:" line. Same path and same hash: holds. Another path, a
        missing spec or another hash: refused, unless the hash changed and a line after the
        lock starts with "Decision:" and cites the new hash whole; that check passes and says
        to run record now, so the next change needs a decision of its own. The decision lives
        in the ledger, never in the spec, where it would change the hash.

exit 0 recorded or holds · 1 changed without a decision, or no lock · 64 bad arguments`;

const LOCK = /^Spec lock:\s*(.*)$/;
const DECISION = /^Decision:/;
const DECORATED_DECISION = /^(?:\s+|\s*(?:[-+*]|\d+[.)])\s+)Decision:/;

function fail(message) {
  console.error(`rules-lock: ${message}`);
  process.exit(64);
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

// The bytes of a file, or null when it does not exist; any other error is a call error (64).
function readBytes(path, what, { missing = 'fail' } = {}) {
  try {
    if (!statSync(path).isFile()) fail(`${what} is not a file: ${path}`);
    return readFileSync(path);
  } catch (error) {
    if (error && error.code === 'ENOENT' && missing === 'null') return null;
    if (error && error.code) fail(`cannot read the ${what} ${path}: ${error.code}`);
    throw error;
  }
}

function record(specPath, ledgerPath, before, hash) {
  const line = `Spec lock: ${hash} ${specPath}`;
  // Append only: a ledger that does not end in a line break gets one first, so the lock is a
  // line of its own and every byte already there stays as it was.
  const prefix = !before || before.length === 0 || before[before.length - 1] === 0x0a ? '' : '\n';
  try {
    mkdirSync(dirname(ledgerPath), { recursive: true });
    appendFileSync(ledgerPath, `${prefix}${line}\n`);
  } catch (error) {
    fail(`cannot write the ledger ${ledgerPath}: ${error.code ?? error.message}`);
  }
  console.log(line);
  return 0;
}

function shellQuoted(path) {
  return /[^\w./-]/.test(path) ? `'${path.replaceAll("'", "'\\''")}'` : path;
}

function lockSpec(command, specPath, ledgerPath) {
  const recording = command === 'record';
  const before = readBytes(ledgerPath, 'ledger', { missing: recording ? 'null' : 'fail' });
  const ledger = before ? before.toString('utf8').split(/\r?\n/) : [];
  const recordAgain = `node ${shellQuoted(process.argv[1])} record ${shellQuoted(specPath)} ${shellQuoted(ledgerPath)}`;

  let lockAt = -1;
  for (let i = 0; i < ledger.length; i += 1) if (LOCK.test(ledger[i])) lockAt = i;
  if (lockAt === -1) {
    if (recording) return record(specPath, ledgerPath, before, sha256(readBytes(specPath, 'spec')));
    console.log('no Spec lock recorded: this ledger has no "Spec lock:" line (a line of the older per-rule lock does not count).');
    console.log(`Record it at the part's dispatch: ${recordAgain}`);
    return 1;
  }
  const value = LOCK.exec(ledger[lockAt])[1];
  const lock = /^([0-9a-f]{64}) (.+)$/.exec(value);
  if (!lock) fail(`${ledgerPath}:${lockAt + 1}: a Spec lock line this script does not write: ${value.slice(0, 80)}`);
  const [, recorded, lockedPath] = lock;
  const where = `ledger line ${lockAt + 1}`;

  if (lockedPath !== specPath) {
    console.log(`The lock at ${where} is for ${lockedPath}, not ${specPath}: use the spec path from dispatch, or take the path change to the person.`);
    return 1;
  }
  const bytes = readBytes(specPath, 'spec', { missing: 'null' });
  if (bytes === null) {
    console.log(`The spec ${specPath} locked at ${where} (sha256 ${recorded}) is gone: restore it, or take its removal to the person.`);
    return 1;
  }
  const now = sha256(bytes);
  if (now === recorded) {
    if (recording) return record(specPath, ledgerPath, before, now);
    console.log(`Spec lock holds: ${specPath} is as recorded (${where}).`);
    return 0;
  }
  // A Decision: line after the lock that cites the new hash whole, as a hex run of its own.
  const cites = new RegExp(`(^|[^0-9a-f])${now}(?![0-9a-f])`);
  const decisionAt = ledger.findIndex((line, i) => i > lockAt && DECISION.test(line) && cites.test(line.toLowerCase()));
  if (decisionAt !== -1) {
    if (recording) return record(specPath, ledgerPath, before, now);
    console.log(`The spec ${specPath} changed after the lock (${where}); the Decision: at ledger line ${decisionAt + 1} cites its new hash ${now} and accepts the change.`);
    console.log('A Decision: accepts only the change in front of it: record the lock again now, so the next change needs a decision of its own.');
    console.log(`Run now: ${recordAgain}`);
    return 0;
  }
  console.log(`The spec ${specPath} changed after the lock (${where}): recorded sha256 ${recorded}, now ${now}.`);
  console.log(`Undo the change, or, with the person's OK, add a Decision: line to the ledger ${ledgerPath} that cites the new hash ${now} and the reason. The decision goes in the ledger, never in the spec, where it would change the hash. After adding the decision, run ${recordAgain}`);
  if (ledger.slice(lockAt + 1).some((line) => DECORATED_DECISION.test(line) && cites.test(line.toLowerCase()))) {
    console.log('An indented or bulleted example cites the new hash. The decision must start the line with `Decision:`.');
  }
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
  return lockSpec(command, spec, ledger);
}

const code = main(process.argv.slice(2));
// Exit once stdout and stderr have handed over what is queued, without waiting for an open handle.
process.stdout.write('', () => process.stderr.write('', () => process.exit(code)));
