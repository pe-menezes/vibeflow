// vibeflow-probe: oracle-laws-3a
// Behavior probes from the independent audit of oracle-laws part 3a: the lock
// (`implement/loop/scripts/rules-lock.mjs`, interface I4 of the spec). The lock is a gate: a
// `check` that exits 0 while the spec changed lets the spec change with nobody deciding it, so each
// probe runs the real script on a spec in a scratch folder and reads its exit and its output.
// Rewritten in part 5b (hash), when the lock stopped reading rules and froze the whole spec by its
// sha256: the probes on the rule reader left with it, and the two below were carried to the new
// contract with the same strength (the briefing of 5b-hash, item 3, authorizes it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { hermeticEnv, runScript } from '../loop-helpers.mjs';

function scratch(run) {
  const dir = mkdtempSync(join(tmpdir(), 'vibeflow-3a-probe-'));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const lock = (dir, ...args) => runScript('rules-lock.mjs', args, hermeticEnv(dir));
const sha = (text) => createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex');

// A spec whose first DoD check carries `body` (lines already indented as the spec writes them).
const specWith = (body) => [
  '# Spec: tasks', '', '## Definition of Done', '',
  '1. Deleting a task removes it from the store — `test/deleteTask.test.js` passes.',
  ...body,
  '2. The suite passes.', '', '## Scope', '', 'Deleting.', '',
].join('\n');

const V1 = specWith(['   Rules:', '   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '     Source: the PRD', '     Limits: says nothing about the order']);

// record `before`, write `after` (and append `ledgerAfter` to the ledger), then check.
function recordThenCheck(dir, before, after, ledgerAfter = '') {
  const spec = join(dir, 'spec.md');
  const ledger = join(dir, 'ledger.md');
  writeFileSync(spec, before);
  const record = lock(dir, 'record', spec, ledger);
  assert.equal(record.status, 0, record.out);
  appendFileSync(ledger, typeof ledgerAfter === 'function' ? ledgerAfter(sha(after)) : ledgerAfter);
  writeFileSync(spec, after);
  return { record, check: lock(dir, 'check', spec, ledger), ledger };
}

// Contract: only a line that is a `Decision:` line (it starts with `Decision:`, after an optional bullet) and cites the spec's new hash accepts a change; a follow-up or a handoff note that mentions `Decision:` and the new hash mid-line does not (I4, as rewritten in 5b-hash: "uma linha que comece com Decision: e contenha o hash novo inteiro").
// Breaks when: the Decision: pattern loses its anchor (sabotage S11: `/Decision:/`), so a ledger note such as "waiting for a Decision: on <hash>" opens the gate while the person has decided nothing.
// Not covered by: test/rules-lock.test.mjs writes its non-decision line without a bullet; this probe puts the word after a bullet and after another label.
test('a ledger note that mentions Decision: and the new hash mid-line accepts no change', () => {
  scratch((dir) => {
    const { check } = recordThenCheck(dir, V1, V1.replace('the PRD', 'an old ticket'),
      (hash) => `- Follow-up: waiting for a Decision: from the user on ${hash}\nHandoff: no Decision: yet, spec now ${hash}\n`);
    assert.equal(check.status, 1, check.out);
    assert.doesNotMatch(check.stdout, /^Run now:/m);
  });
});

// Contract: a `Decision:` accepts the change in front of it, not every later one: the `check` that accepts it names the `record` to run now, and once that `record` runs (orchestrator.md, right after the `Decision:` line), a second change in a later round, with no decision of its own, exits 1.
// Breaks when: the accepting `check` stops naming a `record` that runs as given, or the decision stays valid past the new lock, so after one accepted amendment every later change in the part passes `check` with 0.
// Not covered by: test/rules-lock.test.mjs runs the record it builds itself; this probe runs the one the accepting check prints, as the orchestrator does.
test('D2: a Decision: accepts the change in front of it, and a later change with no decision of its own is refused', () => {
  const v2 = V1.replace('the PRD', 'an old ticket');
  const v3 = v2.replace('about the order', 'about the count');
  scratch((dir) => {
    const { check: first, ledger } = recordThenCheck(dir, V1, v2, (hash) => `Decision: R1 Source amended, spec ${hash} — why: the user said so — cost if wrong: one round\n`);
    assert.equal(first.status, 0, first.out);
    const again = /^Run now: rules-lock\.mjs record (\S+) (\S+)$/m.exec(first.stdout);
    assert.ok(again, `the accepting check names the record to run now: ${first.out}`);
    assert.equal(lock(dir, 'record', again[1], again[2]).status, 0);
    writeFileSync(join(dir, 'spec.md'), v3);
    const second = lock(dir, 'check', join(dir, 'spec.md'), ledger);
    assert.equal(second.status, 1, second.out);
    assert.ok(second.stdout.includes(sha(v3)), `the refusal names the new hash: ${second.out}`);
  });
});
