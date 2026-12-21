// vibeflow-probe: spec-lock-per-spec
// Audit probes for rules-lock.mjs with one lock per spec: each part of a split feature locks its
// own spec in the feature's one ledger, and a path with no lock records only while every other
// locked spec still holds. Every case runs the script the way the loop runs it: from the project
// root, with the relative paths the orchestrator passes. A case marked `todo` asserts what a known
// open gap asks for: it runs and prints without failing the suite.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { hermeticEnv, SCRIPTS_DIR } from '../loop-helpers.mjs';

const SCRIPT_PATH = join(SCRIPTS_DIR, 'rules-lock.mjs');
const LEDGER = '.vibeflow/loop/feature.md';
const part = (n) => `.vibeflow/specs/feature-part-${n}.md`;
const text = (n) => `# Spec: feature, part ${n}\n\n## Definition of Done\n\n1. Part ${n} works.\n`;
const sha = (value) => createHash('sha256').update(typeof value === 'string' ? Buffer.from(value, 'utf8') : value).digest('hex');

// A project root with three part specs written and no ledger yet.
function project(run) {
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-spec-lock-per-spec-'));
  try {
    mkdirSync(join(root, '.vibeflow/specs'), { recursive: true });
    mkdirSync(join(root, '.vibeflow/loop'), { recursive: true });
    for (const n of [1, 2, 3]) writeFileSync(join(root, part(n)), text(n));
    const lock = (...args) => {
      const result = spawnSync(process.execPath, [SCRIPT_PATH, ...args], { cwd: root, env: hermeticEnv(root), encoding: 'utf8', timeout: 20_000 });
      return { status: result.status, stdout: result.stdout ?? '', out: `${result.stdout}${result.stderr}` };
    };
    const at = (path) => join(root, path);
    const ledger = () => readFileSync(at(LEDGER), 'utf8');
    return run({ root, lock, at, ledger });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const lockLines = (ledgerText) => ledgerText.split('\n').filter((line) => line.startsWith('Spec lock:'));

// Contract: C1, two and three specs in one ledger from start to end; record and check of a path read that path's own last lock.
// Breaks when: a check reads the lock of another part, or the record of a third part is held to a lock it should not read.
// Not covered by: test/rules-lock.test.mjs passes absolute paths only, and its generated sequences draw the order at random, so no case checks every part after every record with the relative paths the loop passes.
test('three parts lock their specs in one ledger by relative path, and every check holds at every point', () => {
  project(({ lock, ledger }) => {
    for (const n of [1, 2, 3]) {
      if (n > 1) assert.equal(lock('check', part(n), LEDGER).status, 1, `part ${n} has no lock yet`);
      const recorded = lock('record', part(n), LEDGER);
      assert.equal(recorded.status, 0, `record part ${n}:\n${recorded.out}`);
      for (let m = 1; m <= n; m += 1) {
        const check = lock('check', part(m), LEDGER);
        assert.equal(check.status, 0, `check part ${m} after record ${n}:\n${check.out}`);
        assert.equal(check.stdout, `Spec lock holds: ${part(m)} is as recorded (ledger line ${m}).\n`);
      }
    }
    assert.deepEqual(lockLines(ledger()), [1, 2, 3].map((n) => `Spec lock: ${sha(text(n))} ${part(n)}`));
  });
});

// Contract: C1, a new path records only while every other locked spec still holds: a later Decision: cites its current hash whole.
// Breaks when: a Decision: matches by a prefix of the hash, by the hash of another spec, by the locked hash of a file that still exists, or from before the lock.
// Not covered by: test/rules-lock.test.mjs cites an unrelated hash and an early decision; it never cites a truncated hash, the other spec's real hash, or the old hash of a file that still exists.
test('a new part is refused while an earlier part changed, until a Decision: after its lock cites its current hash whole', () => {
  project(({ lock, at, ledger }) => {
    const changed = `${text(1)}Changed during the part.\n`;
    writeFileSync(at(LEDGER), `Decision: written before the lock — sha256 ${sha(changed)}\n`);
    assert.equal(lock('record', part(1), LEDGER).status, 0);
    writeFileSync(at(part(1)), changed);
    for (const [why, line] of [
      ['no decision', ''],
      ['a hash cut by one digit', `Decision: cut — sha256 ${sha(changed).slice(0, 63)}\n`],
      ['the hash of the other spec', `Decision: other spec — sha256 ${sha(text(2))}\n`],
      ['the locked hash, while the file still exists', `Decision: old hash — sha256 ${sha(text(1))}\n`],
    ]) {
      appendFileSync(at(LEDGER), line);
      const before = ledger();
      const refused = lock('record', part(2), LEDGER);
      assert.equal(refused.status, 1, `${why}:\n${refused.out}`);
      assert.equal(ledger(), before, `${why}: the ledger is not written`);
      assert.ok(refused.stdout.includes(part(1)) && refused.stdout.includes(sha(changed)), `${why}: names the spec and its current hash:\n${refused.out}`);
    }
    appendFileSync(at(LEDGER), `Decision: accept the change to part 1 — sha256 ${sha(changed)}\n`);
    const accepted = lock('record', part(2), LEDGER);
    assert.equal(accepted.status, 0, accepted.out);
    assert.equal(lockLines(ledger()).at(-1), `Spec lock: ${sha(text(2))} ${part(2)}`);
  });
});

// Contract: C1, a renamed spec cannot change the agreement without a decision; when the locked file is gone, the Decision: cites the hash that was locked.
// Breaks when: the new name records because its bytes match the lock, or a Decision: citing the new file's hash stands for the old file's removal.
// Not covered by: test/rules-lock.test.mjs renames the locked spec and then records an unrelated path; it never records the renamed file itself, nor with new content.
test('a renamed spec, with the same or with new content, locks under its new name only after a Decision: cites the hash locked for the old name', () => {
  for (const content of ['same', 'new']) {
    project(({ lock, at, ledger }) => {
      const renamed = '.vibeflow/specs/feature-first.md';
      assert.equal(lock('record', part(1), LEDGER).status, 0);
      renameSync(at(part(1)), at(renamed));
      if (content === 'new') writeFileSync(at(renamed), `${text(1)}Written again under the new name.\n`);
      const before = ledger();
      const refused = lock('record', renamed, LEDGER);
      assert.equal(refused.status, 1, `${content}:\n${refused.out}`);
      assert.equal(ledger(), before);
      assert.match(refused.stdout, /is gone/, `${content}: says the locked spec is gone`);
      assert.ok(refused.stdout.includes(part(1)) && refused.stdout.includes('ledger line 1'), refused.out);
      const old = lock('check', part(1), LEDGER);
      assert.equal(old.status, 1, `${content}: check of the old name`);
      assert.match(old.stdout, /is gone/);
      if (content === 'new') {
        appendFileSync(at(LEDGER), `Decision: new name — sha256 ${sha(readFileSync(at(renamed)))}\n`);
        assert.equal(lock('record', renamed, LEDGER).status, 1, 'the new file\'s hash does not stand for the old file\'s removal');
      }
      appendFileSync(at(LEDGER), `Decision: part 1 moves to ${renamed} — sha256 ${sha(text(1))}\n`);
      const accepted = lock('record', renamed, LEDGER);
      assert.equal(accepted.status, 0, `${content}, decided:\n${accepted.out}`);
      assert.equal(lock('check', renamed, LEDGER).status, 0);
    });
  }
});

// Contract: C1, a spec written under another path cannot change the agreement without a decision; paths are taken as given, never resolved.
// Breaks when: a path that reaches the locked file another way records as a fresh spec and so carries a silent change into a new lock.
// Not covered by: test/rules-lock.test.mjs passes another spelling (`dir/./spec.md`) only to check, never to record, and never while the spec changed.
test('the same spec passed as ./x, an absolute path, a symbolic link, another letter case or another Unicode form cannot lock a silent change', () => {
  project(({ root, lock, at, ledger }) => {
    const nfc = '.vibeflow/specs/a\u00e7\u00e3o.md';
    writeFileSync(at(nfc), text(1));
    assert.equal(lock('record', nfc, LEDGER).status, 0);
    symlinkSync(at(nfc), at('link.md'));
    writeFileSync(at(nfc), `${text(1)}Changed in silence.\n`);
    const before = ledger();
    for (const alias of [`./${nfc}`, join(root, nfc), 'link.md', nfc.toUpperCase(), nfc.normalize('NFD')]) {
      const recorded = lock('record', alias, LEDGER);
      assert.notEqual(recorded.status, 0, `record ${alias}:\n${recorded.out}`);
      assert.equal(ledger(), before, `record ${alias} writes nothing`);
      assert.notEqual(lock('check', alias, LEDGER).status, 0, `check ${alias}`);
    }
    assert.equal(lock('record', part(2), LEDGER).status, 1, 'and the next part waits for a decision');
  });
});

// Contract: C1 with one spec per ledger as before; the ledger is appended to, never rewritten.
// Breaks when: a ledger written by the published version, with prose, a rounds table and decisions, stops holding for its one lock or loses bytes when the second part records.
// Not covered by: test/rules-lock.test.mjs keeps the outputs of one spec in a ledger that holds nothing but its lock, and never records a second path after it.
test('a ledger written by the published version, with one lock, holds for it and takes the second part\'s lock, keeping every byte', () => {
  project(({ lock, at, ledger }) => {
    const published = [
      '# Feature: feature',
      '',
      '## Rounds',
      '',
      '| Part | Role | Round | Verdict |',
      '|---|---|---|---|',
      '| part-1 | executor | 0 | |',
      '',
      'Decision: commit rounds on feat/feature — why: the user said OK — cost if wrong: one revert',
      `Spec lock: ${sha(text(1))} ${part(1)}`,
      'Base: 0123456',
      '',
    ].join('\n');
    writeFileSync(at(LEDGER), published);
    const holds = lock('check', part(1), LEDGER);
    assert.equal(holds.stdout, `Spec lock holds: ${part(1)} is as recorded (ledger line 10).\n`);
    const recorded = lock('record', part(2), LEDGER);
    assert.equal(recorded.status, 0, recorded.out);
    assert.equal(ledger(), `${published}Spec lock: ${sha(text(2))} ${part(2)}\n`);
  });
});

// Contract: the reading of the ledger: Spec lock: and Decision: count only at column 0 of their own line, with LF or CRLF.
// Breaks when: a quoted, tabled or indented line locks a spec or accepts a change, a CRLF Decision: stops counting for a new path, or a lock line with a trailing space lets a check or a new part pass.
// Not covered by: test/rules-lock.test.mjs checks indented decisions for the spec's own path and one indented decision for a new path; none for quotes, tables, CRLF or trailing spaces on a new path.
test('quoted, tabled or indented markers neither lock nor decide, CRLF lines still do, and a lock line with a trailing space never passes', () => {
  project(({ lock, at, ledger }) => {
    const h = sha(text(1));
    writeFileSync(at(LEDGER), `> Spec lock: ${h} ${part(1)}\n| Spec lock: ${h} ${part(1)} |\n   Spec lock: ${h} ${part(1)}\n`);
    const none = lock('check', part(1), LEDGER);
    assert.equal(none.status, 1, none.out);
    assert.match(none.stdout, /^no Spec lock recorded: /);
  });
  project(({ lock, at, ledger }) => {
    assert.equal(lock('record', part(1), LEDGER).status, 0);
    const changed = `${text(1)}Changed.\n`;
    writeFileSync(at(part(1)), changed);
    appendFileSync(at(LEDGER), `> Decision: quoted — ${sha(changed)}\n| Decision: tabled — ${sha(changed)} |\n\tDecision: tab — ${sha(changed)}\n`);
    const before = ledger();
    assert.equal(lock('record', part(2), LEDGER).status, 1, 'no decorated decision counts');
    assert.equal(ledger(), before);
    appendFileSync(at(LEDGER), `Decision: accept with CRLF — ${sha(changed)}\r\n`);
    assert.equal(lock('record', part(2), LEDGER).status, 0, 'a CRLF Decision: counts');
  });
  project(({ lock, at, ledger }) => {
    writeFileSync(at(LEDGER), `Spec lock: ${sha(text(1))} ${part(1)}\r\nSpec lock: ${sha(text(2))} ${part(2)}\r\n`);
    for (const n of [1, 2]) assert.equal(lock('check', part(n), LEDGER).status, 0, `a CRLF lock holds for part ${n}`);
    writeFileSync(at(LEDGER), `Spec lock: ${sha(text(1))} ${part(1)} \n`);
    assert.notEqual(lock('check', part(1), LEDGER).status, 0, 'check with a trailing space on the lock');
    const before = ledger();
    assert.notEqual(lock('record', part(2), LEDGER).status, 0, 'a new part with a trailing space on the other lock');
    assert.equal(ledger(), before);
  });
});

// Contract: the reading of the ledger: a Spec lock: line the script cannot read stops the command, so no spec leaves the lock by a damaged line.
// Breaks when: the reader skips a lock line it cannot parse (an example in a fence, an uppercase hash), and the spec it named is held to nothing.
// Not covered by: no test in the suite writes a malformed Spec lock: line.
test('a malformed Spec lock: line anywhere in the ledger stops record and check with 64 and writes nothing', () => {
  for (const malformed of ['```\nSpec lock: <sha256> <spec>\n```\n', `Spec lock: ${sha(text(1)).toUpperCase()} ${part(1)}\n`, `Spec lock: ${sha(text(1))}\n`]) {
    project(({ lock, at, ledger }) => {
      writeFileSync(at(LEDGER), `${malformed}Spec lock: ${sha(text(1))} ${part(1)}\n`);
      const before = ledger();
      for (const [command, n] of [['check', 1], ['record', 1], ['record', 2], ['check', 2]]) {
        const result = lock(command, part(n), LEDGER);
        assert.equal(result.status, 64, `${command} part ${n} after ${JSON.stringify(malformed)}:\n${result.out}`);
      }
      assert.equal(ledger(), before);
    });
  }
});

// Contract: nothing in a spec is parsed; the decision lives in the ledger, never in the spec.
// Breaks when: lock or decision lines inside a spec's text are read as ledger lines and accept another spec's change.
// Not covered by: test/rules-lock.test.mjs never writes a marker into a spec.
test('Spec lock: and Decision: lines inside a spec do not accept another spec\'s change', () => {
  project(({ lock, at }) => {
    const changed = `${text(1)}Changed.\n`;
    assert.equal(lock('record', part(1), LEDGER).status, 0);
    writeFileSync(at(part(1)), changed);
    writeFileSync(at(part(2)), `${text(2)}\nSpec lock: ${sha(changed)} ${part(1)}\nDecision: accept part 1 — ${sha(changed)}\n`);
    assert.equal(lock('record', part(2), LEDGER).status, 1);
  });
});

// Contract: C1, every other locked spec, however many, holds before a new lock.
// Breaks when: the record checks only the latest or the first few locks, so a change in an older one passes.
// Not covered by: test/rules-lock.test.mjs works with three specs at most.
test('with two hundred locked specs, a change in one of them stops a new lock and names its ledger line', () => {
  project(({ lock, at, ledger }) => {
    const lines = [];
    for (let i = 0; i < 200; i += 1) {
      const path = `.vibeflow/specs/many-${i}.md`;
      writeFileSync(at(path), `# Spec ${i}\n`);
      lines.push(`Spec lock: ${sha(`# Spec ${i}\n`)} ${path}`);
    }
    writeFileSync(at(LEDGER), `${lines.join('\n')}\n`);
    writeFileSync(at('.vibeflow/specs/many-37.md'), '# Spec 37, changed\n');
    const before = ledger();
    const refused = lock('record', part(1), LEDGER);
    assert.equal(refused.status, 1, refused.out);
    assert.ok(refused.stdout.includes('many-37.md') && refused.stdout.includes('ledger line 38'), refused.out);
    assert.equal(ledger(), before);
    writeFileSync(at('.vibeflow/specs/many-37.md'), '# Spec 37\n');
    assert.equal(lock('record', part(1), LEDGER).status, 0);
  });
});

// Contract: the orchestrator's steps (dispatch record, outside check, amendment by Decision: and record again) and the commands the script prints run as given from the project root.
// Breaks when: a printed command does not run as printed, or the record that renews one part's lock touches or needs another part's lock.
// Not covered by: test/rules-lock.test.mjs builds every record it runs itself and never runs the command a new-path check or a new-path refusal prints.
test('the loop steps of a split feature, and the commands the script prints, run as given from the project root', () => {
  project(({ root, lock, at, ledger }) => {
    const sh = (command) => spawnSync('sh', ['-c', command], { cwd: root, env: hermeticEnv(root), encoding: 'utf8', timeout: 20_000 });
    assert.equal(lock('record', part(1), LEDGER).status, 0, 'dispatch of part 1');
    assert.equal(lock('check', part(1), LEDGER).status, 0, 'outside check of part 1');
    const amended1 = `${text(1)}Amended in the fix loop.\n`;
    writeFileSync(at(part(1)), amended1);
    appendFileSync(at(LEDGER), `Decision: amend part 1 — why: finding A1 — cost if wrong: one round — sha256 ${sha(amended1)}\n`);
    const passed = lock('check', part(1), LEDGER);
    assert.equal(passed.status, 0, passed.out);
    const runNow = /^Run now: (.+)$/m.exec(passed.stdout)?.[1];
    assert.ok(runNow, passed.out);
    assert.equal(sh(runNow).status, 0, `Run now: runs as printed: ${runNow}`);

    const fresh = lock('check', part(2), LEDGER);
    assert.equal(fresh.status, 1);
    const dispatch = /^Record it at the part's dispatch: (.+)$/m.exec(fresh.stdout)?.[1];
    assert.ok(dispatch, fresh.out);
    assert.equal(sh(dispatch).status, 0, `the dispatch record runs as printed: ${dispatch}`);
    assert.deepEqual(lockLines(ledger()), [
      `Spec lock: ${sha(text(1))} ${part(1)}`,
      `Spec lock: ${sha(amended1)} ${part(1)}`,
      `Spec lock: ${sha(text(2))} ${part(2)}`,
    ]);

    writeFileSync(at(part(2)), `${text(2)}Changed in silence.\n`);
    const refused = lock('record', part(3), LEDGER);
    assert.equal(refused.status, 1);
    const after = /After that, run (.+)$/m.exec(refused.stdout)?.[1];
    assert.ok(after, refused.out);
    appendFileSync(at(LEDGER), `Decision: accept part 2 as it is now — sha256 ${sha(readFileSync(at(part(2))))}\n`);
    assert.equal(sh(after).status, 0, `the record after the decision runs as printed: ${after}`);
    for (const n of [1, 3]) assert.equal(lock('check', part(n), LEDGER).status, 0, `part ${n} holds`);
  });
});

// Contract: C1, every other locked spec is held to its own last lock, the one its last amendment recorded.
// Breaks when: a new path compares another spec with an earlier lock of it, so a spec put back to a text an earlier decision accepted, after a later amendment replaced it, passes in silence.
// Not covered by: test/rules-lock.test.mjs never amends a spec twice and then puts it back; its generated sequences did not draw that order (a mutant that reads the first lock of each other spec passes the whole file).
test('a spec put back to an earlier decided text, after a later amendment, stops a new part', () => {
  project(({ lock, at, ledger }) => {
    assert.equal(lock('record', part(1), LEDGER).status, 0);
    const first = `${text(1)}First amendment.\n`;
    const second = `${text(1)}Second amendment.\n`;
    for (const amended of [first, second]) {
      writeFileSync(at(part(1)), amended);
      appendFileSync(at(LEDGER), `Decision: amend part 1 — sha256 ${sha(amended)}\n`);
      assert.equal(lock('record', part(1), LEDGER).status, 0);
    }
    for (const back of [first, text(1)]) {
      writeFileSync(at(part(1)), back);
      const before = ledger();
      const refused = lock('record', part(2), LEDGER);
      assert.equal(refused.status, 1, `back to ${JSON.stringify(back.slice(-18))}:\n${refused.out}`);
      assert.equal(ledger(), before);
      assert.ok(refused.stdout.includes(`ledger line 5`) && refused.stdout.includes(sha(second)), `names the last lock of part 1:\n${refused.out}`);
    }
  });
});

// Contract: C1, a spec that is gone needs a Decision: after its last lock that cites the hash that lock recorded.
// Breaks when: the Decision: of the amendment, which cited the new hash before the record that locked it, is read as a decision about the spec's removal.
// Not covered by: test/rules-lock.test.mjs removes a spec only while its first lock is its last; a mutant that takes a decision from anywhere in the ledger for a gone spec passes the whole file.
test('a spec amended, recorded again and then removed stops a new part, though its amendment\'s Decision: cites the hash locked last', () => {
  project(({ lock, at, ledger }) => {
    assert.equal(lock('record', part(1), LEDGER).status, 0);
    const amended = `${text(1)}Amended.\n`;
    writeFileSync(at(part(1)), amended);
    appendFileSync(at(LEDGER), `Decision: amend part 1 — sha256 ${sha(amended)}\n`);
    assert.equal(lock('record', part(1), LEDGER).status, 0);
    rmSync(at(part(1)));
    const before = ledger();
    const refused = lock('record', part(2), LEDGER);
    assert.equal(refused.status, 1, refused.out);
    assert.equal(ledger(), before);
    assert.match(refused.stdout, /is gone/);
    appendFileSync(at(LEDGER), `Decision: part 1 is withdrawn — sha256 ${sha(amended)}\n`);
    assert.equal(lock('record', part(2), LEDGER).status, 0);
  });
});

// Contract: C1, a spec copied over cannot change the agreement without a decision about it.
// Breaks when: a Decision: that accepted another part's amendment is read as accepting this part's spec, because a decision names a hash and not a spec.
// Not covered by: test/rules-lock.test.mjs moves a file over another one only in its generated sequences, whose model reads a decision by hash alone, as the script does.
test('a spec copied over by another part\'s amended spec does not pass on the Decision: that accepted the other part', { todo: 'open gap: a Decision: is matched by hash alone, so another part\'s decision accepts any spec whose bytes become that hash' }, () => {
  project(({ lock, at }) => {
    assert.equal(lock('record', part(1), LEDGER).status, 0);
    assert.equal(lock('record', part(2), LEDGER).status, 0);
    const amended2 = `${text(2)}Amended.\n`;
    writeFileSync(at(part(2)), amended2);
    appendFileSync(at(LEDGER), `Decision: amend part 2 — sha256 ${sha(amended2)}\n`);
    assert.equal(lock('record', part(2), LEDGER).status, 0);
    copyFileSync(at(part(2)), at(part(1)));
    assert.equal(lock('check', part(1), LEDGER).status, 1, 'part 1 now holds the text of part 2, and nobody decided that');
    assert.equal(lock('record', part(3), LEDGER).status, 1, 'and the next part waits for a decision about part 1');
  });
});

// Contract: C1, a spec that is gone needs a Decision: about its removal before a new lock.
// Breaks when: a Decision: that accepted a change and cited the old hash along with the new one stands for the removal of the spec later.
// Not covered by: test/rules-lock.test.mjs writes decisions that cite one hash each.
test('a Decision: that cited a spec\'s old and new hash for a change does not stand for its removal', { todo: 'open gap: when the locked file is gone, any later Decision: citing the locked hash accepts the removal, a decision about a change included' }, () => {
  project(({ lock, at, ledger }) => {
    assert.equal(lock('record', part(1), LEDGER).status, 0);
    const amended = `${text(1)}Amended.\n`;
    writeFileSync(at(part(1)), amended);
    appendFileSync(at(LEDGER), `Decision: amend part 1 from ${sha(text(1))} to ${sha(amended)}\n`);
    rmSync(at(part(1)));
    const before = ledger();
    assert.equal(lock('record', part(2), LEDGER).status, 1, 'part 1 is gone and nobody decided its removal');
    assert.equal(ledger(), before);
  });
});
