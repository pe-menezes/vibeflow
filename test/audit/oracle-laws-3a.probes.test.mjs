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
test('D1: Source: and Limits: flush with the rule dash are part of the rule, or the shape is refused', { todo: 'D1 (audit 3a): open; today record locks the promise alone and check exits 0 after Source: or Limits: changed' }, () => {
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

// Contract: a `Decision:` citing `Rules:` accepts the rule change in front of it, not every later one: a second change in a later round, with no decision of its own, stops the round (I4 read with the script's own header: "a rule the person approved cannot change during a round without a recorded decision").
// Breaks when: the decision stays valid until the next `record`, which orchestrator.md runs only at the next part's dispatch, so after one accepted amendment every later rule change in the part passes `check` with 0.
// Not covered by: test/rules-lock.test.mjs checks one change after one decision, never a second change after it. If the fix lands in orchestrator.md (record again after the Decision: line) instead of the script, this probe is rewritten by the re-audit with written authorization.
test('D2: a Decision: accepts the rule change in front of it, and a later change with no decision of its own is named', { todo: 'D2 (audit 3a), cause spec: open; today the check exits 0 for the second change' }, () => {
  const v1 = specWith(['   Rules:', '   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '     Source: the PRD', '     Limits: says nothing about the order']);
  const v2 = v1.replace('the PRD', 'an old ticket');
  const v3 = v2.replace('about the order', 'about the count');
  scratch((dir) => {
    const { check: first, ledger } = recordThenCheck(dir, v1, v2, 'Decision: R1 Source amended in `Rules:` — why: the user said so — cost if wrong: one round\n');
    assert.equal(first.status, 0, first.out);
    const specPath = join(dir, 'spec.md');
    writeFileSync(specPath, v3);
    const second = lock(dir, 'check', specPath, ledger);
    assert.equal(second.status, 1, second.out);
  });
});

// Contract: rules written in a shape close to I1 never leave the lock at `none` in silence: a `- R<n>` bullet under a label that is not exactly `Rules:` (bold, bulleted, with a note after it), under `Rules:` at a smaller indentation, or after a fence left open is either locked or refused with 64.
// Breaks when: the parser only recognizes the exact line `Rules:` and the bullets indented at least as deep, so these specs record `Rules lock: none` and any change to their rules passes `check` with 0.
// Not covered by: test/rules-lock.test.mjs writes every Rules: field in the exact I1 shape.
test('L1: an R<n> rule the script does not read as a rule is never locked as none in silence', { todo: 'L1 (audit 3a), low: open; today each shape records "Rules lock: none" and check exits 0 after the promise changed' }, () => {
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
test('L2: a legacy Rules: label over bullets without any R<n> id runs as before, as Rules lock: none', { todo: 'L2 (audit 3a), low: open; today record and check exit 64' }, () => {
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
test('L3: a Decision: on another subject that quotes Rules: in passing accepts no rule change', { todo: 'L3 (audit 3a), low: open; today the check exits 0' }, () => {
  const before = specWith(['   Rules:', '   - R1 For every sequence of deletes, the store holds the tasks not deleted.', '     Source: the PRD', '     Limits: none']);
  scratch((dir) => {
    const { check } = recordThenCheck(dir, before, before.replace('the PRD', 'an old ticket'),
      'Decision: glob test/** added to the perimeter (Rules: untouched) — why: missed — cost if wrong: none\n');
    assert.equal(check.status, 1, check.out);
  });
});
