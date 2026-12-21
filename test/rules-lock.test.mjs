// rules-lock.mjs, the lock on a spec during a part: `record` appends to the loop ledger a
// `Spec lock: <sha256> <spec>` line with the hash of the spec's bytes; `check` compares the spec
// with the last one, and a change passes only under a later `Decision:` line that cites the new hash.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { hermeticEnv, runScript, SCRIPTS_DIR } from './loop-helpers.mjs';

const SCRIPT = 'rules-lock.mjs';

function scratch(run) {
  const dir = mkdtempSync(join(tmpdir(), 'vibeflow-rules-lock-'));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const run = (dir, ...args) => runScript(SCRIPT, args, hermeticEnv(dir));
const sha = (text) => createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');

const SPEC = [
  '# Spec: tasks',
  '',
  '## Definition of Done',
  '',
  '1. Deleting a task removes it from the store — `test/deleteTask.test.js` passes.',
  '   Rules:',
  '   - R1 For every sequence of creates and deletes, the store holds exactly the tasks created and not yet deleted.',
  '     Source: the PRD, section "Deleting a task"',
  '     Limits: says nothing about the order in which the store lists the tasks',
  '2. The suite passes.',
  '',
].join('\n');

const lockLines = (ledger) => readFileSync(ledger, 'utf8').split('\n').filter((line) => line.startsWith('Spec lock:'));

// A spec written and recorded in a scratch folder.
function locked(dir, text = SPEC) {
  const specPath = join(dir, 'spec.md');
  const ledger = join(dir, 'ledger.md');
  writeFileSync(specPath, text);
  const record = run(dir, 'record', specPath, ledger);
  assert.equal(record.status, 0, record.out);
  return { specPath, ledger, record };
}

// --- record ---

// Breaks when: record hashes anything but the raw bytes (a normalized text, the rules only) or writes another line format.
test('record appends "Spec lock: <sha256 of the bytes> <spec as passed>"', () => {
  scratch((dir) => {
    const { specPath, ledger, record } = locked(dir);
    const expected = `Spec lock: ${sha(SPEC)} ${specPath}`;
    assert.deepEqual(lockLines(ledger), [expected]);
    assert.ok(record.stdout.split('\n').includes(expected), record.out);
  });
});

// Breaks when: record rewrites the ledger instead of appending, or drops the line break before its line.
test('record only appends: every byte already in the ledger stays, a missing final newline included', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, SPEC);
    for (const before of ['# Ledger\n\nDecision: x — why: y — cost if wrong: z\n', '# Ledger\nlast line without newline', '']) {
      writeFileSync(ledger, before);
      const bytes = readFileSync(ledger);
      const result = run(dir, 'record', specPath, ledger);
      assert.equal(result.status, 0, result.out);
      const after = readFileSync(ledger);
      assert.deepEqual(after.subarray(0, bytes.length), bytes, `the bytes before stay as they were: ${JSON.stringify(before)}`);
      const added = after.subarray(bytes.length).toString('utf8');
      const prefix = before === '' || before.endsWith('\n') ? 'Spec lock: ' : '\nSpec lock: ';
      assert.ok(added.startsWith(prefix), `only a lock line is added: ${JSON.stringify(added)}`);
      assert.ok(added.endsWith('\n'));
      assert.equal(added.trim().split('\n').length, 1, 'one line');
    }
  });
});

// Breaks when: record replaces the earlier lock line, or check reads the first lock instead of the last.
test('record twice appends two lines, and check uses the last', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, '.vibeflow/loop/feature.md');
    writeFileSync(specPath, SPEC);
    assert.equal(run(dir, 'record', specPath, ledger).status, 0);
    assert.ok(existsSync(ledger), 'the ledger and its folder are created');
    const changed = `${SPEC}3. Another check.\n`;
    writeFileSync(specPath, changed);
    appendFileSync(ledger, `Decision: add a check — sha256 ${sha(changed)}\n`);
    assert.equal(run(dir, 'record', specPath, ledger).status, 0);
    const lines = lockLines(ledger);
    assert.equal(lines.length, 2);
    assert.notEqual(lines[0], lines[1]);
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 0, `the last lock is the reference:\n${result.out}`);
  });
});

// Breaks when: record appends an unapproved hash, modifies the ledger on refusal, or reports a different refusal from check.
test('record refuses an unapproved change without writing to the ledger', () => {
  scratch((dir) => {
    const { specPath, ledger } = locked(dir);
    writeFileSync(specPath, `${SPEC}Another draft.\n`);
    const before = readFileSync(ledger);
    const check = run(dir, 'check', specPath, ledger);
    assert.equal(check.status, 1, check.out);
    const record = run(dir, 'record', specPath, ledger);
    assert.deepEqual(
      { status: record.status, output: record.out, ledger: readFileSync(ledger, 'utf8') },
      { status: 1, output: check.out, ledger: before.toString('utf8') },
    );
  });
});

// Breaks when: record requires a decision for unchanged bytes, rejects a decided change, or reuses a decision from before the latest lock.
test('record accepts unchanged bytes and a decided change, then requires a fresh decision for the next change', () => {
  scratch((dir) => {
    const { specPath, ledger } = locked(dir);
    const originalLock = `Spec lock: ${sha(SPEC)} ${specPath}`;
    const unchanged = run(dir, 'record', specPath, ledger);
    assert.equal(unchanged.status, 0, unchanged.out);
    assert.deepEqual(lockLines(ledger), [originalLock, originalLock]);

    const changed = `${SPEC}An approved edit.\n`;
    appendFileSync(ledger, `Decision: original wording — sha256 ${sha(SPEC)}\n`);
    appendFileSync(ledger, `Decision: amend — sha256 ${sha(changed).toUpperCase()}\n`);
    writeFileSync(specPath, changed);
    const decided = run(dir, 'record', specPath, ledger);
    assert.equal(decided.status, 0, decided.out);
    assert.deepEqual(lockLines(ledger), [originalLock, originalLock, `Spec lock: ${sha(changed)} ${specPath}`]);

    writeFileSync(specPath, SPEC);
    const stale = run(dir, 'record', specPath, ledger);
    assert.equal(stale.status, 1, `the earlier decision cannot approve a new change:\n${stale.out}`);
  });
});

// --- check ---

// Breaks when: check refuses a spec whose bytes did not change.
test('the same bytes pass', () => {
  scratch((dir) => {
    const { specPath, ledger } = locked(dir);
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 0, result.out);
  });
});

// Breaks when: the hash reads a normalized text (spaces trimmed, line ends joined) instead of the bytes.
test('one byte changed refuses: a letter, a trailing space, CRLF for LF, the final newline removed', () => {
  const edits = {
    'a letter': (text) => text.replace('exactly', 'exactlY'),
    'a space at the end of a line': (text) => text.replace('The suite passes.', 'The suite passes. '),
    'CRLF in place of LF': (text) => text.replace(/\n/g, '\r\n'),
    'the final newline removed': (text) => text.replace(/\n$/, ''),
  };
  for (const [kind, edit] of Object.entries(edits)) {
    scratch((dir) => {
      const { specPath, ledger } = locked(dir);
      const changed = edit(SPEC);
      assert.notEqual(changed, SPEC, kind);
      writeFileSync(specPath, changed);
      const result = run(dir, 'check', specPath, ledger);
      assert.equal(result.status, 1, `${kind}:\n${result.out}`);
    });
  }
});

// Breaks when: a Decision: that cites the new hash after the lock stops accepting the change, or the accepting check stops naming the record to run.
test('a Decision: with the new hash, after the lock, passes and says to run record now', () => {
  scratch((dir) => {
    const { specPath, ledger } = locked(dir);
    const changed = SPEC.replace('exactly', 'precisely');
    writeFileSync(specPath, changed);
    appendFileSync(ledger, `Decision: R1 reworded with the user — new spec ${sha(changed)} — why: clearer — cost if wrong: none\n`);
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /^Run now: node .+ record /m, result.out);
    // once record runs, the decision has done its work: the next change needs one of its own
    assert.equal(run(dir, 'record', specPath, ledger).status, 0);
    writeFileSync(specPath, `${changed}more\n`);
    assert.equal(run(dir, 'check', specPath, ledger).status, 1);
  });
});

// Breaks when: a decision accepts by anything less than the full new hash on a Decision: line written after the lock.
test('a Decision: with the old, a wrong or a truncated hash, or written before the lock, refuses', () => {
  const changed = SPEC.replace('exactly', 'precisely');
  const oldHash = sha(SPEC);
  const newHash = sha(changed);
  const cases = {
    'the old hash': { after: `Decision: accept — ${oldHash}\n` },
    'a wrong hash': { after: `Decision: accept — ${'a'.repeat(64)}\n` },
    'a truncated hash': { after: `Decision: accept — ${newHash.slice(0, 63)}\n` },
    'the hash inside a longer hex run': { after: `Decision: accept — ${newHash}0\n` },
    'a line that does not start with Decision:': { after: `Follow-up: see Decision: ${newHash}\n` },
    'a Decision: before the lock': { before: `Decision: accept — ${newHash}\n` },
  };
  for (const [kind, lines] of Object.entries(cases)) {
    scratch((dir) => {
      const specPath = join(dir, 'spec.md');
      const ledger = join(dir, 'ledger.md');
      writeFileSync(specPath, SPEC);
      writeFileSync(ledger, lines.before ?? '');
      assert.equal(run(dir, 'record', specPath, ledger).status, 0);
      if (lines.after) appendFileSync(ledger, lines.after);
      writeFileSync(specPath, changed);
      const result = run(dir, 'check', specPath, ledger);
      assert.equal(result.status, 1, `${kind}:\n${result.out}`);
      assert.doesNotMatch(result.stdout, /^Run now:/m, kind);
    });
  }
});

// Breaks when: an indented or bulleted marker moves the lock or approves the change, or a decorated decision gets no formatting hint.
test('indented and bulleted Decision: and Spec lock: lines are ignored', () => {
  const changed = `${SPEC}Another draft.\n`;
  const results = [];
  for (const prefix of ['    ', '- ', '* ', '+ ', '1. ']) {
    for (const marker of ['Decision:', 'Spec lock:']) {
      scratch((dir) => {
        const { specPath, ledger } = locked(dir);
        writeFileSync(specPath, changed);
        appendFileSync(ledger, `${prefix}${marker} ${sha(changed)} ${specPath}\n`);
        const check = run(dir, 'check', specPath, ledger);
        const record = run(dir, 'record', specPath, ledger);
        results.push({ prefix, marker, check, record });
      });
    }
  }
  assert.deepEqual(results.map(({ prefix, marker, check, record }) => [prefix, marker, check.status, record.status]),
    results.map(({ prefix, marker }) => [prefix, marker, 1, 1]));
  for (const { marker, check, record } of results) {
    assert.match(check.stdout, /ledger line 1/);
    assert.equal(record.out, check.out);
    const hints = check.stdout.split('\n').filter((line) => /start the line with `Decision:`/.test(line));
    assert.equal(hints.length, marker === 'Decision:' ? 1 : 0, check.out);
  }
});

// Breaks when: Run now drops the Node launcher or leaves a path exposed to shell splitting, expansion, or quote parsing.
test('the Run now command can be copied with spaces and shell metacharacters in the paths', () => {
  scratch((dir) => {
    const script = join(dir, 'rules-lock script.mjs');
    copyFileSync(join(SCRIPTS_DIR, SCRIPT), script);
    const specPath = join(dir, 'spec with spaces.md');
    const ledger = join(dir, "ledger-$draft's.md");
    writeFileSync(specPath, SPEC);
    const first = run(dir, 'record', specPath, ledger);
    assert.equal(first.status, 0, first.out);
    const changed = `${SPEC}An approved edit.\n`;
    writeFileSync(specPath, changed);
    appendFileSync(ledger, `Decision: amend — sha256 ${sha(changed)}\n`);
    const env = hermeticEnv(dir, { PATH: `${dirname(process.execPath)}:/usr/bin:/bin` });
    const check = spawnSync(process.execPath, [script, 'check', specPath, ledger], {
      cwd: dir,
      env,
      encoding: 'utf8',
    });
    assert.equal(check.status, 0, check.stderr);
    const command = /^Run now: (.+)$/m.exec(check.stdout)?.[1];
    assert.ok(command, check.stdout);
    const record = spawnSync('/bin/sh', ['-s'], {
      cwd: dir,
      env,
      input: `${command}\n`,
      encoding: 'utf8',
    });
    assert.equal(record.status, 0, `${check.stdout}${record.stdout}${record.stderr}`);
    assert.equal(lockLines(ledger).at(-1), `Spec lock: ${sha(changed)} ${specPath}`);
  });
});

// Breaks when: a missing spec is read as a call error (64) or a pass, or check takes another path to the spec for the recorded one.
test('a deleted spec refuses, and a spec passed by another path refuses', () => {
  scratch((dir) => {
    const { specPath, ledger } = locked(dir);
    rmSync(specPath);
    const gone = run(dir, 'check', specPath, ledger);
    assert.equal(gone.status, 1, gone.out);
    assert.ok(gone.stdout.includes(specPath), gone.out);
  });
  scratch((dir) => {
    const { specPath, ledger } = locked(dir);
    const other = join(dir, 'copy.md');
    writeFileSync(other, SPEC);
    const moved = run(dir, 'check', other, ledger);
    assert.equal(moved.status, 1, `same bytes, another file:\n${moved.out}`);
    assert.ok(moved.stdout.includes(specPath) && moved.stdout.includes(other), moved.out);
    const spelled = run(dir, 'check', `${dir}/./spec.md`, ledger);
    assert.equal(spelled.status, 1, `the same file spelled another way:\n${spelled.out}`);
  });
});

// Breaks when: the refusal stops naming the file, the two hashes, or either way out (undo, or a Decision: in the ledger and record again).
test('the refusal names the file, the recorded and the new hash, and both ways out', () => {
  scratch((dir) => {
    const { specPath, ledger } = locked(dir);
    const changed = `${SPEC}x`;
    writeFileSync(specPath, changed);
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 1, result.out);
    const text = result.stdout.replace(/\s+/g, ' ');
    assert.ok(text.includes(specPath), 'names the file');
    assert.ok(text.includes(sha(SPEC)), 'names the recorded hash');
    assert.ok(text.includes(sha(changed)), 'names the new hash');
    assert.match(text, /undo the change/i, 'way out 1: undo');
    assert.match(text, /`?Decision:`? line to the ledger/i, 'way out 2: a Decision: in the ledger');
    assert.match(text, /run node .+ record /, 'and the record to run after it');
  });
});

// Breaks when: an old "Rules lock:" line, or a ledger with no lock, passes or exits 64 instead of 1.
test('a ledger with no Spec lock: line exits 1 and says to run record, an old Rules lock: line included', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, SPEC);
    for (const text of ['# Ledger\n', `# Ledger\nRules lock: ${'a'.repeat(64)} — R1 aaaaaaaa\n`, '# Ledger\nRules lock: none\n']) {
      writeFileSync(ledger, text);
      const result = run(dir, 'check', specPath, ledger);
      assert.equal(result.status, 1, `${JSON.stringify(text)}:\n${result.out}`);
      assert.match(result.stdout, /no Spec lock recorded/);
      assert.match(result.stdout, /^Record it at the part's dispatch: node .+ record /m, result.out);
    }
  });
});

// Breaks when: a call error is read as a verdict (0 or 1) instead of 64.
test('a missing argument, an unknown command, or an unreadable spec or ledger exits 64', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, SPEC);
    mkdirSync(join(dir, 'a-folder'));
    for (const args of [
      [],
      ['record'],
      ['record', specPath],
      ['check', specPath],
      ['lock', specPath, ledger],
      ['record', specPath, ledger, 'extra'],
      ['record', join(dir, 'missing.md'), ledger],
      ['check', specPath, join(dir, 'missing-ledger.md')],
      ['record', specPath, join(dir, 'a-folder')],
      ['record', join(dir, 'a-folder'), ledger],
    ]) {
      const result = run(dir, ...args);
      assert.equal(result.status, 64, `${args.join(' ')}: ${result.out}`);
      assert.match(result.stderr, /rules-lock/, 'the error line names the script');
    }
    assert.ok(!existsSync(ledger), 'no call that failed wrote a ledger');
  });
});

// Breaks when: --help keeps describing the rule reader, or loses the usage and the exit codes.
test('--help describes the spec lock, the Decision: by hash, and the exit codes', () => {
  scratch((dir) => {
    const result = run(dir, '--help');
    assert.equal(result.status, 0);
    assert.match(result.stdout, /usage: rules-lock\.mjs record <spec> <ledger>/);
    assert.match(result.stdout, /Spec lock: <sha256> <spec>/);
    assert.match(result.stdout, /Decision:/);
    assert.match(result.stdout, /exit 0 .*· 1 .*· 64 /);
    assert.doesNotMatch(result.stdout, /Rules lock|ignored:|R<n>|fence/);
    assert.ok(result.stdout.trim().split('\n').length <= 20, 'a few lines');
  });
});

// --- one lock per spec: the parts of a split feature share one ledger ---

// Two parts, each with its own spec, written and recorded in one scratch ledger.
function twoParts(dir) {
  const one = join(dir, 'feature-part-1.md');
  const two = join(dir, 'feature-part-2.md');
  const ledger = join(dir, '.vibeflow/loop/feature.md');
  mkdirSync(dirname(ledger), { recursive: true });
  writeFileSync(one, `${SPEC}Part 1.\n`);
  writeFileSync(two, `${SPEC}Part 2.\n`);
  return { one, two, ledger };
}

// Breaks when: the lock of one part's spec is read as the lock of another part's, so the second part of a split feature cannot record or check in the feature's ledger.
test('two parts lock their own specs in the same ledger, and an amendment of part 2 leaves the lock of part 1 alone', () => {
  scratch((dir) => {
    const { one, two, ledger } = twoParts(dir);
    const first = run(dir, 'record', one, ledger);
    assert.equal(first.status, 0, first.out);
    assert.equal(run(dir, 'check', one, ledger).status, 0);
    const second = run(dir, 'record', two, ledger);
    assert.equal(second.status, 0, `part 2 records in the ledger of part 1:\n${second.out}`);
    const lockOne = `Spec lock: ${sha(readFileSync(one, 'utf8'))} ${one}`;
    const lockTwo = `Spec lock: ${sha(readFileSync(two, 'utf8'))} ${two}`;
    assert.deepEqual(lockLines(ledger), [lockOne, lockTwo]);
    for (const spec of [one, two]) {
      const check = run(dir, 'check', spec, ledger);
      assert.equal(check.status, 0, `${spec}:\n${check.out}`);
      assert.match(check.stdout, /Spec lock holds/);
    }

    const amended = `${readFileSync(two, 'utf8')}An approved amendment.\n`;
    writeFileSync(two, amended);
    const refused = run(dir, 'check', two, ledger);
    assert.equal(refused.status, 1, `part 2 changed without a decision:\n${refused.out}`);
    assert.equal(run(dir, 'check', one, ledger).status, 0, 'part 1 still holds');
    appendFileSync(ledger, `Decision: amend part 2 — sha256 ${sha(amended)}\n`);
    assert.equal(run(dir, 'check', two, ledger).status, 0);
    const again = run(dir, 'record', two, ledger);
    assert.equal(again.status, 0, again.out);
    assert.deepEqual(lockLines(ledger), [lockOne, lockTwo, `Spec lock: ${sha(amended)} ${two}`]);
    assert.equal(run(dir, 'check', one, ledger).status, 0, 'the lock of part 1 is untouched');
    assert.equal(run(dir, 'check', two, ledger).status, 0);
  });
});

// Breaks when: a new path records while another locked spec changed or is gone without a decision, so a spec renamed, copied over or written under another path changes the agreement in silence.
test('record of a path with no lock refuses while another locked spec changed or is gone, naming it, its ledger line and both ways out', () => {
  for (const how of ['changed', 'gone']) {
    scratch((dir) => {
      const { one, two, ledger } = twoParts(dir);
      assert.equal(run(dir, 'record', one, ledger).status, 0);
      const locked = readFileSync(one, 'utf8');
      appendFileSync(ledger, 'A note between the locks.\n');
      if (how === 'changed') writeFileSync(one, `${locked}Changed in silence.\n`);
      else renameSync(one, join(dir, 'renamed.md'));
      const before = readFileSync(ledger, 'utf8');
      const result = run(dir, 'record', two, ledger);
      assert.equal(result.status, 1, `${how}:\n${result.out}`);
      assert.equal(readFileSync(ledger, 'utf8'), before, `${how}: the ledger is not written`);
      const text = result.stdout.replace(/\s+/g, ' ');
      assert.ok(text.includes(one), `${how}: names the spec that no longer holds`);
      assert.ok(text.includes('ledger line 1'), `${how}: names its lock's ledger line`);
      assert.ok(text.includes(sha(locked)), `${how}: names the locked hash`);
      assert.match(text, how === 'changed' ? /undo the change/i : /restore it/i, `${how}: way out 1`);
      assert.match(text, /`?Decision:`? line to the ledger/i, `${how}: way out 2`);
      if (how === 'changed') assert.ok(text.includes(sha(`${locked}Changed in silence.\n`)), 'names the current hash the decision cites');
      assert.ok(text.includes(`record ${two} ${ledger}`), `${how}: the record to run after it`);

      // The decision: the current hash of a changed spec, the locked hash of a spec that is gone.
      const cited = how === 'changed' ? sha(readFileSync(one, 'utf8')) : sha(locked);
      appendFileSync(ledger, `Decision: ${how} with the person's OK — sha256 ${cited}\n`);
      const accepted = run(dir, 'record', two, ledger);
      assert.equal(accepted.status, 0, `${how}, decided:\n${accepted.out}`);
    });
  }
});

// Breaks when: a Decision: from before the other spec's last lock, or one citing another hash, lets a new path record.
test('a Decision: before the other spec\'s last lock, or with another hash, does not let a new path record', () => {
  scratch((dir) => {
    const { one, two, ledger } = twoParts(dir);
    const changed = `${readFileSync(one, 'utf8')}Changed.\n`;
    appendFileSync(ledger, `Decision: early — sha256 ${sha(changed)}\n`);
    assert.equal(run(dir, 'record', one, ledger).status, 0);
    writeFileSync(one, changed);
    appendFileSync(ledger, `Decision: wrong hash — sha256 ${sha('something else')}\n`);
    appendFileSync(ledger, `  Decision: indented — sha256 ${sha(changed)}\n`);
    const result = run(dir, 'record', two, ledger);
    assert.equal(result.status, 1, result.out);
  });
});

// Breaks when: check of a path with no lock, in a ledger with other locks, passes, exits 64, or leaves out the locked paths or the record to run.
test('check of a path with no lock, in a ledger with other locks, exits 1, lists the locked paths and gives the record to run', () => {
  scratch((dir) => {
    const { one, two, ledger } = twoParts(dir);
    const three = join(dir, 'feature-part-3.md');
    writeFileSync(three, SPEC);
    assert.equal(run(dir, 'record', one, ledger).status, 0);
    assert.equal(run(dir, 'record', two, ledger).status, 0);
    const before = readFileSync(ledger, 'utf8');
    const result = run(dir, 'check', three, ledger);
    assert.equal(result.status, 1, result.out);
    assert.equal(readFileSync(ledger, 'utf8'), before, 'check never writes');
    const text = result.stdout.replace(/\s+/g, ' ');
    assert.ok(text.includes(`${one} (ledger line 1)`), `lists part 1 with its line:\n${result.out}`);
    assert.ok(text.includes(`${two} (ledger line 2)`), `lists part 2 with its line:\n${result.out}`);
    assert.match(result.stdout, new RegExp(`^Record it at the part's dispatch: node .+ record ${three} ${ledger}$`, 'm'), result.out);
  });
});

// Breaks when: a ledger with one spec gets other outputs or codes than before for that spec.
test('with one spec in the ledger, the outputs for that spec are as before', () => {
  scratch((dir) => {
    const { specPath, ledger } = locked(dir);
    const holds = run(dir, 'check', specPath, ledger);
    assert.equal(holds.stdout, `Spec lock holds: ${specPath} is as recorded (ledger line 1).\n`);
    const changed = `${SPEC}x`;
    writeFileSync(specPath, changed);
    const refused = run(dir, 'check', specPath, ledger);
    assert.equal(refused.status, 1);
    assert.equal(refused.stdout.split('\n')[0], `The spec ${specPath} changed after the lock (ledger line 1): recorded sha256 ${sha(SPEC)}, now ${sha(changed)}.`);
    rmSync(specPath);
    const gone = run(dir, 'check', specPath, ledger);
    assert.equal(gone.status, 1);
    assert.equal(gone.stdout, `The spec ${specPath} locked at ledger line 1 (sha256 ${sha(SPEC)}) is gone: restore it, or take its removal to the person.\n`);
  });
});

// --- generated sequences against a model of one lock per spec ---

// The model, written from the contract and not from the script: each path is held to its own last
// `Spec lock:` line; a path with no lock records only while every other locked spec still holds.
const DECIDED = (lines, hash, after) => lines.some((line, i) => i > after && line.startsWith('Decision:') && line.toLowerCase().includes(hash));

function modelStep(state, command, path) {
  if (state.ledger === null && command === 'check') return { status: 64 };
  const lines = state.ledger ?? [];
  const locks = [];
  lines.forEach((line, at) => {
    const lock = /^Spec lock: ([0-9a-f]{64}) (.+)$/.exec(line);
    if (lock) locks.push({ at, hash: lock[1], path: lock[2] });
  });
  const current = (p) => (state.files.has(p) ? sha(state.files.get(p)) : null);
  const append = () => ({ status: 0, ledger: [...lines, `Spec lock: ${current(path)} ${path}`] });
  const own = locks.filter((lock) => lock.path === path).at(-1);
  if (own) {
    const now = current(path);
    if (now === null) return { status: 1 };
    if (now === own.hash || DECIDED(lines, now, own.at)) return command === 'record' ? append() : { status: 0 };
    return { status: 1 };
  }
  if (command === 'check') return { status: 1 };
  if (!state.files.has(path)) return { status: 64 };
  const last = new Map();
  for (const lock of locks) last.set(lock.path, lock);
  const holds = [...last.values()].every((lock) => {
    const now = current(lock.path);
    return now === null ? DECIDED(lines, lock.hash, lock.at) : now === lock.hash || DECIDED(lines, now, lock.at);
  });
  return holds ? append() : { status: 1 };
}

// A fixed-seed generator (mulberry32), so every run draws the same sequences.
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const STEPS = ['record', 'check', 'edit', 'decide', 'delete', 'restore', 'rename'];
const SEQUENCES = 60;
const LENGTH = 10;

function sequences(seed) {
  const next = random(seed);
  const pick = (list) => list[Math.floor(next() * list.length)];
  return Array.from({ length: SEQUENCES }, () => Array.from({ length: LENGTH }, (_, i) => ({
    // The first steps lean on record, so most sequences hold locks for the later steps to test.
    step: i < 3 && next() < 0.6 ? 'record' : pick(STEPS),
    spec: pick([0, 1, 2]),
    other: pick([0, 1, 2]),
  })));
}

// Runs every sequence against the script at `scriptPath` and against the model; returns the first
// disagreement, or null, and counts what the sequences exercised.
function compare(scriptPath, seed) {
  const seen = { recordedSecondPath: 0, refusedNewPath: 0, acceptedByDecision: 0, steps: 0 };
  for (const [n, sequence] of sequences(seed).entries()) {
    const found = scratch((dir) => {
      const paths = [0, 1, 2].map((i) => join(dir, `feature-part-${i + 1}.md`));
      const ledger = join(dir, 'feature.md');
      const state = { ledger: null, files: new Map() };
      const original = (i) => `# Spec: part ${i + 1}\n\n1. Check ${i + 1}.\n`;
      paths.forEach((p, i) => {
        writeFileSync(p, original(i));
        state.files.set(p, original(i));
      });
      const deleted = new Map();
      const log = [];
      for (const { step, spec, other } of sequence) {
        const p = paths[spec];
        log.push(`${step} ${spec + 1}${step === 'rename' ? ` onto ${other + 1}` : ''}`);
        seen.steps += 1;
        if (step === 'record' || step === 'check') {
          const expected = modelStep(state, step, p);
          const actual = spawnSync(process.execPath, [scriptPath, step, p, ledger], { env: hermeticEnv(dir), encoding: 'utf8', timeout: 20_000 });
          const ledgerNow = existsSync(ledger) ? readFileSync(ledger, 'utf8').split('\n').slice(0, -1) : null;
          const ledgerExpected = expected.ledger ?? state.ledger;
          if (actual.status !== expected.status || JSON.stringify(ledgerNow) !== JSON.stringify(ledgerExpected)) {
            return `sequence ${n}: ${log.join(', ')}: the script exited ${actual.status}, the model ${expected.status}\n${actual.stdout}${actual.stderr}`;
          }
          if (step === 'record' && expected.status === 0) {
            const lockedPaths = new Set((state.ledger ?? []).filter((line) => line.startsWith('Spec lock:')).map((line) => line.split(' ').slice(3).join(' ')));
            if (lockedPaths.size > 0 && !lockedPaths.has(p)) seen.recordedSecondPath += 1;
            if ((state.ledger ?? []).some((line) => line.startsWith('Decision:'))) seen.acceptedByDecision += 1;
          }
          if (step === 'record' && expected.status === 1 && !(state.ledger ?? []).some((line) => line.endsWith(` ${p}`) && line.startsWith('Spec lock:'))) seen.refusedNewPath += 1;
          if (expected.ledger) state.ledger = expected.ledger;
        } else if (step === 'edit' && state.files.has(p)) {
          const text = `${state.files.get(p)}Edit ${seen.steps}.\n`;
          writeFileSync(p, text);
          state.files.set(p, text);
        } else if (step === 'decide') {
          const lock = (state.ledger ?? []).filter((line) => line.startsWith('Spec lock:') && line.endsWith(` ${p}`)).at(-1);
          const hash = state.files.has(p) ? sha(state.files.get(p)) : lock?.split(' ')[2];
          if (hash) {
            const line = `Decision: accept ${spec + 1} with the person's OK — sha256 ${hash}`;
            appendFileSync(ledger, `${line}\n`);
            state.ledger = [...(state.ledger ?? []), line];
          }
        } else if (step === 'delete' && state.files.has(p)) {
          deleted.set(p, state.files.get(p));
          rmSync(p);
          state.files.delete(p);
        } else if (step === 'restore' && !state.files.has(p)) {
          const text = deleted.get(p) ?? original(spec);
          writeFileSync(p, text);
          state.files.set(p, text);
        } else if (step === 'rename' && state.files.has(p) && spec !== other) {
          const q = paths[other];
          renameSync(p, q);
          state.files.set(q, state.files.get(p));
          state.files.delete(p);
          deleted.set(p, state.files.get(q));
        }
      }
      return null;
    });
    if (found) return { found, seen };
  }
  return { found: null, seen };
}

const SEED = 0x5eed1;
const SCRIPT_PATH = join(SCRIPTS_DIR, SCRIPT);

// Breaks when: the script parts from the model on any generated sequence of record, check, edit, decide, delete, restore and rename over three specs in one ledger.
test('generated sequences over three specs in one ledger: the script agrees with the model of one lock per spec', () => {
  const { found, seen } = compare(SCRIPT_PATH, SEED);
  assert.equal(found, null, found ?? '');
  assert.equal(seen.steps, SEQUENCES * LENGTH);
  assert.ok(seen.recordedSecondPath >= 10, `the sequences record a second path in a ledger with locks: ${JSON.stringify(seen)}`);
  assert.ok(seen.refusedNewPath >= 5, `the sequences refuse a new path: ${JSON.stringify(seen)}`);
  assert.ok(seen.acceptedByDecision >= 5, `the sequences record after a Decision: ${JSON.stringify(seen)}`);
});

// Breaks when: the comparison stops catching the old rule, the last lock of any path.
test('sabotage: the script with the old rule, the last lock of any path, parts from the model', () => {
  scratch((dir) => {
    const source = readFileSync(SCRIPT_PATH, 'utf8');
    const ownLock = /^\s*const own = locks\.filter\(\(lock\) => lock\.path === specPath\)\.at\(-1\);$/m;
    assert.match(source, ownLock, 'the script reads the last lock of the spec\'s own path in one line');
    const sabotaged = join(dir, 'rules-lock-old-rule.mjs');
    writeFileSync(sabotaged, source.replace(ownLock, '  const own = locks.at(-1);'));
    const { found } = compare(sabotaged, SEED);
    assert.ok(found, 'the old rule must part from the model on some sequence');
  });
});

// --- where the loop reads the lock ---

const LOOP = join(dirname(fileURLToPath(import.meta.url)), '../plugins/vibeflow/skills/implement/loop');
const flat = (text) => text.replace(/\s+/g, ' ');

// Breaks when: the orchestrator stops recording the lock at dispatch or checking it at the outside check, or sends the decision anywhere but the ledger.
test('the orchestrator records the lock at dispatch, checks it at every outside check, and the Decision: cites the new hash in the ledger', () => {
  const text = readFileSync(join(LOOP, 'orchestrator.md'), 'utf8');
  const dispatch = /^6\. Record the part's base.*$/m.exec(text)?.[0] ?? '';
  assert.match(dispatch, /`scripts\/rules-lock\.mjs record <spec> <ledger>`/, 'record at dispatch, in the step that records the base');
  assert.match(dispatch, /whole spec/, 'the lock freezes the whole spec');
  const outside = flat(text.slice(text.indexOf('## Outside check'), text.indexOf('## Round commits')));
  assert.match(outside, /`scripts\/rules-lock\.mjs check <spec> <ledger>`/, 'check at the outside check');
  assert.match(outside, /Exit 1 stops the round/, 'exit 1 stops the round');
  assert.match(outside, /`Decision:` line in the ledger that cites the spec's new hash/, 'the way out is a Decision: in the ledger with the new hash');
  assert.match(outside, /right after that `Decision:` line, run `scripts\/rules-lock\.mjs record <spec> <ledger>` again/, 'record again after the Decision:');
  assert.doesNotMatch(outside, /cites `Rules:`/, 'no decision by rule id');
});

// Breaks when: a spec amendment in the fix loop stops writing its Decision: with the new hash in the ledger and recording again.
test('a spec amendment in the fix loop writes the Decision: with the new hash in the ledger and records again', () => {
  const text = flat(readFileSync(join(LOOP, 'orchestrator.md'), 'utf8'));
  const step = /1\. Route each finding\..*?(?= 2\. Write the fix briefing)/.exec(text)?.[0] ?? '';
  assert.ok(step, 'orchestrator.md has the Fix loop step 1');
  assert.match(step, /`Decision:` line in the ledger that cites the spec's new hash/);
  assert.match(step, /then runs `scripts\/rules-lock\.mjs record <spec> <ledger>` again/);
  assert.doesNotMatch(step, /cites `Rules:`/);
});

// Breaks when: the README row or detail keeps the rule reader or loses the Decision: by hash.
test('the README describes the spec lock and the Decision: by hash, in the rules-lock row and in detail', () => {
  const text = flat(readFileSync(join(LOOP, 'README.md'), 'utf8'));
  const row = text.split('|').map((cell) => cell.trim());
  const at = row.findIndex((cell) => cell.startsWith('`rules-lock.mjs record'));
  assert.ok(at !== -1, 'the README has the rules-lock row');
  assert.match(row[at + 2], /`Spec lock:`/);
  assert.match(row[at + 2], /`Decision:`/);
  const detail = /`rules-lock\.mjs` in detail:.*?(?= `[a-z-]+\.mjs` in detail:)/.exec(text)?.[0] ?? '';
  assert.ok(detail, 'the README has the rules-lock detail');
  assert.match(detail, /whole spec/, 'the whole spec is frozen');
  assert.match(detail, /new hash/, 'the decision cites the new hash');
  assert.doesNotMatch(detail, /Rules lock|ignored:|code fence/, 'no rule reader left');
});

// Breaks when: the help, the README or the orchestrator stops saying that each part of a split feature locks its own spec in the same ledger.
test('the help, the README and the orchestrator say each part locks its own spec in the same ledger', () => {
  const PER_SPEC = /each part locks its own spec in the same ledger/i;
  scratch((dir) => assert.match(flat(run(dir, '--help').stdout), PER_SPEC, '--help'));
  const readme = flat(readFileSync(join(LOOP, 'README.md'), 'utf8'));
  const row = readme.split('|').map((cell) => cell.trim());
  const at = row.findIndex((cell) => cell.startsWith('`rules-lock.mjs record'));
  assert.match(`${row[at + 1]} ${row[at + 2]}`, PER_SPEC, 'the README row');
  const detail = /`rules-lock\.mjs` in detail:.*?(?= `[a-z-]+\.mjs` in detail:)/.exec(readme)?.[0] ?? '';
  assert.match(detail, PER_SPEC, 'the README detail');
  assert.match(detail, /last `Spec lock:` line for that path/, 'the README detail reads the lock of the path');
  const orchestrator = readFileSync(join(LOOP, 'orchestrator.md'), 'utf8');
  const dispatch = /^6\. Record the part's base.*$/m.exec(orchestrator)?.[0] ?? '';
  assert.match(dispatch, PER_SPEC, 'the dispatch step');
  const fix = /1\. Route each finding\..*?(?= 2\. Write the fix briefing)/.exec(flat(orchestrator))?.[0] ?? '';
  assert.match(fix, /the lock of that part's spec/, 'the amendment records again the lock of its own part');
});

// Breaks when: the PR body loses its Rules table, its source or its empty state.
test('the PR body has a Rules section read from each part\'s last report, in a table, and says when the spec has none', () => {
  const raw = readFileSync(join(LOOP, 'pr-body.md'), 'utf8');
  const template = /```markdown\n([\s\S]*?)\n```/.exec(raw)?.[1] ?? '';
  const section = template.split(/\n(?=## )/).find((part) => part.startsWith('## Rules\n')) ?? '';
  assert.ok(section, 'pr-body.md has "## Rules"');
  assert.match(section, /<!-- from: [^>]*### Rules[^>]*-->/, 'it names its source, the ### Rules section of the reports');
  assert.ok(section.includes('| Rule | Test | Sabotage case | Mutants killed | Mutants survived |'), 'the table header');
  assert.ok(section.includes('mutants: not run (<why>)'), 'the not-run line copied as it is');
  assert.match(section, /property \(written before `Rules:`, no id\)/, 'the old property line copied as it is');
  assert.match(section, /^- <part>\.R<n> — <test> — sabotage case: <case \| missing \| n\/a \(example tests\)> — mutants: not run \(<why>\)$/m, 'the not-run line carries the part and the sabotage status');
  assert.match(section, /^- <part>\.property \(written before `Rules:`, no id\) — <test> — checked as a DoD criterion$/m, 'the old property line carries the part');
  assert.match(section, /<!-- from: [^>]*copied below the table as they are, each led by its part[^>]*-->/, 'the source comment says the part leads them');
  assert.ok(section.includes('The spec has no rules.'), 'the empty state');
  const at = (heading) => template.indexOf(`\n## ${heading}\n`);
  assert.ok(at('Findings') < at('Rules') && at('Rules') < at('Sabotage'), 'between Findings and Sabotage, as in the report');
});
