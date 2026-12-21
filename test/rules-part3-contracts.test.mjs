// Contracts of rules with an oracle, part 3b of the spec `oracle-laws`:
// - I5 in implement (phase 4) and gen-spec: compatibility with specs without
//   `Rules:` and with pre-`Rules:` property lines ("for any <input space>,
//   <invariant>");
// - A2: the executor role (roles/executor.md, plugins/vibeflow/agents/executor.md,
//   opencode/agents/executor.md) carries the no-library path (example tests that
//   cite the id);
// - B3: principles.md principle 6 attaches the four risk categories to "risk
//   code", not "the code a rule covers";
// - hotfix: when a spec rule or oracle test covers the bug's code, the
//   regression enters first as a sequence in the oracle and `## Deviations`
//   records why it missed the bug, without changing trace-doc vocabulary;
// - quick: a task changing code covered by a spec rule preserves the rule
//   and keeps its proof green;
// - prompt-pack (F6): carries the DoD's `Rules:` field together with the
//   phase-4 proof instruction, because the receiving agent reads nothing else.
// Each contract pins the clause to its end (not only its opening), so an
// exception appended at the end fails the test.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ');

const EDITIONS = (workflow) => ({
  shared: `plugins/vibeflow/skills/${workflow}/SKILL.md`,
  cursor: `cursor/skills/vibeflow-${workflow}/SKILL.md`,
  copilot: `copilot/github/prompts/vibeflow-${workflow}.prompt.md`,
});
const KIT = 'plugins/vibeflow/skills/implement/loop';
const ROLE_FILES = [
  `${KIT}/roles/executor.md`,
  'plugins/vibeflow/agents/executor.md',
  'opencode/agents/executor.md',
];

function section(content, heading) {
  const lines = content.split('\n');
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) return '';
  const level = /^#+/.exec(heading)[0].length;
  let inFence = false;
  let end = -1;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^\s*```/.test(lines[i])) {
      inFence = !inFence;
      continue;
    }
    if (!inFence && new RegExp(`^#{1,${level}}\\s`).test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

function dodItem(content) {
  const spec = section(content, '## The spec');
  const start = spec.indexOf('- **Definition of Done**');
  const end = spec.indexOf('\n- **', start + 1);
  return start === -1 ? '' : spec.slice(start, end === -1 ? undefined : end);
}

function after(text, opening, stops = ['.']) {
  const at = text.indexOf(opening);
  if (at === -1) return null;
  const rest = text.slice(at + opening.length);
  const ends = stops.map((s) => rest.indexOf(s)).filter((i) => i !== -1);
  return rest.slice(0, ends.length ? Math.min(...ends) : undefined);
}

function bodyWithoutFrontmatter(content) {
  if (!content.startsWith('---\n')) return content;
  const end = content.indexOf('\n---\n', 4);
  return end === -1 ? content : content.slice(end + 5);
}

// ------------------------------------------------------------ I5, implement

test('I5 (implement): phase 4 keeps specs without Rules: and pre-Rules: property lines running as before', () => {
  for (const [edition, path] of Object.entries(EDITIONS('implement'))) {
    const phase4 = flat(section(read(path), '## Phase 4: Implement'));
    assert.ok(phase4, `${edition}: Phase 4 present`);
    assert.equal(
      after(phase4, 'A spec without `Rules:`'),
      ' runs as before, with no oracle test',
      `${edition}: spec without Rules: clause, to its end`,
    );
    assert.equal(
      after(phase4, 'A property line in the form "for any <input space>, <invariant>"'),
      ' under a DoD check (written before `Rules:`) is proven as before: a property test where the project has a property-testing library, example tests where it has none, with no `Source:`, id or sabotage case required',
      `${edition}: pre-Rules: property line clause, to its end`,
    );
  }
});

// ------------------------------------------------------------ I5, gen-spec

test('I5 (gen-spec): rewriting a spec with a pre-Rules: property line converts it to Rules: and asks for its source', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const dod = flat(dodItem(read(path)));
    assert.ok(dod, `${edition}: Definition of Done item present`);
    assert.equal(
      after(dod, 'When rewriting a spec that carries a property line in the form "for any <input space>, <invariant>"'),
      ' (written before `Rules:`), convert it into `Rules:` and ask for its source in the self-check\'s round through the same `[NEEDS CLARIFICATION]` marker; nothing blocks the run',
      `${edition}: I5 rewrite conversion clause, to its end`,
    );
  }
});

// ------------------------------------------------------------ A2, executor role

test('A2: the executor role states the no-library example-tests path identically in all three files', () => {
  const bodies = ROLE_FILES.map((path) => bodyWithoutFrontmatter(read(path)));
  for (let i = 1; i < bodies.length; i += 1) {
    assert.equal(bodies[i], bodies[0], `${ROLE_FILES[i]} body differs from ${ROLE_FILES[0]}`);
  }
  for (const path of ROLE_FILES) {
    const line = read(path).split('\n').find((l) => l.includes('A rule of the spec (`Rules:`)'));
    assert.ok(line, `${path}: the rule line`);
    assert.equal(
      after(line, '* A rule of the spec (`Rules:`)'),
      " is proven by an oracle test with the rule's id in the test's name where the project has a property-testing library, or by example tests that cite its id and cover its edges where it has none, as the implement workflow describes it in its phase 4 (loop principle 7)",
      `${path}: executor rule line, to its end`,
    );
    assert.equal(
      after(line, 'For a rule the code already keeps'),
      ", the oracle test's sabotage case is the red that shows the check rejects a wrong observation",
      `${path}: the executor uses the oracle sabotage case for preservation, to the end of the sentence`,
    );
  }
});

// ------------------------------------------------------------ B3, principles.md

test('B3: principles.md principle 6 attaches the four risk categories directly to risk code', () => {
  const principles = read(`${KIT}/principles.md`);
  const line = principles.split('\n').find((l) => l.includes('Sabotage is done only by the auditor'));
  assert.ok(line, 'principles.md: sabotage line');
  assert.equal(
    after(line, '* Sabotage is done only by the auditor'),
    ', outside the mutation check on the code a rule covers, and only in risk code: money and totals, credentials and permissions, deleting or overwriting data, date and time boundaries',
    'principles.md: four risk categories attach to risk code, to the end of the sentence',
  );
});

// ------------------------------------------------------------ hotfix

test('hotfix: a bug in rule- or oracle-covered code enters the oracle first and records why it missed in Deviations', () => {
  const clauses = [];
  for (const [edition, path] of Object.entries(EDITIONS('hotfix'))) {
    const content = read(path);
    const time1 = flat(section(content, '## Time 1 — before touching code'));
    const rest = after(time1, "When a spec rule or an oracle test already covers the bug's code");
    assert.equal(
      rest,
      ", add the regression first as a sequence in that oracle (or, without a property-testing library, as an example test that cites the rule's id) so it fails before the fix, and record in `## Deviations` why the test missed it: the action sequence (in an example test, the case) did not reach the bug, the check (in an example test, the assertion) did not look at the effect, or a rule was missing",
      `${edition}/hotfix: oracle regression clause, to its end`,
    );
    clauses.push(rest);
    // Trace doc contractual vocabulary stays untouched.
    const doc = section(content, '## The trace doc');
    assert.ok(doc.includes('origin: session | prompt | third-party | resumed'), `${edition}: origin vocabulary intact`);
    assert.ok(doc.includes('status: verified | partial | halted(<condition>)'), `${edition}: status vocabulary intact`);
    assert.ok(doc.includes('oracle_type: specified | derived | metamorphic | implicit'), `${edition}: oracle_type vocabulary intact`);
    assert.ok(doc.includes('reproduction: real | synthetic | none'), `${edition}: reproduction vocabulary intact`);
    assert.ok(doc.includes('verification: red-green | not-run'), `${edition}: verification vocabulary intact`);
  }
  assert.equal(clauses[1], clauses[0], 'cursor hotfix matches shared');
  assert.equal(clauses[2], clauses[0], 'copilot hotfix matches shared');
});

// ------------------------------------------------------------ quick

test('quick: a task touching rule-covered code preserves the rule and keeps its proof green', () => {
  for (const [edition, path] of Object.entries(EDITIONS('quick'))) {
    const phase2 = flat(section(read(path), '## Phase 2: Generate the ephemeral spec'));
    assert.equal(
      after(phase2, 'A task that changes code covered by a spec rule'),
      ' preserves the rule and keeps its proof green (the oracle test or, without a property-testing library, the example tests that cite its id)',
      `${edition}/quick: rule-covered code line, to its end`,
    );
  }
});

// ------------------------------------------------------------ prompt-pack (F6)

test('prompt-pack (F6): carries Rules: verbatim together with the phase-4 proof instruction', () => {
  const sections = [];
  for (const [edition, path] of Object.entries(EDITIONS('prompt-pack'))) {
    const obj = flat(section(read(path), '### 1. Objective and Definition of Done'));
    assert.equal(
      after(obj, 'When the spec carries a `Rules:` field under a DoD check'),
      ", include it verbatim together with the proof instruction, because the receiving agent reads nothing outside this pack: where the project has a property-testing library, prove each rule with an oracle test (generated action sequences for stateful code or a single generated input for a pure function, a driver over the public API, an independent model that neither imports production code nor copies production output, a check after every step so the library shrinks a failing sequence, a sabotage case that hands the check a wrong observation and expects rejection, and the rule's id `R<n>` in the test's name); without a property-testing library, prove it with example tests that cite the id and cover the rule's edges",
      `${edition}/prompt-pack: Rules: + proof instruction clause, to its end`,
    );
    sections.push(obj);
  }
  assert.equal(sections[1], sections[0], 'cursor prompt-pack section 1 matches shared');
  assert.equal(sections[2], sections[0], 'copilot prompt-pack section 1 matches shared');
});

// ------------------------------------------------------------ vocabulary

test('the part 3b workflows use the rule vocabulary, not the earlier one', () => {
  const files = [
    ...Object.values(EDITIONS('hotfix')),
    ...Object.values(EDITIONS('quick')),
    ...Object.values(EDITIONS('prompt-pack')),
  ];
  for (const path of files) {
    assert.doesNotMatch(read(path), /\blaws?\b|`Laws:`|`L<n>`|`L1`|Authority:|calibration|histories/i,
      `${path}: an earlier name is left`);
  }
});

// ------------------------------------------------------------ 3b fix 1 (L1-L4)

test('L1 (prompt-pack): carries preservation sabotage proof, rule-decides clause, and library shrinking in every edition', () => {
  const sections = [];
  for (const [edition, path] of Object.entries(EDITIONS('prompt-pack'))) {
    const obj = flat(section(read(path), '### 1. Objective and Definition of Done'));
    assert.ok(
      obj.includes('a check after every step so the library shrinks a failing sequence'),
      `${edition}/prompt-pack: library shrinks a failing sequence`,
    );
    assert.equal(
      after(obj, 'For a rule the code already keeps'),
      " (preservation), the oracle test's sabotage case is the proof that the check rejects",
      `${edition}/prompt-pack: preservation sabotage clause, to its end`,
    );
    assert.equal(
      after(obj, 'Where the rule and the code disagree'),
      ', the rule decides: the failing check is a finding, never a reason to fit the model to production',
      `${edition}/prompt-pack: rule decides clause, to its end`,
    );
    sections.push(obj);
  }
  assert.equal(sections[1], sections[0], 'cursor prompt-pack section 1 matches shared');
  assert.equal(sections[2], sections[0], 'copilot prompt-pack section 1 matches shared');
});

test('L2 (quick): places the rule-covered code constraint as an item in Anti-scope in every edition', () => {
  const clauses = [];
  for (const [edition, path] of Object.entries(EDITIONS('quick'))) {
    const phase2 = flat(section(read(path), '## Phase 2: Generate the ephemeral spec'));
    const rest = after(phase2, 'A task that changes code covered by a spec rule', ['. When the base is']);
    assert.equal(
      rest,
      ' preserves the rule and keeps its proof green (the oracle test or, without a property-testing library, the example tests that cite its id). List this as an item in Anti-scope so it reaches the pack',
      `${edition}/quick: rule-covered code Anti-scope clause, to its end`,
    );
    clauses.push(rest);
  }
  assert.equal(clauses[1], clauses[0], 'cursor quick matches shared');
  assert.equal(clauses[2], clauses[0], 'copilot quick matches shared');
});

// Rewritten in 5b-hash: the lock stopped reading rule boundaries and froze the whole spec by its sha256,
// so the docs describe that, and none keeps the per-rule lock (its boundaries, its line, its Decision: by id).
// The loop's section left the root README for docs/loop.md, so the two facts are
// read there, and the README is still read for the wording that must not come back.
test('L3 (docs): the lock is described as freezing the whole spec, with a Decision: by the new hash, and no per-rule lock is left', () => {
  const docs = {
    'docs/loop.md': [/freezes the whole spec/, /`Decision:` that cites the spec's new hash/],
    'README.md': [],
    'plugins/vibeflow/README.md': [/freezes the whole spec/, /`Decision:` that cites the spec's new hash/],
    'MANUAL.md': [/`Spec lock:`/, /`Decision:` cita o hash novo da spec/],
    'CHANGELOG.md': [/freezes the whole spec/, /`Decision:` that cites the spec's new hash/],
  };
  for (const [path, facts] of Object.entries(docs)) {
    const text = flat(read(path));
    for (const fact of facts) assert.match(text, fact, `${path}: ${fact}`);
    assert.doesNotMatch(text, /next bullet,\s*DoD (?:field )?label[^.]*numbered item/i, `${path}: loose English rule-boundary wording removed`);
    assert.doesNotMatch(text, /próximo bullet,\s*rótulo do DoD[^.]*item numerado/i, `${path}: loose Portuguese rule-boundary wording removed`);
    assert.doesNotMatch(text, /cites? `Rules:` and names|cite `Rules:` e nomeie|Rules lock/, `${path}: no per-rule lock left`);
  }
});

test('L4 (hotfix): includes the no-library example-test regression path in every edition', () => {
  const clauses = [];
  for (const [edition, path] of Object.entries(EDITIONS('hotfix'))) {
    const time1 = flat(section(read(path), '## Time 1 — before touching code'));
    const rest = after(time1, "When a spec rule or an oracle test already covers the bug's code");
    assert.equal(
      rest,
      ", add the regression first as a sequence in that oracle (or, without a property-testing library, as an example test that cites the rule's id) so it fails before the fix, and record in `## Deviations` why the test missed it: the action sequence (in an example test, the case) did not reach the bug, the check (in an example test, the assertion) did not look at the effect, or a rule was missing",
      `${edition}/hotfix: oracle and no-library regression clause, to its end`,
    );
    clauses.push(rest);
  }
  assert.equal(clauses[1], clauses[0], 'cursor hotfix matches shared');
  assert.equal(clauses[2], clauses[0], 'copilot hotfix matches shared');
});

// ------------------------------------------------------------ part 5c (N2, N3)

test('N2 (CHANGELOG): the v1.23.0 hotfix line names the no-library regression path', () => {
  const changelog = read('CHANGELOG.md');
  const unreleased = changelog.slice(changelog.indexOf('### v1.23.0'), changelog.indexOf('\n### ', changelog.indexOf('### v1.23.0') + 1));
  const line = unreleased.split('\n').find((l) => l.startsWith('- **`hotfix`, `quick` and `prompt-pack`**'));
  assert.ok(line, 'CHANGELOG.md: the v1.23.0 hotfix line');
  // Dropping the no-library clause from the hotfix line fails this.
  assert.match(
    line,
    /without a property-testing library, as an example test that cites the rule's id/,
    'CHANGELOG.md: hotfix line carries the no-library example-test path',
  );
});

test('N3 (hotfix): Deviations gives the three reasons for an example test as well as for an oracle, in every edition', () => {
  const clauses = [];
  for (const [edition, path] of Object.entries(EDITIONS('hotfix'))) {
    const time1 = flat(section(read(path), '## Time 1 — before touching code'));
    const rest = after(time1, 'record in `## Deviations` why');
    // Reverting to the oracle-only reasons (sequence/check) without the example-test ones fails this.
    assert.equal(
      rest,
      ' the test missed it: the action sequence (in an example test, the case) did not reach the bug, the check (in an example test, the assertion) did not look at the effect, or a rule was missing',
      `${edition}/hotfix: Deviations reasons for oracle and example test, to its end`,
    );
    clauses.push(rest);
  }
  assert.equal(clauses[1], clauses[0], 'cursor hotfix matches shared');
  assert.equal(clauses[2], clauses[0], 'copilot hotfix matches shared');
});
