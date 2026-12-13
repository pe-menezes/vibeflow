// rules-lock.mjs, the lock on a spec's rules (I4 of the oracle-laws spec): `record` appends a
// `Rules lock:` line to the loop ledger, `check` compares the spec with the last one.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { hermeticEnv, runScript } from './loop-helpers.mjs';

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), 'fixtures/rules-lock');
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
const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

const RULE_1 = [
  '   - R1 For every sequence of creates and deletes, the store holds exactly the tasks created and not yet deleted.',
  '     Source: the PRD, section "Deleting a task"',
  '     Limits: says nothing about the order in which the store lists the tasks',
];
const RULE_2 = [
  '   - R2 For every   task id, deleting it twice leaves the store as deleting it once.',
  '     Source: decision of the user, 11/12',
  '     Limits: says nothing about the reply of the second delete',
];

function spec({ rule1 = RULE_1, rule2 = RULE_2, extra = [] } = {}) {
  return [
    '# Spec: tasks',
    '',
    '## Definition of Done',
    '',
    '1. Deleting a task removes it from the store — `test/deleteTask.test.js` passes.',
    '   Scenarios:',
    '   WHEN the task exists THE SYSTEM SHALL remove it and return ok',
    '   Rules:',
    ...rule1,
    ...rule2,
    ...extra,
    '2. The suite passes.',
    '',
    '## Scope',
    '',
    'Deleting.',
    '',
  ].join('\n');
}

// The normalized text of a rule: each line without the spaces at its ends, inner runs of spaces
// joined into one, the lines joined with \n.
const normalize = (lines) => lines.map((line) => line.trim().replace(/\s+/g, ' ')).join('\n');

function lockLine(ledger) {
  return readFileSync(ledger, 'utf8').split('\n').filter((line) => line.startsWith('Rules lock:')).at(-1);
}

// --- record ---

test('record appends the full hash and a short hash per rule, by id', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec());
    const result = run(dir, 'record', specPath, ledger);
    assert.equal(result.status, 0, result.out);
    const full = sha(`${normalize(RULE_1)}\n${normalize(RULE_2)}`);
    const expected = `Rules lock: ${full} — R1 ${sha(normalize(RULE_1)).slice(0, 8)} · R2 ${sha(normalize(RULE_2)).slice(0, 8)}`;
    assert.equal(lockLine(ledger), expected);
    assert.ok(result.stdout.includes(expected), result.out);
  });
});

test('record only appends: every byte already in the ledger stays, a missing final newline included', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec());
    for (const before of ['# Ledger\n\nRules lock: none\nDecision: x — why: y — cost if wrong: z\n', '# Ledger\nlast line without newline', '']) {
      writeFileSync(ledger, before);
      const bytes = readFileSync(ledger);
      const result = run(dir, 'record', specPath, ledger);
      assert.equal(result.status, 0, result.out);
      const after = readFileSync(ledger);
      assert.ok(after.length > bytes.length, 'the ledger grew');
      assert.deepEqual(after.subarray(0, bytes.length), bytes, `the bytes before stay as they were: ${JSON.stringify(before)}`);
      const added = after.subarray(bytes.length).toString('utf8');
      const expectedPrefix = before === '' || before.endsWith('\n') ? 'Rules lock: ' : '\nRules lock: ';
      assert.ok(added.startsWith(expectedPrefix), `only a lock line is added: ${JSON.stringify(added)}`);
      assert.ok(added.endsWith('\n'));
      assert.equal(added.trim().split('\n').length, 1, 'one line');
    }
  });
});

test('record twice keeps both lock lines, and creates a ledger (and its folder) that does not exist', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, '.vibeflow/loop/feature.md');
    writeFileSync(specPath, spec());
    assert.equal(run(dir, 'record', specPath, ledger).status, 0);
    assert.ok(existsSync(ledger));
    assert.equal(run(dir, 'record', specPath, ledger).status, 0);
    const lines = readFileSync(ledger, 'utf8').split('\n').filter((line) => line.startsWith('Rules lock:'));
    assert.equal(lines.length, 2);
    assert.equal(lines[0], lines[1]);
  });
});

test('a spec without Rules: records "Rules lock: none"', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, '# Spec\n\n## Definition of Done\n\n1. It works — `npm test` passes.\n');
    assert.equal(run(dir, 'record', specPath, ledger).status, 0);
    assert.equal(lockLine(ledger), 'Rules lock: none');
  });
});

test('a Rules: field inside a code fence is an example, not a rule of the spec', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, ['# Spec', '', '```', 'Rules:', '- R1 For every <domain>, <promise>.', '  Source: <source>', '  Limits: <limits>', '```', ''].join('\n'));
    assert.equal(run(dir, 'record', specPath, ledger).status, 0);
    assert.equal(lockLine(ledger), 'Rules lock: none');
  });
});

test('a property line written before Rules: is counted and never locked', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, [
      '# Spec', '', '## Definition of Done', '',
      '1. Sorting keeps every item — `test/sort.test.js` passes.',
      '   for any list xs, sort(xs) is a permutation of xs',
      '   - For any list xs, sort(sort(xs)) equals sort(xs)',
      '2. The suite passes.', '',
      '## Context', '',
      'for any reader, this line is prose outside the DoD.', '',
    ].join('\n'));
    assert.equal(run(dir, 'record', specPath, ledger).status, 0);
    assert.equal(lockLine(ledger), 'Rules lock: none (2 property line(s) written before Rules:, not locked)');
    assert.equal(run(dir, 'check', specPath, ledger).status, 0);
  });
});

// --- the I5 fixtures ---

test('the real slugify spec (v1.16, no Rules:) records "Rules lock: none" and its check passes', () => {
  scratch((dir) => {
    const ledger = join(dir, 'ledger.md');
    const specPath = join(FIXTURES, 'slugify-v1.16.md');
    const record = run(dir, 'record', specPath, ledger);
    assert.equal(record.status, 0, record.out);
    assert.equal(lockLine(ledger), 'Rules lock: none');
    const check = run(dir, 'check', specPath, ledger);
    assert.equal(check.status, 0, check.out);
  });
});

test('the slugify variant with a property line records the count and its check passes', () => {
  scratch((dir) => {
    const ledger = join(dir, 'ledger.md');
    const specPath = join(FIXTURES, 'slugify-legacy-property.md');
    const record = run(dir, 'record', specPath, ledger);
    assert.equal(record.status, 0, record.out);
    assert.equal(lockLine(ledger), 'Rules lock: none (1 property line(s) written before Rules:, not locked)');
    const check = run(dir, 'check', specPath, ledger);
    assert.equal(check.status, 0, check.out);
  });
});

// --- check ---

test('check passes when the hash matches, also after spaces moved at the ends and inside lines', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec());
    run(dir, 'record', specPath, ledger);
    assert.equal(run(dir, 'check', specPath, ledger).status, 0);
    const respaced = RULE_1.map((line) => `${line.replace('the store holds', 'the store    holds')}  `);
    writeFileSync(specPath, spec({ rule1: respaced }).replace(/\n/g, '\r\n'));
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 0, result.out);
  });
});

for (const [where, index, from, to] of [
  ['promise', 0, 'exactly the tasks', 'the tasks'],
  ['Source:', 1, 'the PRD', 'an old ticket'],
  ['Limits:', 2, 'the order', 'the count'],
]) {
  test(`check exits 1 and names the rule when its ${where} changed`, () => {
    scratch((dir) => {
      const specPath = join(dir, 'spec.md');
      const ledger = join(dir, 'ledger.md');
      writeFileSync(specPath, spec());
      run(dir, 'record', specPath, ledger);
      const changed = RULE_1.map((line, i) => (i === index ? line.replace(from, to) : line));
      assert.notDeepEqual(changed, RULE_1);
      writeFileSync(specPath, spec({ rule1: changed }));
      const result = run(dir, 'check', specPath, ledger);
      assert.equal(result.status, 1, result.out);
      assert.match(result.stdout, /^changed: R1$/m);
      assert.doesNotMatch(result.stdout, /R2/);
    });
  });
}

// D1 (fix 1, addendum): a rule runs to the next bullet, the next DoD field label (Scenarios:,
// Rules:, Risk code:, Documents to read:), the next numbered DoD item or the next heading; any
// other line, a "Note:" or free text, in any column, stays inside the rule.
for (const [where, note] of [
  ['at the dash column', '   Note: approved in the review'],
  ['deeper than the dash', '       Note: approved in the review'],
  ['in column 0', 'Note: approved in the review'],
]) {
  test(`a Note: line ${where} keeps the Source: and Limits: after it inside the rule`, () => {
    scratch((dir) => {
      const specPath = join(dir, 'spec.md');
      const ledger = join(dir, 'ledger.md');
      const rule = [
        '   - R1 For every sequence of creates and deletes, the store holds exactly the tasks created and not yet deleted.',
        note,
        '   Source: the PRD, section "Deleting a task"',
        '   Limits: says nothing about the order in which the store lists the tasks',
      ];
      writeFileSync(specPath, spec({ rule1: rule, rule2: [] }));
      assert.equal(run(dir, 'record', specPath, ledger).status, 0);
      for (const [from, to] of [['the order', 'the count'], ['the PRD', 'an old ticket'], ['in the review', 'by nobody']]) {
        writeFileSync(specPath, spec({ rule1: rule.map((line) => line.replace(from, to)), rule2: [] }));
        const result = run(dir, 'check', specPath, ledger);
        assert.equal(result.status, 1, `${from}: ${result.out}`);
        assert.match(result.stdout, /^changed: R1$/m);
      }
    });
  });
}

test('the DoD field labels end a rule: Risk code: and Documents to read: are not part of it', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    const tail = ['   Risk code: src/store.js', '   Documents to read: docs/store.md'];
    writeFileSync(specPath, spec({ rule2: [], extra: tail }));
    assert.equal(run(dir, 'record', specPath, ledger).status, 0);
    writeFileSync(specPath, spec({ rule2: [], extra: tail.map((line) => line.replace('store', 'db')) }));
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 0, result.out);
  });
});

// RA1 (fix 2): a numbered line ends the block only as the next DoD item, at the column of the
// Rules: label or left of it; deeper than the label, inside a rule, it is text of the rule.
test('a numbered list deeper than the Rules: label is part of the rule, with the Source: and Limits: after it', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    const rule = [
      '   - R1 For every sequence of deletes, the store holds the tasks not deleted, in two cases:',
      '     1. a task deleted twice stays deleted',
      '     2. a task never created is not-found',
      '     Source: the PRD',
      '     Limits: says nothing about the order',
    ];
    writeFileSync(specPath, spec({ rule1: rule, rule2: [] }));
    assert.equal(run(dir, 'record', specPath, ledger).status, 0);
    assert.equal(lockLine(ledger).split(' — ')[1], `R1 ${sha(normalize(rule)).slice(0, 8)}`);
    for (const [from, to] of [['stays deleted', 'comes back'], ['the PRD', 'an old ticket'], ['the order', 'the count']]) {
      writeFileSync(specPath, spec({ rule1: rule.map((line) => line.replace(from, to)), rule2: [] }));
      const result = run(dir, 'check', specPath, ledger);
      assert.equal(result.status, 1, `${from}: ${result.out}`);
      assert.match(result.stdout, /^changed: R1$/m);
    }
  });
});

test('--help and the README say the column at which a numbered line ends the block (RA1)', () => {
  scratch((dir) => {
    const help = flat(run(dir, '--help').stdout);
    assert.match(help, /[Aa] numbered line ends the block only at the column of the Rules: label or left of it; deeper, inside a rule, it is text of the rule/);
  });
  const detail = /`rules-lock\.mjs` in detail:.*$/m.exec(readFileSync(join(LOOP, 'README.md'), 'utf8'))?.[0] ?? '';
  assert.match(flat(detail), /[Aa] numbered line ends the block only at the column of the `Rules:` label or left of it; deeper, inside a rule, it is text of the rule/);
});

for (const [where, pad] of [['column 0', ''], ['column 3', '   ']]) {
  test(`the next DoD item at the column of the Rules: label (${where}) still ends the block`, () => {
    scratch((dir) => {
      const specPath = join(dir, 'spec.md');
      const ledger = join(dir, 'ledger.md');
      const text = (last) => [
        '# Spec: tasks', '', '## Definition of Done', '',
        `${pad}1. Deleting a task removes it from the store.`,
        `${pad}Rules:`,
        `${pad}- R1 For every sequence of deletes, the store holds the tasks not deleted.`,
        `${pad}  Source: the PRD`,
        `${pad}  Limits: none`,
        `${pad}2. ${last}`,
        '', '## Scope', '', 'Deleting.', '',
      ].join('\n');
      writeFileSync(specPath, text('The suite passes.'));
      assert.equal(run(dir, 'record', specPath, ledger).status, 0);
      writeFileSync(specPath, text('The whole suite passes, twice.'));
      const result = run(dir, 'check', specPath, ledger);
      assert.equal(result.status, 0, result.out);
    });
  });
}

// RB1 (part 5b): a numbered line deeper than the label, written before the first rule, is text
// of the block, so the rules below it stay in the lock.
// Breaks when: `feed` ends the block at any numbered line while the block has no rule yet
// (`|| block.rules.length === 0` back in the end condition): record writes "Rules lock: none".
test('RB1: a numbered line deeper than the Rules: label before the first rule keeps R1 in the lock', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    const text = (limits) => spec({ rule1: ['     1. read the case below', ...RULE_1.map((line) => line.replace('the order', limits))], rule2: [] });
    writeFileSync(specPath, text('the order'));
    const record = run(dir, 'record', specPath, ledger);
    assert.equal(record.status, 0, record.out);
    assert.doesNotMatch(record.stdout, /^ignored:/m);
    assert.match(lockLine(ledger), /^Rules lock: [0-9a-f]{64} — R1 [0-9a-f]{8}$/);
    writeFileSync(specPath, text('the count'));
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /^changed: R1$/m);
  });
});

// RA3 (part 5b): in a DoD written as bullets, the next DoD bullet ends the Rules: block: at the
// column of a "- Rules:" label or left of it, or left of a "Rules:" label, and left of every rule's dash.
// Breaks when: only a numbered line, a field label or a heading ends the block, so the next DoD
// bullet is read as a bullet without an id under Rules: and record exits 64.
for (const [shape, label, dash] of [['"- Rules:" label', '  - Rules:', '    '], ['"Rules:" label', '  Rules:', '  ']]) {
  test(`RA3: in a DoD written as bullets, the next DoD bullet ends a ${shape} block`, () => {
    scratch((dir) => {
      const specPath = join(dir, 'spec.md');
      const ledger = join(dir, 'ledger.md');
      const text = (limits, last) => [
        '# Spec', '', '## Definition of Done', '',
        '- Deleting works — tests pass.',
        label,
        `${dash}- R1 For every sequence of deletes, the store holds the tasks not deleted.`,
        `${dash}  Source: the PRD`,
        `${dash}  Limits: ${limits}`,
        `- ${last}`,
        '', '## Scope', '', 'Deleting.', '',
      ].join('\n');
      writeFileSync(specPath, text('none', 'The suite passes.'));
      const record = run(dir, 'record', specPath, ledger);
      assert.equal(record.status, 0, record.out);
      assert.match(lockLine(ledger), /^Rules lock: [0-9a-f]{64} — R1 [0-9a-f]{8}$/);
      writeFileSync(specPath, text('none', 'The whole suite passes, twice.'));
      assert.equal(run(dir, 'check', specPath, ledger).status, 0, 'the next DoD bullet is not part of R1');
      writeFileSync(specPath, text('the order', 'The suite passes.'));
      const result = run(dir, 'check', specPath, ledger);
      assert.equal(result.status, 1, result.out);
      assert.match(result.stdout, /^changed: R1$/m);
    });
  });
}

// RA3 (part 5b), the other side: a bullet without an id at a rule's dash column is still a
// malformed rule, even when that column is the label's.
// Breaks when: the RA3 condition ends the block at the label's column without asking that the
// bullet sit left of every rule's dash, so "- **R2** ..." under "- Rules:" leaves the lock in silence.
test('RA3: a bullet without an id at the dash column of the rules still exits 64', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, [
      '# Spec', '', '## Definition of Done', '',
      '- Rules:',
      '- R1 For every sequence of deletes, the store holds the tasks not deleted.',
      '  Source: the PRD',
      '- **R2** For every task id, deleting it twice equals deleting it once.',
      '', '## Scope', '', 'Deleting.', '',
    ].join('\n'));
    const record = run(dir, 'record', specPath, ledger);
    assert.equal(record.status, 64, record.out);
    assert.match(record.stderr, /spec\.md:8: a line under Rules: that is not a rule/);
  });
});

// The DoD shapes of the fix round of part 5b: the auditor's scenarios, with R1 and R2 under the
// body of a "1." or "- " DoD item; the body starts at line 5 of the spec.
const RULE_A = (pad) => [`${pad}- R1 For every sequence of deletes, the store holds the tasks not deleted.`, `${pad}  Source: the PRD`, `${pad}  Limits: none`];
const RULE_B = (pad) => [`${pad}- R2 For every task id, deleting it twice equals deleting it once.`, `${pad}  Source: the PRD`, `${pad}  Limits: none`];
const dodSpec = (body, tail = ['2. The suite passes.']) => ['# Spec', '', '## Definition of Done', '', ...body, ...tail, '', '## Scope', '', 'Deleting.', ''].join('\n');

// A1 (5b audit): a bullet without an id between the label and the first rule is under Rules:, so
// the block mixes it with rules and exits 64, as at e56e2a3; it never closes the block empty.
// Breaks when: the RA3 end condition holds with no rule yet (`block.rules.length > 0 &&` dropped).
for (const [shape, body, tail, at] of [
  ['"- Rules:" with a bullet at its column (E5)', ['- Deleting works.', '  - Rules:', '  - see the PRD for the two rules', ...RULE_A('    '), ...RULE_B('    ')], ['- The suite passes.'], 7],
  ['"Rules:" with a bullet left of it (E6)', ['1. Deleting works.', '   Rules:', ' - see the PRD', ...RULE_A('   ')], undefined, 7],
]) {
  test(`A1: a bullet without an id before the first rule, ${shape}, exits 64 and never records "none"`, () => {
    scratch((dir) => {
      const specPath = join(dir, 'spec.md');
      const ledger = join(dir, 'ledger.md');
      writeFileSync(specPath, dodSpec(body, tail));
      const record = run(dir, 'record', specPath, ledger);
      assert.equal(record.status, 64, record.out);
      assert.doesNotMatch(record.stdout, /^ignored:/m);
      assert.match(record.stderr, new RegExp(`spec\\.md:${at}: a line under Rules: that is not a rule`));
      assert.equal(existsSync(ledger), false, 'no lock line is written');
    });
  });
}

// A2 (5b audit): a "- R<n>" bullet of the DoD left outside every Rules: block, because a bullet
// without an id ended the block before it, exits 64 in record and in check, naming its line.
// Breaks when: parseSpec reads a rule bullet outside a block as plain text again, so record
// locks only the rules above the closing bullet and a change to the one below passes check with 0.
for (const [shape, body, tail, at, id] of [
  ['a bullet left of a "Rules:" label at column 3 between R1 and R2 (E3)', ['1. Deleting works.', '   Rules:', ...RULE_A('   '), ' - a stray bullet left of the label', ...RULE_B('   ')], undefined, 11, 'R2'],
  ['a "- Note:" bullet at the column of "- Rules:" between R1 and R2 (E7)', ['1. Deleting works.', '   - Scenarios:', '     WHEN the task exists THE SYSTEM SHALL remove it', '   - Rules:', ...RULE_A('     '), '   - Note: reviewed by the user', ...RULE_B('     ')], undefined, 13, 'R2'],
  ['a bullet left of a "Rules:" label at column 2 between R1 and R2 (E14)', ['- Deleting works.', '  Rules:', ...RULE_A('  '), ' - a bullet at col1 (left of plain label)', ...RULE_B('  ')], ['- The suite passes.'], 11, 'R2'],
  ['"- **R2**" at the column of "- Rules:", left of the dash of R1 (E17)', ['- Deleting works.', '- Rules:', ...RULE_A('  '), '- **R2** For every task id, deleting it twice equals deleting it once.'], ['- The suite passes.'], 10, 'R2'],
]) {
  test(`A2: a rule outside every Rules: block exits 64 in record and check, ${shape}`, () => {
    scratch((dir) => {
      const specPath = join(dir, 'spec.md');
      const ledger = join(dir, 'ledger.md');
      writeFileSync(specPath, dodSpec(body, tail));
      const record = run(dir, 'record', specPath, ledger);
      assert.equal(record.status, 64, record.out);
      const named = new RegExp(`spec\\.md:${at}: rule ${id} sits outside every Rules: block`);
      assert.match(record.stderr, named);
      assert.equal(existsSync(ledger), false, 'no lock line is written');
      writeFileSync(ledger, 'Rules lock: none\n');
      const check = run(dir, 'check', specPath, ledger);
      assert.equal(check.status, 64, check.out);
      assert.match(check.stderr, named);
    });
  });
}

// N1 (5b re-audit 1): outside the DoD of a spec that has a DoD heading, a Rules: block is locked
// too, so the A2 shape there (a bullet without an id ends the block between R1 and R2) exits 64
// in record and check, naming R2's line, as the base did; the lock never loses a rule in silence.
// Breaks when: the loose-rule refusal is gated on the DoD again (`inDod && orphan` in parseSpec).
test('N1: a rule left outside a Rules: block outside the DoD, in a spec with a DoD heading, exits 64', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, ['# Spec', '', '## Definition of Done', '', '1. The suite passes.', '', '## Notes', '', '1. Deleting works.', '   Rules:', ...RULE_A('   '), ' - a stray bullet left of the label', ...RULE_B('   '), ''].join('\n'));
    const record = run(dir, 'record', specPath, ledger);
    assert.equal(record.status, 64, record.out);
    const named = /spec\.md:15: rule R2 sits outside every Rules: block/;
    assert.match(record.stderr, named);
    assert.equal(existsSync(ledger), false, 'no lock line is written');
    writeFileSync(ledger, 'Rules lock: none\n');
    const check = run(dir, 'check', specPath, ledger);
    assert.equal(check.status, 64, check.out);
    assert.match(check.stderr, named);
  });
});

// L1 (5b audit): --help, the script's own output, says that a "- R<n>" bullet after a bullet that
// ended the block is a rule left outside its block that exits 64.
// Breaks when: the top paragraph of --help loses the sentence on the rule left outside its block.
test('L1: --help says a rule after a bullet that ended the block exits 64', () => {
  scratch((dir) => {
    const help = flat(run(dir, '--help').stdout);
    assert.match(help, /Before the first rule it is under the label\. A "- R<n>" bullet after a bullet that ended the block, before the next heading, DoD field label or numbered item, is a rule left outside its block and exits 64 with its line/);
  });
});

// A2, the other side (decision of 13/12, 18:06): a "- R1" bullet in the DoD with no Rules: label
// above it is the label of a test case, not a rule, as in vibeflow-agnostico.md:352; it records "none".
// Breaks when: every "- R<n>" bullet of the DoD outside a Rules: block exits 64, not only one below a block a bullet ended.
test('A2: a "- R<n>" bullet in a DoD with no Rules: label is not a rule, and the lock is none', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, dodSpec(['1. The cases below pass.', '   - R1 an empty store returns an empty list', '   - R2 one task returns a list of one'], ['- R3 the suite passes.']));
    const record = run(dir, 'record', specPath, ledger);
    assert.equal(record.status, 0, record.out);
    assert.doesNotMatch(record.stdout, /^ignored:/m);
    assert.equal(lockLine(ledger), 'Rules lock: none');
    assert.equal(run(dir, 'check', specPath, ledger).status, 0);
  });
});

// RH1 and RA3 (part 5b): --help says where the bullet that ends a rule sits, and that the next
// DoD bullet ends the block.
// Breaks when: the top paragraph of --help goes back to "up to the next bullet" with no column.
test('--help says a bullet deeper than the dash is text of the rule, and where a DoD bullet ends the block', () => {
  scratch((dir) => {
    const help = flat(run(dir, '--help').stdout);
    assert.match(help, /up to the next bullet at the dash's column or left of it \(a bullet deeper than the dash is text of the rule\)/);
    assert.match(help, /A bullet without an id ends the block when it sits left of every rule's dash and at the column of a "- Rules:" label or left of it, or left of a "Rules:" label: it is the next DoD item\./);
  });
});

test('check names a rule that came in and one that went out', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec());
    run(dir, 'record', specPath, ledger);
    const rule3 = ['   - R3 For every task, its id never changes.', '     Source: the PRD', '     Limits: none'];
    writeFileSync(specPath, spec({ rule2: rule3 }));
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /^added: R3$/m);
    assert.match(result.stdout, /^removed: R2$/m);
    assert.doesNotMatch(result.stdout, /^changed: R1$/m);
  });
});

test('a Rules: field that appears after a "none" lock is a change: its rules came in', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(ledger, '# Ledger\nRules lock: none\n');
    writeFileSync(specPath, spec());
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /^added: R1$/m);
    assert.match(result.stdout, /^added: R2$/m);
  });
});

test('a Decision: line citing Rules: after the last lock lets the change pass', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec());
    run(dir, 'record', specPath, ledger);
    writeFileSync(specPath, spec({ rule1: RULE_1.map((line) => line.replace('the PRD', 'an old ticket')) }));
    writeFileSync(ledger, `${readFileSync(ledger, 'utf8')}Decision: amend R1 in \`Rules:\` — why: the user said so — cost if wrong: one round\n`);
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /^changed: R1$/m, 'it still says what changed');
    assert.ok(result.stdout.includes(`Run now: rules-lock.mjs record ${specPath} ${ledger}`), `it says the lock is recorded again now: ${result.out}`);
  });
});

test('a Decision: accepts only the rules it names: another rule changed with it exits 1, by id', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec());
    run(dir, 'record', specPath, ledger);
    writeFileSync(specPath, spec({
      rule1: RULE_1.map((line) => line.replace('the PRD', 'an old ticket')),
      rule2: RULE_2.map((line) => line.replace('the second delete', 'the first delete')),
    }));
    writeFileSync(ledger, `${readFileSync(ledger, 'utf8')}Decision: amend R1 in \`Rules:\` — why: the user said so — cost if wrong: one round\nDecision: R10 in \`Rules:\` is out — why: x — cost if wrong: y\n`);
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /^changed: R2$/m);
    assert.match(result.stdout, /R2/, 'the rule no decision names is named in the verdict');
    assert.doesNotMatch(result.stdout, /Run now:/);
  });
});

test('a Rules: label with no R<n> bullet is ignored, said in one line, and the lock is none', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, '# Spec\n\n## Context\n\n**Rules:** the house ones\n- a user deletes only their own tasks\n\n## Definition of Done\n\n1. It works — `npm test` passes.\n');
    const result = run(dir, 'record', specPath, ledger);
    assert.equal(result.status, 0, result.out);
    assert.equal(lockLine(ledger), 'Rules lock: none');
    assert.match(result.stdout, /^ignored: \S*spec\.md:5 "\*\*Rules:\*\* the house ones" has no "- R<n>" bullet under it, so it is not a rules field$/m);
    const check = run(dir, 'check', specPath, ledger);
    assert.equal(check.status, 0, check.out);
  });
});

test('a fence closes only on its own marker: a longer fence holding a short one stays an example', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, ['# Spec', '', '````markdown', '```', 'Rules:', '- R1 For every <domain>, <promise>.', '```', '````', ''].join('\n'));
    const result = run(dir, 'record', specPath, ledger);
    assert.equal(result.status, 0, result.out);
    assert.equal(lockLine(ledger), 'Rules lock: none');
  });
});

test('a Decision: line before the last lock, or one that does not cite Rules:, does not count', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec());
    writeFileSync(ledger, 'Decision: amend `Rules:` — why: before the lock — cost if wrong: none\n');
    run(dir, 'record', specPath, ledger);
    writeFileSync(ledger, `${readFileSync(ledger, 'utf8')}Decision: the glob was missed — why: perimeter — cost if wrong: none\nNote: Rules: changed\n`);
    writeFileSync(specPath, spec({ rule1: RULE_1.map((line) => line.replace('the order', 'the count')) }));
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /^changed: R1$/m);
  });
});

test('only the last lock counts: a newer record after a decision is the new reference', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec());
    run(dir, 'record', specPath, ledger);
    writeFileSync(specPath, spec({ rule1: RULE_1.map((line) => line.replace('the PRD', 'an old ticket')) }));
    run(dir, 'record', specPath, ledger);
    assert.equal(run(dir, 'check', specPath, ledger).status, 0);
    writeFileSync(specPath, spec());
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /^changed: R1$/m);
  });
});

test('a ledger with no Rules lock line exits 1 with "no Rules lock recorded"', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec());
    writeFileSync(ledger, '# Ledger\nDecision: amend `Rules:` — why: x — cost if wrong: y\n');
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /^no Rules lock recorded$/m);
  });
});

test('a spec that loses its rules after the lock names each one as removed', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec());
    run(dir, 'record', specPath, ledger);
    writeFileSync(specPath, spec({ rule1: [], rule2: [] }).replace('   Rules:\n', ''));
    const result = run(dir, 'check', specPath, ledger);
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /^removed: R1$/m);
    assert.match(result.stdout, /^removed: R2$/m);
  });
});

// RA2 (part 5b): a change that carries no rule id is never accepted, Decision: or not.
// Breaks when: check accepts whenever no id is left open, without asking for at least one id, so
// a lock without per-rule hashes and a spec that lost every rule pass with 0 and a "Run now:" line.
test('RA2: a lock without per-rule hashes and a spec that lost every rule exits 1, even with a Decision:', () => {
  for (const decision of ['', 'Decision: amended `Rules:` — why: the user said so — cost if wrong: one round\n']) {
    scratch((dir) => {
      const specPath = join(dir, 'spec.md');
      const ledger = join(dir, 'ledger.md');
      writeFileSync(specPath, spec({ rule1: [], rule2: [] }).replace('   Rules:\n', ''));
      writeFileSync(ledger, `Rules lock: ${'a'.repeat(64)}\n${decision}`);
      const result = run(dir, 'check', specPath, ledger);
      assert.equal(result.status, 1, result.out);
      assert.doesNotMatch(result.stdout, /^Run now:/m);
      assert.match(result.stdout, /with no Decision: line that cites Rules:/);
    });
  }
});

// --- errors in the call ---

test('a missing argument, an unknown command, or an unreadable spec or ledger exits 64', () => {
  scratch((dir) => {
    const specPath = join(dir, 'spec.md');
    const ledger = join(dir, 'ledger.md');
    writeFileSync(specPath, spec());
    mkdirSync(join(dir, 'a-folder'));
    for (const args of [
      [],
      ['record'],
      ['record', specPath],
      ['check', specPath],
      ['lock', specPath, ledger],
      ['record', join(dir, 'missing.md'), ledger],
      ['check', join(dir, 'missing.md'), ledger],
      ['check', specPath, join(dir, 'missing-ledger.md')],
      ['record', specPath, join(dir, 'a-folder')],
      ['check', join(dir, 'a-folder'), ledger],
    ]) {
      const result = run(dir, ...args);
      assert.equal(result.status, 64, `${args.join(' ')}: ${result.out}`);
      assert.match(result.stderr, /rules-lock/, 'the error line names the script');
    }
    assert.ok(!existsSync(ledger), 'no call that failed wrote a ledger');
  });
});

test('--help answers with the usage and the exit codes', () => {
  scratch((dir) => {
    const result = run(dir, '--help');
    assert.equal(result.status, 0);
    assert.match(result.stdout, /usage: rules-lock\.mjs record <spec> <ledger>/);
    assert.match(result.stdout, /exit 0 .*· 1 .*· 64 /);
  });
});

// --- where the loop reads the lock ---

const LOOP = join(dirname(fileURLToPath(import.meta.url)), '../plugins/vibeflow/skills/implement/loop');
const flat = (text) => text.replace(/\s+/g, ' ');

test('the orchestrator records the lock at each part\'s dispatch and checks it at every outside check', () => {
  const text = readFileSync(join(LOOP, 'orchestrator.md'), 'utf8');
  const dispatch = /^6\. Record the part's base.*$/m.exec(text)?.[0] ?? '';
  assert.match(dispatch, /`scripts\/rules-lock\.mjs record <spec> <ledger>`/, 'record at dispatch, in the step that records the base');
  const outside = flat(text.slice(text.indexOf('## Outside check'), text.indexOf('## Round commits')));
  assert.match(outside, /`scripts\/rules-lock\.mjs check <spec> <ledger>`/, 'check at the outside check');
  assert.match(outside, /Exit 1 stops the round/, 'exit 1 stops the round');
  assert.match(outside, /`Decision:` line that cites `Rules:`/, 'the way out is a Decision: line citing Rules:');
  // D2 and L3 (decisions of 18:29): the Decision: names the ids, and record runs again right after it
  assert.match(outside, /`Decision:` line that cites `Rules:` and names the id of each rule that changed, came in or went out/, 'the Decision: format, at the outside check');
  assert.match(outside, /right after that `Decision:` line, run `scripts\/rules-lock\.mjs record <spec> <ledger>` again, and the new lock is the reference/, 'record again after the Decision:');
});

test('a spec amendment that changes a rule is recorded with the Decision: format and a new lock (L5)', () => {
  const text = flat(readFileSync(join(LOOP, 'orchestrator.md'), 'utf8'));
  const step = /1\. Route each finding\..*?(?= 2\. Write the fix briefing)/.exec(text)?.[0] ?? '';
  assert.ok(step, 'orchestrator.md has the Fix loop step 1');
  assert.match(step, /an amendment that changes a rule writes a `Decision:` line that cites `Rules:` and names the id of each rule that changed, came in or went out, then runs `scripts\/rules-lock\.mjs record <spec> <ledger>` again/);
});

test('the README says the Decision: format and the record after it, in the rules-lock row and in detail', () => {
  const text = flat(readFileSync(join(LOOP, 'README.md'), 'utf8'));
  const row = text.split('|').map((cell) => cell.trim());
  const at = row.findIndex((cell) => cell.startsWith('`rules-lock.mjs record'));
  assert.ok(at !== -1, 'the README has the rules-lock row');
  assert.match(row[at + 2], /a `Decision:` line that cites `Rules:` and names the id of each rule that changed accepts those rules only; `record` runs again right after it$/);
  const detail = /`rules-lock\.mjs` in detail:.*$/.exec(text)?.[0] ?? '';
  assert.match(detail, /`Source:` and `Limits:` at the column of the dash belong to the rule/, 'D1 in the detail');
  assert.match(detail, /accepts only the rules it names: it starts the line, cites `Rules:` and names the id of each rule that changed, came in or went out; the orchestrator runs `record` again right after it, so the next change needs a decision of its own/, 'L3 and D2 in the detail');
  assert.match(detail, /A `Rules:` label with no `- R<n>` bullet under it is not a rules field: the spec records `Rules lock: none` and the output names the label it ignored/, 'L2 in the detail');
  assert.match(detail, /a code fence left open exits 64 with its line/, 'L1 in the detail');
});

test('the PR body has a Rules section read from each part\'s last report, in a table, and says when the spec has none', () => {
  const raw = readFileSync(join(LOOP, 'pr-body.md'), 'utf8');
  const template = /```markdown\n([\s\S]*?)\n```/.exec(raw)?.[1] ?? '';
  const section = template.split(/\n(?=## )/).find((part) => part.startsWith('## Rules\n')) ?? '';
  assert.ok(section, 'pr-body.md has "## Rules"');
  assert.match(section, /<!-- from: [^>]*### Rules[^>]*-->/, 'it names its source, the ### Rules section of the reports');
  assert.ok(section.includes('| Rule | Test | Sabotage case | Mutants killed | Mutants survived |'), 'the table header');
  assert.ok(section.includes('mutants: not run (<why>)'), 'the not-run line copied as it is');
  assert.match(section, /property \(written before `Rules:`, no id\)/, 'the old property line copied as it is');
  // L4: the lines copied below the table carry the part, as the table rows do
  assert.match(section, /^- <part>\.R<n> — <test> — sabotage case: <case \| missing> — mutants: not run \(<why>\)$/m, 'the not-run line carries the part');
  assert.match(section, /^- <part>\.property \(written before `Rules:`, no id\) — <test> — checked as a DoD criterion$/m, 'the old property line carries the part');
  assert.match(section, /<!-- from: [^>]*copied below the table as they are, each led by its part[^>]*-->/, 'the source comment says the part leads them');
  assert.ok(section.includes('The spec has no rules.'), 'the empty state');
  const at = (heading) => template.indexOf(`\n## ${heading}\n`);
  assert.ok(at('Findings') < at('Rules') && at('Rules') < at('Sabotage'), 'between Findings and Sabotage, as in the report');
});
