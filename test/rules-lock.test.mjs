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
  assert.ok(section.includes('The spec has no rules.'), 'the empty state');
  const at = (heading) => template.indexOf(`\n## ${heading}\n`);
  assert.ok(at('Findings') < at('Rules') && at('Rules') < at('Sabotage'), 'between Findings and Sabotage, as in the report');
});
