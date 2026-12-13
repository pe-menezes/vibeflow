// vibeflow-probe: oracle-laws-5b-hash
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { hermeticEnv, runScript } from '../loop-helpers.mjs';

const ORIGINAL = '# Spec\n\nKeep the original behavior.\n';
const AMENDED = '# Spec\n\nKeep the amended behavior.\n';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function withLock(run, original = ORIGINAL) {
  const dir = mkdtempSync(join(tmpdir(), 'vibeflow-5b-hash-'));
  try {
    const spec = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    const lock = (command) => runScript('rules-lock.mjs', [command, spec, ledger], hermeticEnv(dir));
    writeFileSync(spec, original);
    const record = lock('record');
    assert.equal(record.status, 0, record.out);
    return run({ lock, spec, ledger });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// Contract: a Decision: must cite the new digest as a whole hex run, with a boundary on both sides.
// Breaks when: check accepts the digest as the suffix of a longer hex run.
// Not covered by: test/rules-lock.test.mjs extends the digest only on the right.
test('a Decision: with an extra hexadecimal digit before the new digest refuses', () => {
  withLock(({ lock, spec, ledger }) => {
    writeFileSync(spec, AMENDED);
    appendFileSync(ledger, `Decision: amend — sha256 0${sha256(AMENDED)}\n`);
    const check = lock('check');
    assert.equal(check.status, 1, check.out);
  });
});

// Contract: an uppercase representation of the whole SHA-256 digest identifies the same bytes.
// Breaks when: check only compares against lowercase text and refuses a valid Decision:.
// Not covered by: test/rules-lock.test.mjs cites lowercase hashes in ledger decisions.
test('an uppercase digest in a Decision: accepts the amendment', () => {
  withLock(({ lock, spec, ledger }) => {
    writeFileSync(spec, AMENDED);
    appendFileSync(ledger, `Decision: amend — sha256 ${sha256(AMENDED).toUpperCase()}\n`);
    const check = lock('check');
    assert.equal(check.status, 0, check.out);
    assert.match(check.stdout, /^Run now: .* record /m);
  });
});

// Contract: CRLF in the ledger preserves the last lock and its spec path.
// Breaks when: the carriage return becomes part of the lock or prevents the lock line from matching.
// Not covered by: test/rules-lock.test.mjs changes line endings only in the spec.
test('a CRLF ledger holds for the original bytes and accepts a later Decision:', () => {
  withLock(({ lock, spec, ledger }) => {
    const recorded = readFileSync(ledger, 'utf8').replace(/\n/g, '\r\n');
    writeFileSync(ledger, `# Ledger\r\n${recorded}`);
    const unchanged = lock('check');
    assert.equal(unchanged.status, 0, unchanged.out);

    writeFileSync(spec, AMENDED);
    appendFileSync(ledger, `Decision: amend — sha256 ${sha256(AMENDED)}\r\n`);
    const amended = lock('check');
    assert.equal(amended.status, 0, amended.out);
    assert.match(amended.stdout, /^Run now: .* record /m);
  });
});

// Contract: hashing uses file bytes even if the file includes a byte outside valid UTF-8.
// Breaks when: the bytes pass through a UTF-8 decoder and two different byte sequences become the same text.
// Not covered by: test/rules-lock.test.mjs exercises only valid UTF-8 text.
test('changing one invalid UTF-8 byte still changes the locked digest', () => {
  const original = Buffer.concat([Buffer.from(ORIGINAL), Buffer.from([0xfe])]);
  const edited = Buffer.concat([Buffer.from(ORIGINAL), Buffer.from([0xff])]);
  withLock(({ lock, spec, ledger }) => {
    assert.equal(readFileSync(ledger, 'utf8'), `Spec lock: ${sha256(original)} ${spec}\n`);
    assert.deepEqual(readFileSync(spec), original);
    writeFileSync(spec, edited);
    const check = lock('check');
    assert.equal(check.status, 1, check.out);
  }, original);
});

function statusesWithLedgerExamples(line) {
  return ['    ', '- ', '* '].map((prefix) => withLock(({ lock, spec, ledger }) => {
    writeFileSync(spec, AMENDED);
    appendFileSync(ledger, `\n${prefix}${line(spec)}\n`);
    return lock('check').status;
  }));
}

// Contract: only a ledger line starting with the literal Decision: marker can authorize a changed spec.
// Breaks when: a Markdown example or a list item prefixed with Decision: is promoted to an approval.
// Not covered by: test/rules-lock.test.mjs prefixes the marker with a prose label and the 3a probe does the same inside a bullet.
test('an indented example or a Markdown bullet is not a Decision: line', { todo: 'F1: check accepts decorated decision markers' }, () => {
  const results = statusesWithLedgerExamples(() => `Decision: example for this draft ${sha256(AMENDED)}`);
  assert.deepEqual(results, [1, 1, 1], 'indented example, dash item, asterisk item');
});

// Contract: the last Spec lock: line recorded in the ledger is the reference for check.
// Breaks when: a later indented or bulleted example with the draft digest replaces the actual lock.
// Not covered by: test/rules-lock.test.mjs compares only lock lines appended by record.
test('an indented example or a Markdown bullet cannot replace the recorded Spec lock:', { todo: 'F1: check accepts decorated lock markers' }, () => {
  const results = statusesWithLedgerExamples((spec) => `Spec lock: ${sha256(AMENDED)} ${spec}`);
  assert.deepEqual(results, [1, 1, 1], 'indented example, dash item, asterisk item');
});

// Contract: recording again after an accepted amendment preserves the digest that the Decision: approved.
// Breaks when: a save between the accepting check and record silently locks another revision of the spec.
// Not covered by: the earlier amendment tests make the second edit only after the new record.
test('an edit between approval and recording again needs a decision of its own', { todo: 'F2: recording again can lock an unapproved digest' }, () => {
  withLock(({ lock, spec, ledger }) => {
    writeFileSync(spec, AMENDED);
    appendFileSync(ledger, `Decision: approved amendment — sha256 ${sha256(AMENDED)}\n`);
    const accepted = lock('check');
    assert.equal(accepted.status, 0, accepted.out);
    assert.match(accepted.stdout, /^Run now: .* record /m);

    writeFileSync(spec, `${AMENDED}A second pending edit.\n`);
    lock('record');
    const pending = lock('check');
    assert.equal(pending.status, 1, pending.out);
  });
});
