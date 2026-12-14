// vibeflow-probe: oracle-laws-5b-hash
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

import { hermeticEnv, runScript, SCRIPTS_DIR } from '../loop-helpers.mjs';

const ORIGINAL = '# Spec\n\nKeep the original behavior.\n';
const AMENDED = '# Spec\n\nKeep the amended behavior.\n';
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

function withLock(run, original = ORIGINAL, { specName = 'spec.md', ledgerName = 'ledger.md' } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'vibeflow-5b-hash-'));
  try {
    const spec = join(dir, specName);
    const ledger = join(dir, ledgerName);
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
// Also covered by: test/rules-lock.test.mjs checks both commands and the formatting hint.
test('an indented example or a Markdown bullet is not a Decision: line', () => {
  const results = statusesWithLedgerExamples(() => `Decision: example for this draft ${sha256(AMENDED)}`);
  assert.deepEqual(results, [1, 1, 1], 'indented example, dash item, asterisk item');
});

// Contract: the last Spec lock: line recorded in the ledger is the reference for check.
// Breaks when: a later indented or bulleted example with the draft digest replaces the actual lock.
// Also covered by: test/rules-lock.test.mjs checks both commands and identifies the real lock in the refusal.
test('an indented example or a Markdown bullet cannot replace the recorded Spec lock:', () => {
  const results = statusesWithLedgerExamples((spec) => `Spec lock: ${sha256(AMENDED)} ${spec}`);
  assert.deepEqual(results, [1, 1, 1], 'indented example, dash item, asterisk item');
});

// Contract: recording again after an accepted amendment preserves the digest that the Decision: approved.
// Breaks when: a save between the accepting check and record silently locks another revision of the spec.
// Not covered by: the earlier amendment tests make the second edit only after the new record.
test('an edit between approval and recording again needs a decision of its own', () => {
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

// Contract: a repeated record reads the spec once and appends the digest of the bytes it verified.
// Breaks when: record verifies one snapshot and reads the spec again to decide which digest to append.
// Not covered by: the existing tests change the spec between separate CLI calls.
test('a save during record cannot change the digest that record appends', () => {
  for (const verified of [ORIGINAL, AMENDED]) {
    withLock(({ lock, spec, ledger }) => {
      const dir = dirname(spec);
      const pending = `${AMENDED}An unapproved save.\n`;
      if (verified === AMENDED) {
        writeFileSync(spec, verified);
        appendFileSync(ledger, `Decision: approve amendment — sha256 ${sha256(verified)}\n`);
      }
      const before = readFileSync(ledger, 'utf8');
      const preload = join(dir, 'save-after-first-read.cjs');
      const reads = join(dir, 'spec-reads.txt');
      writeFileSync(preload, `
const fs = require('node:fs');
const { syncBuiltinESMExports } = require('node:module');
const readFile = fs.readFileSync;
let reads = 0;
fs.readFileSync = (path, ...args) => {
  const bytes = readFile(path, ...args);
  if (path === ${JSON.stringify(spec)}) {
    fs.appendFileSync(${JSON.stringify(reads)}, 'read\\n');
    reads += 1;
    if (reads === 1) fs.writeFileSync(path, ${JSON.stringify(pending)});
  }
  return bytes;
};
syncBuiltinESMExports();
`);
      const record = spawnSync(process.execPath, [
        '--require', preload, join(SCRIPTS_DIR, 'rules-lock.mjs'), 'record', spec, ledger,
      ], { env: hermeticEnv(dir), encoding: 'utf8' });

      assert.equal(record.status, 0, record.stderr);
      assert.equal(readFileSync(spec, 'utf8'), pending);
      assert.equal(readFileSync(ledger, 'utf8'), `${before}Spec lock: ${sha256(verified)} ${spec}\n`);
      assert.equal(readFileSync(reads, 'utf8'), 'read\n');
      const check = lock('check');
      assert.equal(check.status, 1, check.out);
    });
  }
});

// Contract: the command printed after Run now: can be pasted into a standard shell with Node on PATH.
// Breaks when: the printed script name cannot be resolved by the shell or a path is split into separate words.
// Not covered by: test/rules-lock.test.mjs replaces the script name with an explicit Node invocation.
test('Run now executes verbatim with spaces in the spec and ledger paths', () => {
  withLock(({ lock, spec, ledger }) => {
    const dir = dirname(spec);
    writeFileSync(spec, AMENDED);
    appendFileSync(ledger, `Decision: approve amendment — sha256 ${sha256(AMENDED)}\n`);

    const check = lock('check');
    assert.equal(check.status, 0, check.out);
    const command = /^Run now: (.+)$/m.exec(check.stdout)?.[1];
    assert.ok(command, check.out);
    const record = spawnSync('/bin/sh', ['-s'], {
      cwd: dir,
      env: hermeticEnv(dir, { PATH: `${dirname(process.execPath)}:/usr/bin:/bin` }),
      input: `${command}\n`,
      encoding: 'utf8',
    });

    assert.equal(record.status, 0, `${command}\n${record.stderr}`);
    assert.ok(readFileSync(ledger, 'utf8').endsWith(`Spec lock: ${sha256(AMENDED)} ${spec}\n`));
  }, ORIGINAL, { specName: 'spec with spaces.md', ledgerName: "ledger with spaces and a 'quote'.md" });
});

// Contract: every printed record command runs verbatim in /bin/sh and appends the exact lock to the intended ledger, even from another directory when the spec and ledger paths are absolute.
// Breaks when: an instruction leaves prose punctuation attached to the ledger argument, prints a relative script path, or fails to quote a path with shell metacharacters.
// Not covered by: existing tests execute Run now: only, and the refusal and dispatch tests just match the start of the command.
test('all record instructions execute verbatim from another directory', () => {
  const scenarios = [
    { scenario: 'dispatch', marker: "Record it at the part's dispatch: ", status: 1 },
    { scenario: 'refusal', marker: 'After adding the decision, run ', status: 1 },
    { scenario: 'acceptance', marker: 'Run now: ', status: 0 },
  ];
  for (const { scenario, marker, status } of scenarios) {
    withLock(({ lock, spec, ledger }) => {
      const dir = dirname(spec);
      const shellDir = join(dir, 'other working directory');
      const scriptName = "rules-lock $kit's script.mjs";
      mkdirSync(shellDir);
      copyFileSync(join(SCRIPTS_DIR, 'rules-lock.mjs'), join(dir, scriptName));
      const env = hermeticEnv(dir, { PATH: `${dirname(process.execPath)}:/usr/bin:/bin` });
      const decision = `Decision: approve amendment — sha256 ${sha256(AMENDED)}\n`;

      if (scenario === 'dispatch') writeFileSync(ledger, '# Ledger\n');
      else writeFileSync(spec, AMENDED);
      if (scenario === 'acceptance') appendFileSync(ledger, decision);

      const result = spawnSync(process.execPath, [`./${scriptName}`, 'check', spec, ledger], {
        cwd: dir, env, encoding: 'utf8',
      });
      assert.equal(result.status, status, `${scenario}\n${result.stdout}${result.stderr}`);
      const line = result.stdout.split('\n').find((line) => line.includes(marker));
      assert.ok(line, `${scenario}\n${result.stdout}`);
      const command = line.slice(line.indexOf(marker) + marker.length);
      if (scenario === 'refusal') appendFileSync(ledger, decision);
      const before = readFileSync(ledger, 'utf8');
      const record = spawnSync('/bin/sh', ['-s'], {
        cwd: shellDir, env, input: `${command}\n`, encoding: 'utf8',
      });
      assert.equal(record.status, 0, `${scenario}\n${command}\n${record.stderr}`);
      const expected = scenario === 'dispatch' ? ORIGINAL : AMENDED;
      const newLock = `Spec lock: ${sha256(expected)} ${spec}\n`;
      assert.equal(readFileSync(ledger, 'utf8'), before + newLock, `${scenario}\n${command}`);

      if (scenario === 'acceptance') {
        const pending = `${AMENDED}Another edit without a decision.\n`;
        writeFileSync(spec, pending);
        const check = lock('check');
        assert.equal(check.status, 1, check.out);
        assert.ok(check.stdout.includes(sha256(pending)), check.out);
        assert.equal(readFileSync(ledger, 'utf8'), before + newLock);
      }
    }, ORIGINAL, { specName: "spec $draft's notes.md", ledgerName: "ledger $draft's notes.md" });
  }
});
