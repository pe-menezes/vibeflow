// vibeflow-probe: oracle-laws-3a
// Behavior probes from the independent audit of oracle-laws part 3a: the rules lock
// (`implement/loop/scripts/rules-lock.mjs`, interface I4 of the spec). The lock is a gate: a
// `check` that exits 0 while a rule changed lets the rule change with nobody deciding it, so each
// probe runs the real script on a spec in a scratch folder and reads its exit and its output. The
// sabotages named below (S11, S12, S13) were made in this audit on the script, each undone from a
// copy verified by sha256, and survived test/rules-lock.test.mjs and
// test/audit/implement-loop.probes.test.mjs. A case marked `todo` asserts what a known open gap
// asks for: it runs and prints without failing the suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { hermeticEnv, runScript } from '../loop-helpers.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));

function scratch(run) {
  const dir = mkdtempSync(join(tmpdir(), 'vibeflow-3a-probe-'));
  try {
    return run(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const lock = (dir, ...args) => runScript('rules-lock.mjs', args, hermeticEnv(dir));

// A spec whose first DoD check carries `body` (lines already indented as the spec writes them).
const specWith = (body) => [
  '# Spec: tasks', '', '## Definition of Done', '',
  '1. Deleting a task removes it from the store — `test/deleteTask.test.js` passes.',
  ...body,
  '2. The suite passes.', '', '## Scope', '', 'Deleting.', '',
].join('\n');

// record `before`, write `after` (and append `ledgerAfter` to the ledger), then check.
function recordThenCheck(dir, before, after, ledgerAfter = '') {
  const spec = join(dir, 'spec.md');
  const ledger = join(dir, 'ledger.md');
  writeFileSync(spec, before);
  const record = lock(dir, 'record', spec, ledger);
  if (ledgerAfter) appendFileSync(ledger, ledgerAfter);
  writeFileSync(spec, after);
  return { record, check: lock(dir, 'check', spec, ledger), ledger };
}

// Contract: the rule the gen-spec documents as its example (`Rules:` under a DoD check, `- R1 ...`, `Source:` and `Limits:` under it) is locked whole: the lock carries R1, and a word changed in its Limits: makes `check` exit 1 naming R1 (briefing question 1, I1 read by I4).
// Breaks when: the gen-spec example changes shape (another indentation, a label, a fence the script reads as an example) and the script no longer reads it as a rule, so the lock records `none` for every spec the gen-spec writes.
// Not covered by: test/rules-lock.test.mjs hard-codes a copy of the example; this probe reads the example from gen-spec/SKILL.md itself, so a change on the writer's side is checked against the reader.
test('the rule in the gen-spec example is locked whole, and a change in its Limits: is named', () => {
  const skill = readFileSync(join(ROOT, 'plugins/vibeflow/skills/gen-spec/SKILL.md'), 'utf8');
  const fence = /^( *)```\n((?:(?!^ *```).*\n)*?)^ *```$/gm;
  const example = [...skill.matchAll(fence)].map((m) => m[2]).find((body) => /^\s*Rules:\s*$/m.test(body) && /^\s*- R1 /m.test(body));
  assert.ok(example, 'gen-spec/SKILL.md has a fenced example with a Rules: field and R1');
  const lines = example.split('\n').filter(Boolean);
  const indent = Math.min(...lines.map((line) => line.length - line.trimStart().length));
  const check = lines.map((line) => line.slice(indent));
  const limits = check.find((line) => line.trim().startsWith('Limits:'));
  assert.ok(limits, 'the example rule has a Limits: line');
  const before = specWith(check.slice(1)).replace('1. Deleting a task removes it from the store — `test/deleteTask.test.js` passes.', check[0]);
  scratch((dir) => {
    const { record, check: result, ledger } = recordThenCheck(dir, before, before.replace(limits, `${limits} and nothing about its size`));
    assert.equal(record.status, 0, record.out);
    assert.match(readFileSync(ledger, 'utf8'), /^Rules lock: [0-9a-f]{64} — R1 [0-9a-f]{8}$/m, 'the example is locked as R1');
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /^changed: R1$/m);
  });
});

// Contract: blank lines between `Rules:`, a rule and its indented lines do not cut the rule, and a `Scenarios:` field after the rules is not part of any rule (I4: a rule is the `- R<n>` line with its Source: and Limits:).
// Breaks when: a blank line ends the Rules: block (the rule's Limits: drops out of the hash and its change passes) or the block runs on into the next field (a scenario edit stops the round as a rule change).
// Not covered by: every spec in test/rules-lock.test.mjs writes the rules with no blank line and nothing after them in the same check.
test('a blank line inside the Rules: block keeps the rule whole, and a Scenarios: field after it is not a rule', () => {
  const before = specWith([
    '   Rules:', '',
    '   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '',
    '     Source: the PRD', '     Limits: says nothing about the order',
    '   Scenarios:', '   WHEN the task exists THE SYSTEM SHALL remove it',
  ]);
  scratch((dir) => {
    const limits = recordThenCheck(dir, before, before.replace('about the order', 'about the count'));
    assert.equal(limits.check.status, 1, limits.check.out);
    assert.match(limits.check.stdout, /^changed: R1$/m);
  });
  scratch((dir) => {
    const scenario = recordThenCheck(dir, before, before.replace('SHALL remove it', 'SHALL remove it and return ok'));
    assert.equal(scenario.check.status, 0, scenario.check.out);
  });
});

// Contract: a bullet under `Rules:` without an id stops `record` and `check` with 64 and the spec line, and `record` writes nothing; it is never skipped (executor's reading decision 3, README "in detail").
// Breaks when: the parser skips a bullet it cannot read as `- R<n>` (sabotage S12: `fail(...)` replaced by `continue`), so a rule written as `- **R2** ...` stays out of the lock and any change to it passes `check` with 0.
// Not covered by: test/rules-lock.test.mjs tests 64 only for call errors and unreadable files; S12 survived it.
test('a bullet without an id under Rules: exits 64 on record and on check, and record writes nothing', () => {
  const spec = specWith([
    '   Rules:',
    '   - R1 For every sequence of deletes, the store holds the tasks not deleted.',
    '     Source: the PRD', '     Limits: none',
    '   - **R2** For every task id, deleting it twice equals deleting it once.',
    '     Source: decision of the user, 11/12', '     Limits: none',
  ]);
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec);
    const record = lock(dir, 'record', specPath, ledger);
    assert.equal(record.status, 64, record.out);
    assert.match(record.stderr, /spec\.md:10: a line under Rules: that is not a rule/);
    assert.ok(!existsSync(ledger), 'record wrote nothing');
    writeFileSync(ledger, 'Rules lock: none\n');
    assert.equal(lock(dir, 'check', specPath, ledger).status, 64);
  });
});

// Contract: a rule id written twice in the spec stops `record` with 64 and the spec line, and `record` writes nothing (ids are unique in a spec, I1; executor's reading decision 3).
// Breaks when: the uniqueness check goes (sabotage S13), so two rules share an id, the per-rule map keeps one of them, and a change to the other is reported as "the order of the rules" instead of by id.
// Not covered by: test/rules-lock.test.mjs has no spec with a repeated id; S13 survived it.
test('a rule id written twice exits 64 on record, naming the line, and writes nothing', () => {
  const spec = specWith([
    '   Rules:',
    '   - R1 For every sequence of deletes, the store holds the tasks not deleted.',
    '     Source: the PRD', '     Limits: none',
    '   - R1 For every task id, deleting it twice equals deleting it once.',
    '     Source: decision of the user, 11/12', '     Limits: none',
  ]);
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec);
    const record = lock(dir, 'record', specPath, ledger);
    assert.equal(record.status, 64, record.out);
    assert.match(record.stderr, /spec\.md:10: rule id R1 appears twice/);
    assert.ok(!existsSync(ledger), 'record wrote nothing');
  });
});

// Contract: only a line that is a `Decision:` line (it starts with `Decision:`, after an optional bullet) and cites `Rules:` accepts a rule change; a follow-up or a note that only mentions both words does not (I4: "uma linha Decision: que cita Rules:").
// Breaks when: the Decision: pattern loses its anchor (sabotage S11: `/Decision:/`), so a ledger note such as "waiting for a Decision: on the Rules: change" opens the gate while the person has decided nothing.
// Not covered by: test/rules-lock.test.mjs's non-decision lines either lack "Decision:" or lack "Rules:"; S11 survived it.
test('a ledger note that mentions Decision: and Rules: mid-line accepts no rule change', () => {
  const before = specWith(['   Rules:', '   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '     Source: the PRD', '     Limits: none']);
  scratch((dir) => {
    const { check } = recordThenCheck(dir, before, before.replace('the PRD', 'an old ticket'),
      '- Follow-up: waiting for a Decision: from the user on the `Rules:` change\nHandoff: no Decision: yet, Rules: R1 edited\n');
    assert.equal(check.status, 1, check.out);
    assert.match(check.stdout, /^changed: R1$/m);
  });
});

// Contract: the rule's `Source:` and `Limits:` lines belong to it when they follow the `- R<n>` line at its own indentation, as the executor briefing words it ("as linhas Source: e Limits: que a seguem"); a change there makes `check` exit 1 naming the rule, or the spec shape is refused with 64 at `record`. Never a silent 0.
// Breaks when: only lines indented deeper than the dash join the rule (today's reading), so a spec that writes Source: and Limits: flush with the dash locks the promise alone and a changed Source: or Limits: passes `check` with 0.
// Not covered by: every spec in test/rules-lock.test.mjs indents Source: and Limits: two spaces deeper than the dash.
test('D1: Source: and Limits: flush with the rule dash are part of the rule, or the shape is refused', () => {
  const before = specWith(['   Rules:', '   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '   Source: the PRD', '   Limits: says nothing about the order']);
  for (const after of [before.replace('the PRD', 'an old ticket'), before.replace('about the order', 'about the count')]) {
    scratch((dir) => {
      const { record, check } = recordThenCheck(dir, before, after);
      if (record.status === 64) return;
      assert.equal(record.status, 0, record.out);
      assert.equal(check.status, 1, check.out);
      assert.match(check.stdout, /^changed: R1$/m);
    });
  }
});

// Contract: a `Decision:` citing `Rules:` accepts the rule change in front of it, not every later one: the `check` that accepts it says the lock is recorded again now, and once that `record` runs (orchestrator.md, right after the `Decision:` line; spec I4, decision of 18:29), a second change in a later round, with no decision of its own, exits 1 naming the rule.
// Breaks when: the accepting `check` stops naming the `record` to run, or the decision stays valid past the new lock, so after one accepted amendment every later rule change in the part passes `check` with 0.
// Not covered by: test/rules-lock.test.mjs checks one change after one decision, never a second change after it. Rewritten in fix 1 of part 3a to the flow decided at 18:29 (record again after the Decision: line), as the briefing of that fix authorizes; the second change still exits 1.
test('D2: a Decision: accepts the rule change in front of it, and a later change with no decision of its own is named', () => {
  const v1 = specWith(['   Rules:', '   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '     Source: the PRD', '     Limits: says nothing about the order']);
  const v2 = v1.replace('the PRD', 'an old ticket');
  const v3 = v2.replace('about the order', 'about the count');
  scratch((dir) => {
    const { check: first, ledger } = recordThenCheck(dir, v1, v2, 'Decision: R1 Source amended in `Rules:` — why: the user said so — cost if wrong: one round\n');
    assert.equal(first.status, 0, first.out);
    const again = /rules-lock\.mjs record (\S+) (\S+)/.exec(first.stdout);
    assert.ok(again, `the accepting check names the record to run now: ${first.out}`);
    assert.equal(lock(dir, 'record', again[1], again[2]).status, 0);
    writeFileSync(join(dir, 'spec.md'), v3);
    const second = lock(dir, 'check', join(dir, 'spec.md'), ledger);
    assert.equal(second.status, 1, second.out);
    assert.match(second.stdout, /^changed: R1$/m);
  });
});

// Contract: rules written in a shape close to I1 never leave the lock at `none` in silence: a `- R<n>` bullet under a label that is not exactly `Rules:` (bold, bulleted, with a note after it), under `Rules:` at a smaller indentation, or after a fence left open is either locked or refused with 64.
// Breaks when: the parser only recognizes the exact line `Rules:` and the bullets indented at least as deep, so these specs record `Rules lock: none` and any change to their rules passes `check` with 0.
// Not covered by: test/rules-lock.test.mjs writes every Rules: field in the exact I1 shape.
test('L1: an R<n> rule the script does not read as a rule is never locked as none in silence', () => {
  const rule = ['- R1 For every sequence of deletes, the store holds the tasks not deleted.', '  Source: the PRD', '  Limits: none'];
  const shapes = {
    bold: specWith(['   **Rules:**', ...rule.map((l) => `   ${l}`)]),
    bulleted: specWith(['   - Rules:', ...rule.map((l) => `     ${l}`)]),
    noted: specWith(['   Rules: (approved 11/12)', ...rule.map((l) => `   ${l}`)]),
    column0: specWith(['   Rules:', ...rule]),
    openFence: `# Spec\n\n\`\`\`\nexample left open\n\n${specWith(['   Rules:', ...rule.map((l) => `   ${l}`)])}`,
  };
  for (const [name, before] of Object.entries(shapes)) {
    scratch((dir) => {
      const { record, check } = recordThenCheck(dir, before, before.replace('the tasks not deleted', 'some tasks'));
      if (record.status === 64) return;
      assert.equal(check.status, 1, `${name}: ${check.out}`);
    });
  }
});

// Contract: a spec written before `Rules:` existed runs as before (I5: "Nada barra a execução"): a `Rules:` label over plain bullets with no `R<n>` id is not the I1 field, so `record` records `Rules lock: none` and `check` passes.
// Breaks when: any bullet under any `Rules:` line is read as a malformed rule (executor's reading decision 3 applied to a field that holds no rule id), so an older spec with a "Rules:" list of business rules stops the loop with 64 at dispatch.
// Not covered by: the I5 fixtures in test/rules-lock.test.mjs have no `Rules:` line at all.
test('L2: a legacy Rules: label over bullets without any R<n> id runs as before, as Rules lock: none', () => {
  const legacy = '# Spec\n\n## Context\n\nRules:\n- a user deletes only their own tasks\n- an admin deletes any task\n\n## Definition of Done\n\n1. It works — `npm test` passes.\n';
  scratch((dir) => {
    const { record, check, ledger } = recordThenCheck(dir, legacy, legacy);
    assert.equal(record.status, 0, record.out);
    assert.match(readFileSync(ledger, 'utf8'), /^Rules lock: none$/m);
    assert.equal(check.status, 0, check.out);
  });
});

// Contract: a `Decision:` line on another subject that only quotes the word `Rules:` in passing does not accept a rule change (I4: the decision cites `Rules:` because it decides about them).
// Breaks when: the citation is a bare substring test, so "Decision: glob added to the perimeter (Rules: untouched)" opens the gate for any rule change after it.
// Not covered by: test/rules-lock.test.mjs's decision without `Rules:` does not quote the word at all.
test('L3: a Decision: on another subject that quotes Rules: in passing accepts no rule change', () => {
  const before = specWith(['   Rules:', '   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '     Source: the PRD', '     Limits: none']);
  scratch((dir) => {
    const { check } = recordThenCheck(dir, before, before.replace('the PRD', 'an old ticket'),
      'Decision: glob test/** added to the perimeter (Rules: untouched) — why: missed — cost if wrong: none\n');
    assert.equal(check.status, 1, check.out);
  });
});

// Re-audit 1 of part 3a (fix commit d605adb). Two sabotages on the paths the fix changed survived
// test/rules-lock.test.mjs, this file and test/audit/implement-loop.probes.test.mjs (M7 and M8 of the
// re-audit report); the two probes right below kill them. The three after them are `todo` probes of
// gaps the fix opened or left (RA1, RA2 and RA3 of that report).

// Contract: a `Decision:` names a rule by its id as a whole word (I4, decision of 18:29: it "names the id of each rule that changed"), so a decision about R10 does not accept a change to R1.
// Breaks when: the id test loses its right boundary (sabotage M7: `R1` matches inside `R10`), so a decision on one rule opens the gate for every rule whose id is a prefix of it.
// Not covered by: test/rules-lock.test.mjs's decision that names R10 sits next to one that names R1 while R2 is the open change, so the R1/R10 reading never decides the verdict; M7 survived it.
test('a Decision: that names R10 accepts no change to R1', () => {
  const before = specWith(['   Rules:', '   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '     Source: the PRD', '     Limits: none']);
  scratch((dir) => {
    const { check } = recordThenCheck(dir, before, before.replace('the PRD', 'an old ticket'),
      'Decision: R10 amended in `Rules:` — why: the user said so — cost if wrong: one round\n');
    assert.equal(check.status, 1, check.out);
    assert.match(check.stdout, /^changed: R1$/m);
    assert.doesNotMatch(check.stdout, /^Run now:/m);
  });
});

// Contract: two rules that only swap places are a rule change (I4: `check` passes when the hash matches): with no decision the `check` exits 1 and names the order and the ids that moved, and a decision that names one of them does not accept the move.
// Breaks when: the order change carries no ids (sabotage M8), and since a change with no open id counts as accepted, a reordered Rules: block passes `check` with 0 and no `Decision:` at all.
// Not covered by: no test in test/rules-lock.test.mjs reorders the rules; M8 survived it.
test('rules that only swap places need a decision that names every rule that moved', () => {
  const r1 = ['   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '     Source: the PRD', '     Limits: none'];
  const r2 = ['   - R2 For every task, its id never changes.', '     Source: the PRD', '     Limits: none'];
  const before = specWith(['   Rules:', ...r1, ...r2]);
  const after = specWith(['   Rules:', ...r2, ...r1]);
  scratch((dir) => {
    const { check } = recordThenCheck(dir, before, after);
    assert.equal(check.status, 1, check.out);
    assert.match(check.stdout, /^changed: the order of the rules \(R2, R1\)$/m);
  });
  scratch((dir) => {
    const { check } = recordThenCheck(dir, before, after, 'Decision: R1 moved in `Rules:` — why: reading order — cost if wrong: none\n');
    assert.equal(check.status, 1, check.out);
  });
});

// Contract: a numbered list nested inside a rule, deeper than its dash, is part of the rule, and so are the Source: and Limits: after it (fix briefing, D1: the rule runs to "o próximo item numerado do DoD", not to any numbered line); a change there makes `check` exit 1 naming the rule, or the shape is refused with 64. Never a silent 0.
// Breaks when: any numbered line in any column ends the block (as fix 1, d605adb, did: `NUMBERED` in `feed` with no column; closed by fix 2, d9e0b62; sabotage S1 of re-audit 2 brings it back and this probe dies), so the sub-items, the Source: and the Limits: after them leave the lock and a change in them passes `check` with 0. Round 0 (70592dc) locked them, as lines deeper than the dash.
// Not covered by: no rule in test/rules-lock.test.mjs or in this file holds a numbered list.
test('RA1: a numbered list nested in a rule keeps it and the Source: and Limits: after it in the lock', () => {
  const before = specWith(['   Rules:', '   - R1 For every sequence of deletes, the store holds the tasks not deleted, in two cases:', '     1. a task deleted twice stays deleted', '     2. a task never created is not-found', '     Source: the PRD', '     Limits: says nothing about the order']);
  for (const after of [before.replace('the PRD', 'an old ticket'), before.replace('about the order', 'about the count'), before.replace('stays deleted', 'comes back')]) {
    scratch((dir) => {
      const { record, check } = recordThenCheck(dir, before, after);
      if (record.status === 64) return;
      assert.equal(record.status, 0, record.out);
      assert.equal(check.status, 1, check.out);
      assert.match(check.stdout, /^changed: R1$/m);
    });
  }
});

// Contract: a change with no rule id to name is never accepted without a decision: a lock line without per-rule hashes (the shape `parseLock` still reads) followed by a spec that lost every rule exits 1, as in round 0.
// Breaks when: acceptance is "no id left open" and the change carries no ids, so the empty list counts as accepted and `check` exits 0 with "at ledger line(s)  name  and accept the change" and a `Run now:` line, with no `Decision:` in the ledger.
// Not covered by: every ledger in test/rules-lock.test.mjs is written by `record`, which always writes per-rule hashes when the spec has rules.
test('RA2: a lock without per-rule hashes and a spec that lost every rule exits 1 with no decision', { todo: 'RA2 (re-audit 1 of 3a), low: open; today check exits 0 and prints Run now' }, () => {
  const before = specWith(['   Rules:', '   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '     Source: the PRD', '     Limits: none']);
  const after = specWith(['   Scenarios:', '   WHEN the task exists THE SYSTEM SHALL remove it']);
  scratch((dir) => {
    const spec = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(spec, before);
    writeFileSync(ledger, `Rules lock: ${'a'.repeat(64)}\n`);
    writeFileSync(spec, after);
    const check = lock(dir, 'check', spec, ledger);
    assert.equal(check.status, 1, check.out);
    assert.doesNotMatch(check.stdout, /^Run now:/m);
  });
});

// Contract: the label `- Rules:` counts (I4, decision of 18:29), and its bullets belong to the block "até o próximo rótulo, item do DoD ou título": in a DoD written as bullets, the next DoD bullet ends the block, so `record` locks R1 and a change in its Limits: makes `check` exit 1.
// Breaks when: only a numbered line ends the block, so the next DoD bullet, left of the rule's dash, is read as a bullet without an id under Rules: and `record` exits 64 naming a DoD check ("- The suite passes.") as a malformed rule.
// Not covered by: every spec in test/rules-lock.test.mjs and in this file numbers its DoD checks.
test('RA3: in a DoD written as bullets, the next DoD bullet ends a "- Rules:" block', { todo: 'RA3 (re-audit 1 of 3a), low: open; today record exits 64 on the next DoD bullet' }, () => {
  const before = '# Spec\n\n## Definition of Done\n\n- Deleting works — tests pass.\n  - Rules:\n    - R1 For every sequence of deletes, the store holds the tasks not deleted.\n      Source: the PRD\n      Limits: none\n- The suite passes.\n\n## Scope\n\nDeleting.\n';
  scratch((dir) => {
    const { record, check } = recordThenCheck(dir, before, before.replace('Limits: none', 'Limits: the order'));
    assert.equal(record.status, 0, record.out);
    assert.equal(check.status, 1, check.out);
    assert.match(check.stdout, /^changed: R1$/m);
  });
});

// Contract: the column that decides is the `Rules:` label's, not the dash's (fix briefing 2, RA1: "uma linha numerada fecha o bloco só quando a coluna dela é igual ou menor que a coluna do rótulo `Rules:`"; loop/README.md and --help: "A numbered line ends the block only at the column of the Rules: label or left of it"). A numbered list deeper than the label is text of the rule even when it is not deeper than the dash, and so are the Source: and Limits: after it: a change in any of them makes `check` exit 1 naming R1.
// Breaks when: the condition compares with the rule's dash instead of the label (sabotage S4 of re-audit 2: `indent <= block.rule.dash`), so with the label at column 0 and the dash at column 2 or 4, the list at column 2 ends the block and the sub-items, the Source: and the Limits: leave the lock; `check` exits 0 on a change in them.
// Not covered by: every rule in test/rules-lock.test.mjs and in the RA1 probe has its dash at the label's column, where the two readings agree; S4 survived them (59/59).
test('a numbered list deeper than the Rules: label but not deeper than the dash is text of the rule', () => {
  const shapes = {
    'dash at column 4, list at column 2': ['Rules:', '    - R1 For every sequence of deletes, the store holds the tasks not deleted, in two cases:', '  1. a task deleted twice stays deleted', '  2. a task never created is not-found', '    Source: the PRD', '    Limits: says nothing about the order'],
    'dash at column 2, list at column 2': ['Rules:', '  - R1 For every sequence of deletes, the store holds the tasks not deleted, in two cases:', '  1. a task deleted twice stays deleted', '  2. a task never created is not-found', '     Source: the PRD', '     Limits: says nothing about the order'],
  };
  for (const [shape, body] of Object.entries(shapes)) {
    const before = specWith(body);
    for (const after of [before.replace('about the order', 'about the count'), before.replace('stays deleted', 'comes back'), before.replace('the PRD', 'an old ticket')]) {
      scratch((dir) => {
        const { record, check } = recordThenCheck(dir, before, after);
        assert.equal(record.status, 0, `${shape}: ${record.out}`);
        assert.match(record.stdout, /^Rules lock: [0-9a-f]{64} — R1 [0-9a-f]{8}$/m, shape);
        assert.equal(check.status, 1, `${shape}: ${check.out}`);
        assert.match(check.stdout, /^changed: R1$/m, shape);
      });
    }
  }
});

// Contract: a `- R<n>` bullet under a `Rules:` label is a rule, and a rule never leaves the lock in silence (I4; loop/README.md and --help: "A numbered line ends the block only at the column of the Rules: label or left of it"): a numbered line deeper than the label written before the first rule does not take the rules below it out of the lock. A change in R1 makes `check` exit 1 naming it, or the shape is refused with 64.
// Breaks when: a numbered line deeper than the label ends the block while the block has no rule yet (`|| block.rules.length === 0` in `feed`, kept by fix briefing 2 as "o comportamento de hoje"), so the block closes empty, `record` writes `Rules lock: none` with an `ignored:` line that says the label "has no - R<n> bullet under it", R1 is read outside any block, and every later change to R1 passes `check` with 0. Same in round 0 (70592dc) and fix 1 (5ff4321).
// Not covered by: no spec in test/rules-lock.test.mjs or in this file has a numbered line between `Rules:` and its first rule; sabotage S3 of re-audit 2 (dropping that clause) survived every test and, over 59 scenarios, changed only this shape, from 0 to 1.
test('RB1: a numbered line deeper than the Rules: label before the first rule keeps the rules below it in the lock', { todo: 'RB1 (re-audit 2 of 3a), low: open; today record writes "Rules lock: none" with an ignored: line and check exits 0' }, () => {
  const before = specWith(['   Rules:', '     1. read the two cases below', '   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '     Source: the PRD', '     Limits: none']);
  for (const after of [before.replace('not deleted.', 'deleted.'), before.replace('Limits: none', 'Limits: the order')]) {
    scratch((dir) => {
      const { record, check } = recordThenCheck(dir, before, after);
      if (record.status === 64) return;
      assert.equal(record.status, 0, record.out);
      assert.equal(check.status, 1, check.out);
      assert.match(check.stdout, /^changed: R1$/m);
    });
  }
});
