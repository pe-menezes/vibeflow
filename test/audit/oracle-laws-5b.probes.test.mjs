// vibeflow-probe: oracle-laws-5b
// Behavior probes from the independent audit of oracle-laws part 5b: the four fixes to the rules
// lock (`implement/loop/scripts/rules-lock.mjs`): RB1 (a deeper numbered line before the first rule
// is text of the block), RA2 (a change with no rule id is never accepted), RA3 (the next DoD bullet
// ends a Rules: block) and RH1 (--help). Each probe runs the real script on a spec in a scratch
// folder and reads its exit and its output. The sabotages named below (X5, X6) were made in this
// audit on the script, each undone from a copy verified by sha256, and survived
// test/rules-lock.test.mjs, test/audit/oracle-laws-3a.probes.test.mjs and
// test/audit/implement-loop.probes.test.mjs. A case marked `todo` asserts what an open finding of
// the audit report (.vibeflow/audits/oracle-laws-5b-audit.md) asks for: it runs and prints without
// failing the suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { hermeticEnv, runScript } from '../loop-helpers.mjs';

function scratch(run) {
  const dir = mkdtempSync(join(tmpdir(), 'vibeflow-5b-probe-'));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const lock = (dir, ...args) => runScript('rules-lock.mjs', args, hermeticEnv(dir));

// A spec with a Definition of Done made of `body` and `tail` (lines already indented).
const dod = (body, tail = ['2. The suite passes.']) =>
  ['# Spec: tasks', '', '## Definition of Done', '', ...body, ...tail, '', '## Scope', '', 'Deleting.', ''].join('\n');
const R1 = (pad) => [`${pad}- R1 For every sequence of deletes, the store holds the tasks not deleted.`, `${pad}  Source: the PRD`, `${pad}  Limits: none`];
const R2 = (pad) => [`${pad}- R2 For every task id, deleting it twice equals deleting it once.`, `${pad}  Source: the PRD`, `${pad}  Limits: none`];
const changeR1 = (text) => text.replace('tasks not deleted.', 'tasks deleted.');
const decision = (ids) => `Decision: ${ids} amended in \`Rules:\` — why: the user said so — cost if wrong: one round\n`;

// Writes `before` and records it (or writes `handLock` as the ledger), applies `tamper` to the
// ledger, appends `ledgerAfter`, writes `after` and checks.
function scenario(dir, { before, after, handLock, tamper, ledgerAfter = '' }) {
  const spec = join(dir, 'spec.md');
  const ledger = join(dir, 'ledger.md');
  let record = null;
  if (handLock) writeFileSync(ledger, handLock);
  else {
    writeFileSync(spec, before);
    record = lock(dir, 'record', spec, ledger);
    if (tamper) writeFileSync(ledger, tamper(readFileSync(ledger, 'utf8')));
  }
  if (ledgerAfter) appendFileSync(ledger, ledgerAfter);
  writeFileSync(spec, after);
  return { record, check: lock(dir, 'check', spec, ledger) };
}

// Contract: a Decision: accepts a change exactly when the change carries rule ids and the decision names every one of them (I4, decisions of 18:29), and a change that carries no id is never accepted (RA2, spec "Fora do escopo": "só aceitar por Decision: quando a lista de ids da mudança não está vazia; sem ids, sair 1"). Every kind of change that names ids (changed, added, removed, reordered, rules that came in after a `none` lock, a lock line without per-rule hashes over a spec that has rules) still passes with a decision that names them and fails with one that does not; the two kinds with no id (a lock without per-rule hashes over a spec with no rules, and a lock whose full hash no longer matches while every per-rule hash and the order do) exit 1 even under a decision that names every rule.
// Breaks when: the RA2 fix is written for its one reported shape instead of the empty id list (for example, accepting only when the lock line has per-rule hashes, `lock.ids.size > 0 && open.length === 0`): the hand lock without per-rule hashes over a spec that has R1 stops being accepted by a decision that names R1, and a lock with a wrong full hash and right per-rule hashes passes with no id named. Or the fix overreaches and refuses an id-bearing kind.
// Not covered by: its RA2 test covers only the hand lock over a spec with no rules; no test of the executor or of the 3a probes reaches the second no-id shape (`changed: the order of the rules ()`, which exited 0 with no decision before 5b), and none re-checks that every id-bearing kind is still accepted after the acceptance condition changed.
test('RA2 acceptance: a decision that names every id accepts each id-bearing change, and a change with no id exits 1 under any decision', () => {
  const two = dod(['1. Deleting works.', '   Rules:', ...R1('   '), ...R2('   ')]);
  const one = dod(['1. Deleting works.', '   Rules:', ...R1('   ')]);
  const swapped = dod(['1. Deleting works.', '   Rules:', ...R2('   '), ...R1('   ')]);
  const none = dod(['1. Deleting works.']);
  const bare = `Rules lock: ${'a'.repeat(64)}\n`;
  const withIds = [
    ['changed', { before: two, after: changeR1(two) }, 'R1', 'R2', /^changed: R1$/m],
    ['added', { before: one, after: two }, 'R2', 'R1', /^added: R2$/m],
    ['removed', { before: two, after: one }, 'R2', 'R1', /^removed: R2$/m],
    ['reordered', { before: two, after: swapped }, 'R1 and R2', 'R1', /^changed: the order of the rules \(R2, R1\)$/m],
    ['rules after a none lock', { before: none, after: one }, 'R1', 'R2', /^added: R1$/m],
    ['lock without per-rule hashes, spec with R1', { handLock: bare, after: one }, 'R1', 'R2', /^added: R1$/m],
  ];
  for (const [kind, shape, named, other, says] of withIds) {
    scratch((dir) => {
      const { check } = scenario(dir, { ...shape, ledgerAfter: decision(named) });
      assert.equal(check.status, 0, `${kind}, decision names ${named}: ${check.out}`);
      assert.match(check.stdout, says, kind);
      assert.match(check.stdout, /^Run now: rules-lock\.mjs record /m, kind);
    });
    scratch((dir) => {
      const { check } = scenario(dir, { ...shape, ledgerAfter: decision(other) });
      assert.equal(check.status, 1, `${kind}, decision names only ${other}: ${check.out}`);
      assert.doesNotMatch(check.stdout, /^Run now:/m, kind);
    });
  }
  const tamper = (text) => text.replace(/Rules lock: [0-9a-f]{64}/, `Rules lock: ${'b'.repeat(64)}`);
  const withoutIds = [
    ['lock without per-rule hashes, spec with no rules', { handLock: bare, after: none }],
    ['full hash off, per-rule hashes and order right', { before: one, after: one, tamper }],
  ];
  for (const [kind, shape] of withoutIds) {
    for (const ledgerAfter of ['', decision('R1, R2 and R3')]) {
      scratch((dir) => {
        const { check } = scenario(dir, { ...shape, ledgerAfter });
        assert.equal(check.status, 1, `${kind}${ledgerAfter ? ', with a decision' : ''}: ${check.out}`);
        assert.doesNotMatch(check.stdout, /^Run now:/m, kind);
        assert.match(check.stdout, /with no Decision: line that cites Rules:/, kind);
      });
    }
  }
});

// Contract: the next DoD bullet ends a "- Rules:" block at the label's column too, not only left of it (--help: "at the column of a "- Rules:" label or left of it"; RA3 in the spec: "o próximo bullet na coluna do rótulo ou à esquerda dele fecha o bloco"). In a DoD written as bullets with "- Rules:" at the column of the DoD's own bullets, `record` locks R1 and R2, a change only in the next DoD bullet passes, and a change in R1 exits 1 naming it.
// Breaks when: the bulleted-label branch compares with `<` instead of `<=` (sabotage X6), or the label's bullet is not remembered (`bulleted: false`): the next DoD bullet at the label's column is read as a bullet without an id under Rules: and `record` exits 64 again, the RA3 friction back for this shape.
// Not covered by: in the "- Rules:" case of test/rules-lock.test.mjs and in the RA3 probe of 3a, the label sits at column 2 and the next DoD bullet at column 0, strictly left of it, so `<` and `<=` read them the same; X6 survived both files.
test('RA3: the next DoD bullet at the column of a "- Rules:" label ends the block', () => {
  const text = dod(['- Deleting works.', '- Rules:', ...R1('  '), ...R2('  ')], ['- The suite passes.']);
  scratch((dir) => {
    const { record, check } = scenario(dir, { before: text, after: text.replace('The suite passes.', 'The whole suite passes, twice.') });
    assert.equal(record.status, 0, record.out);
    assert.match(record.stdout, /^Rules lock: [0-9a-f]{64} — R1 [0-9a-f]{8} · R2 [0-9a-f]{8}$/m);
    assert.equal(check.status, 0, check.out);
  });
  scratch((dir) => {
    const { check } = scenario(dir, { before: text, after: changeR1(text) });
    assert.equal(check.status, 1, check.out);
    assert.match(check.stdout, /^changed: R1$/m);
  });
});

// Contract: under a plain "Rules:" label, only a bullet strictly left of the label ends the block (--help: "or left of a "Rules:" label"); a bullet without an id at the label's column, with the rules hanging deeper, is a malformed rule in the block and `record` refuses the spec with 64 naming its line (decision of 18:29: a block that mixes `R<n>` with a bullet without an id exits 64).
// Breaks when: the plain-label branch also accepts the label's column (`indent <= block.indent` for both labels, sabotage X5): "- **R2** ..." at the label's column ends the block, R2 leaves the lock in silence and `record` exits 0 with R1 only.
// Not covered by: the guard test of test/rules-lock.test.mjs puts the rules at the label's column, so the "left of every rule's dash" clause alone refuses the bullet and the column test of the plain label never decides; X5 survived the three files.
test('RA3: a bullet without an id at the column of a plain "Rules:" label, rules deeper, still exits 64', () => {
  const text = dod(['1. Deleting works.', '   Rules:', ...R1('     '), '   - **R2** For every task id, deleting it twice equals deleting it once.', '     Source: the PRD']);
  scratch((dir) => {
    const spec = join(dir, 'spec.md');
    writeFileSync(spec, text);
    const record = lock(dir, 'record', spec, join(dir, 'ledger.md'));
    assert.equal(record.status, 64, record.out);
    assert.match(record.stderr, /spec\.md:10: a line under Rules: that is not a rule/);
  });
});

// Contract: a bullet without an id ends the block only when it sits left of every rule's dash (--help: "when it sits left of every rule's dash"); with one rule at the label's column and another deeper, a bullet at the label's column is left of the deeper dash but not of the first, so it is a malformed rule in the block and `record` exits 64 naming its line.
// Breaks when: the dash test asks for any rule instead of every rule (`block.rules.some(...)`, sabotage X7): the bullet ends the block, and a rule written after it leaves the lock in silence while `record` exits 0.
// Not covered by: every spec of test/rules-lock.test.mjs and of the 3a probes writes all its rules at one column, where "every" and "some" read the same; X7 survived the three files.
test('RA3: a bullet without an id must sit left of every rule\'s dash, not of one of them, to end the block', () => {
  const text = dod(['- Deleting works.', '  - Rules:', ...R1('  '), ...R2('    '), '  - **R3** For every task, its id never changes.', '    Source: the PRD'], ['- The suite passes.']);
  scratch((dir) => {
    const spec = join(dir, 'spec.md');
    writeFileSync(spec, text);
    const record = lock(dir, 'record', spec, join(dir, 'ledger.md'));
    assert.equal(record.status, 64, record.out);
    assert.match(record.stderr, /spec\.md:13: a line under Rules: that is not a rule/);
  });
});

// Contract: a `- R<n>` bullet under a `Rules:` label never leaves the lock in silence or under a false `ignored:` line (the RB1 contract of the 3a probes, closed in 5b for a numbered line): a bullet without an id written between the label and its first rule, at the column of a "- Rules:" label or left of a "Rules:" label, does not take the rules below it out of the lock. A change in R1 makes `check` exit 1 naming it, or the shape is refused with 64, as it was before 5b.
// Breaks when: the RA3 end-of-block condition holds before the first rule (`block.rules.every(...)` is true over no rules), so the bullet closes the block empty, `record` writes `Rules lock: none` with an `ignored:` line saying the label "has no - R<n> bullet under it" while R1 sits right below, and every later change to R1 passes `check` with 0. That was the code of cd641c1 (finding A1 of the 5b audit), fixed in f39d40b; at e56e2a3 the same spec exited 64.
// Not covered by: every spec of test/rules-lock.test.mjs and of the 3a probes opens the block with its first rule, so no test writes a bullet between the label and R1.
test('A1: a bullet without an id between the Rules: label and its first rule keeps the rules below it in the lock', () => {
  const shapes = [
    dod(['- Deleting works.', '  - Rules:', '  - see the PRD for the two rules', ...R1('    '), ...R2('    ')], ['- The suite passes.']),
    dod(['1. Deleting works.', '   Rules:', ' - see the PRD', ...R1('   ')]),
  ];
  for (const before of shapes) {
    scratch((dir) => {
      const { record, check } = scenario(dir, { before, after: changeR1(before) });
      if (record.status === 64) return;
      assert.equal(record.status, 0, record.out);
      assert.doesNotMatch(record.stdout, /^ignored:/m);
      assert.equal(check.status, 1, check.out);
      assert.match(check.stdout, /^changed: R1$/m);
    });
  }
});

// Contract: from the first Rules: label of a spec on, a "- R<n>" line whose id the lock does not hold is refused with 64 in `record` and `check`, naming the id and its line, past a numbered DoD item, a field label (Scenarios:) or a heading as well (decision of the orchestrator, 13/12 19:24, over the narrow variant of 18:06: a case label "- R3" in a spec that has rules collides with the spec's own rule ids, and the lock refuses more rather than lose a rule in silence); a locked id cited again under a later heading passes. A spec with no Rules: label (vibeflow-agnostico.md:352) is not read at all, so its "- R1" case labels still pass.
// Breaks when: the scan has a state that a numbered item, a field label or a heading clears (the reset of the narrow variant, rules-lock.mjs before fix 3), so the "- R3" below records R1 and R2 only and a change in R3 passes `check` with 0; or the scan refuses every rule-like line, a held id cited under a later heading included.
// Not covered by: the executor's tests write the later-section refusal only under a heading ("a rule-like line with an id the lock does not hold, in a later section") and the cited id only in a "## Tests" section; none puts "- R3" past a numbered item, a Scenarios: label, a second Rules: block or a Rules: label that a line of text ended, and none reads the way out the refusal gives (write it under a Rules: label and record again, or rename the label).
test('A2 narrow: after a Rules: block, a "- R<n>" case label the lock does not hold exits 64 past the next numbered item, field label or heading, and a held id cited later passes', () => {
  const ended = ['- Deleting works.', '  - Rules:', ...R1('    '), ...R2('    '), '- The suite passes.'];
  const shapes = [
    ['a numbered item', dod(['1. Deleting works.', '   - Rules:', ...R1('     '), ...R2('     '), '   - Note: reviewed by the user', '2. The cases below pass.', '   - R3 an empty store returns an empty list'], [])],
    ['a Scenarios: label', dod([...ended, '  Scenarios:', '  - R3 an empty store returns an empty list'], [])],
    ['a heading inside the DoD', dod([...ended, '', '### Cases', '', '- R3 an empty store returns an empty list'], [])],
    ['a second Rules: block, then a numbered item', dod(['1. Deleting works.', '   - Rules:', ...R1('     '), '   - Note: reviewed by the user', '   - Rules:', ...R2('     '), '2. The cases below pass.', '   - R3 an empty store returns an empty list'], [])],
    ['a Rules: label a line of text ended', dod(['1. Deleting works.', '   Rules:', 'see the PRD for the rules', '- R3 an empty store returns an empty list'], [])],
  ];
  for (const [where, before] of shapes) {
    scratch((dir) => {
      const at = before.split('\n').findIndex((line) => line.includes('- R3 ')) + 1;
      const named = new RegExp(`spec\\.md:${at}: rule R3 sits outside every Rules: block`);
      const spec = join(dir, 'spec.md');
      const ledger = join(dir, 'ledger.md');
      writeFileSync(spec, before);
      const record = lock(dir, 'record', spec, ledger);
      assert.equal(record.status, 64, `${where}: ${record.out}`);
      assert.doesNotMatch(record.stdout, /^Rules lock:/m, where);
      writeFileSync(ledger, 'Rules lock: none\n');
      const check = lock(dir, 'check', spec, ledger);
      assert.equal(check.status, 64, `${where}: ${check.out}`);
      // The refusal tells a person who does not know the lock the line, that it looks like a rule
      // left out of the lock, and the two ways out; record refuses again until one is taken.
      for (const [run, out] of [['record', record.stderr], ['check', check.stderr]]) {
        const text = out.replace(/\s+/g, ' ');
        assert.match(text, named, `${where}, ${run}: the file and the line`);
        assert.match(text, /this line looks like a rule \(R<n>\) that the lock does not hold/, `${where}, ${run}: what is wrong`);
        assert.match(text, /If it is a rule, write it under a Rules: label, above any bullet without an id at the label's column or left of it .*and run record again; if it is only a label, rename it to something that is not R<n>\./, `${where}, ${run}: how to fix it`);
      }
    });
  }
  // A held id cited again under a later heading is not a rule left out: the lock holds R1 and R2,
  // and a change in the citing line passes `check`.
  scratch((dir) => {
    const before = dod([...ended, '', '### Cases', '', '- R1 is covered by test/delete.test.js'], []);
    const { record, check } = scenario(dir, { before, after: before.replace('delete.test.js', 'store.test.js') });
    assert.equal(record.status, 0, `held id cited: ${record.out}`);
    assert.match(record.stdout, /^Rules lock: [0-9a-f]{64} — R1 [0-9a-f]{8} · R2 [0-9a-f]{8}$/m);
    assert.equal(check.status, 0, `held id cited: ${check.out}`);
  });
});

// Probes of the 5b re-audit 2 (.vibeflow/audits/oracle-laws-5b-reaudit-2.md). `heldOrRefused` is the
// contract of decision 17:57 ("a trava pode recusar a mais, mas nunca perder regra em silêncio"):
// a spec is either refused with 64, or a change in the text of the rule-like line passes `check`
// only with exit 1, with no Decision: in the ledger.
const T2 = 'For every task id, deleting it twice equals deleting it once.';
function heldOrRefused(before, where) {
  scratch((dir) => {
    const { record, check } = scenario(dir, { before, after: before.replace(T2, 'For every task id, deleting it twice deletes two tasks.') });
    if (record.status === 64) return;
    assert.equal(record.status, 0, `${where}: ${record.out}`);
    assert.equal(check.status, 1, `${where}: the rule changed and check passed: ${check.out}`);
  });
}
const endedByBullet = ['- Deleting works.', '  - Rules:', ...R1('    '), '- The suite passes.'];

// Contract: after a bullet without an id ended a Rules: block, a rule bullet the author wrote with its id in another common form ("+ R2", "- R2a", "- *R2*", "- `R2`", "- [R2]", "- __R2__") never leaves the lock in silence: `record` refuses it with 64, as it does "- R2" and "- **R2**", or it is held and its change makes `check` exit 1. At e56e2a3 every one of these specs exited 64 (the bullet without an id mixed into the block).
// Breaks when: the loose-rule pattern stays `^\s*[-*]\s+(?:\*\*)?(R\d+)\b` (rules-lock.mjs, LOOSE_RULE), today's code: only a dash or star bullet with a plain or bold id is refused, so each of these shapes records R1 only and a change in R2 passes `check` with 0.
// Not covered by: the A2 tests and probes write the loose rule only as "- R2" and "- **R2**".
test('N4: after a bullet ended a Rules: block, a rule id in another common form is refused or held', () => {
  for (const bullet of ['+ R2', '- R2a', '- *R2*', '- `R2`', '- [R2]', '- __R2__']) {
    heldOrRefused(dod([...endedByBullet, `    ${bullet} ${T2}`], []), bullet);
  }
});

// Contract: the state that refuses a rule left below a bullet-ended block clears at a numbered line only where the block itself ends at one (--help: "A numbered line ends the block only at the column of the Rules: label or left of it; deeper, inside a rule, it is text of the rule"): a numbered line deeper than the ended block's label, between the bullet end and "- R2", does not let R2 leave the lock in silence. At e56e2a3 both specs exited 64.
// Breaks when: the reset is `NUMBERED.test(line)` at any column (rules-lock.mjs, the `orphan = false` line after the block), today's code: the deep numbered line clears the state, R2 is read as a test-case label, `record` locks R1 only and a change in R2 passes `check` with 0.
// Not covered by: the A2 narrow probe clears the state at a numbered DoD item at column 0, left of every label, where a column-aware reset reads the same; no test writes a numbered line deeper than the label after a bullet end.
test('N5: a numbered line deeper than the label, after a bullet ended the block, does not let the next rule go', () => {
  heldOrRefused(dod([...endedByBullet, '      1. a numbered note', `    - R2 ${T2}`], []), 'bulleted DoD');
  heldOrRefused(dod(['1. Deleting works.', '   Rules:', ...R1('   '), ' - see the PRD', '       1) a numbered note', `   - R2 ${T2}`], []), 'numbered DoD');
});

// Contract: a rule that carries a fenced code example under it does not take the rules after the fence out of the lock (the RB1 contract of the 3a probes: "rules written in a shape close to I1 never leave the lock ... in silence"): in the gen-spec layout, R2 after a fence under R1 is held (a change makes `check` exit 1) or the spec is refused with 64.
// Breaks when: a fence that opens inside a Rules: block closes the block (rules-lock.mjs, `close()` where a fence opens), today's code and e56e2a3's: R2 sits after the fence outside any block, `record` locks R1 only and a change in R2 passes `check` with 0.
// Not covered by: the fence tests of test/rules-lock.test.mjs put the Rules: label inside the fence (an example) or leave the fence open; none writes a closed fence between two rules of one block.
test('N6: a fenced example under a rule keeps the rules after it in the lock', () => {
  heldOrRefused(dod(['1. Deleting works.', '   Rules:', ...R1('   '), '     ```js', '     deleteTask(id)', '     ```', `   - R2 ${T2}`]), 'fence under R1');
});
