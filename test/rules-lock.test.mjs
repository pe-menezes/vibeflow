// rules-lock.mjs, the lock on a spec during a part: `record` appends to the loop ledger a
// `Spec lock: <sha256> <spec>` line with the hash of the spec's bytes; `check` compares the spec
// with the last one, and a change passes only under a later `Decision:` line that cites the new hash.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
