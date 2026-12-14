// Contracts of rules with an oracle, part 1 of the spec `oracle-laws`:
// - I1: gen-spec writes the rules a person approves in a `Rules:` field under
//   a functional DoD check, each rule with an id `R<n>`, a `Source:` line and a
//   `Limits:` line, naming the edges of its domain; a rule with no written
//   source, or an edge the input does not decide, is a `[NEEDS CLARIFICATION]`
//   marker the self-check asks, never a rule;
// - I2: implement, the executor role and the loop principles prove each rule
//   with an oracle test (generated action sequences, driver, independent
//   model, a check after every step, a sabotage case, the rule's id in the
//   test's name), or with example tests that cite the id where the project has
//   no property-testing library; where the rule and the code disagree, the
//   rule decides.
// The field names are literals the audit and the PR body read, so they are
// matched byte for byte; the prose around them is matched by meaning, on a copy
// with whitespace collapsed, in every edition with workflow logic.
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

// The text under a Markdown heading, up to the next heading of the same or a
// higher level. Empty when the heading is absent.
function section(content, heading) {
  const lines = content.split('\n');
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) return '';
  const level = /^#+/.exec(heading)[0].length;
  const end = lines.findIndex((line, i) => i > start && new RegExp(`^#{1,${level}}\\s`).test(line));
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

// The Definition of Done item of gen-spec's "## The spec", up to the next
// top-level item of that list (`- **Scope**`).
function dodItem(content) {
  const spec = section(content, '## The spec');
  const start = spec.indexOf('- **Definition of Done**');
  const end = spec.indexOf('\n- **', start + 1);
  return start === -1 ? '' : spec.slice(start, end === -1 ? undefined : end);
}

// The paragraph block of implement that says how a check with `Rules:` is
// proven: from its opening words to the next phase heading.
function ruleProof(content) {
  const start = content.indexOf('A DoD check that carries `Rules:`');
  if (start === -1) return '';
  const end = content.indexOf('\n## ', start);
  return content.slice(start, end === -1 ? undefined : end);
}

// How many times `needle` occurs in `text`.
const count = (text, needle) => text.split(needle).length - 1;

// ------------------------------------------------------------------ I1, gen-spec

test('I1: gen-spec writes rules in a Rules: field with an id, a Source: line and a Limits: line', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const label = `${edition}/gen-spec`;
    const dod = flat(dodItem(read(path)));
    assert.ok(dod, `${label}: Definition of Done item`);
    assert.ok(dod.includes('`Rules:`'), `${label}: the Rules: field`);
    assert.ok(dod.includes('`R<n>`'), `${label}: the rule id R<n>`);
    assert.match(dod, /`R<n>`[^.]*unique in the spec/i, `${label}: the id is unique in the spec`);
    assert.ok(dod.includes('For every <domain>, <promise>.'), `${label}: the rule sentence form`);
    assert.ok(dod.includes('`Source:`'), `${label}: the Source: line`);
    assert.ok(dod.includes('`Limits:`'), `${label}: the Limits: line`);
    assert.match(dod, /`Source:`[^.]*(document|PRD)[^.]*existing test[^.]*decision[^.]*who[^.]*when/i,
      `${label}: Source names a document, an existing test, the PRD or a decision with who and when`);
    assert.match(dod, /`Limits:`[^.]*does not claim/i, `${label}: Limits says what the rule does not claim`);
    assert.match(dod, /never extra checks/i, `${label}: Rules: is a field of a check, never a check`);
  }
});

test('I1: a rule predicts a new case; a list of examples stays in Scenarios:, and a renamed value is no new case', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const dod = flat(dodItem(read(path)));
    assert.match(dod, /new case/i, `${edition}: a rule predicts a new case`);
    assert.match(dod, /no input beyond its examples[^.]*`Scenarios:`/i,
      `${edition}: a list of examples stays in Scenarios:`);
    assert.match(dod, /new case that only renames a value does not count/i,
      `${edition}: a case that only renames a value is not a new case`);
  }
});

test('I1 (F5): a rule names the edges of its domain, and an edge the input does not decide is a question', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const dod = flat(dodItem(read(path)));
    assert.match(dod, /edges of its domain[^.]*empty[^.]*boundary value[^.]*first and the last item[^.]*time/i,
      `${edition}: the edges a rule names`);
    assert.match(dod, /edge the input does not decide[^.]*same marker/i,
      `${edition}: an undecided edge is a question with the same marker`);
  }
});

test('I1: a rule is written with or without a property-testing library; the library changes only its proof', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const dod = flat(dodItem(read(path)));
    assert.match(dod, /whether or not the project has a property-testing library/i, `${edition}: rule without a library`);
    assert.match(dod, /how implement proves it/i, `${edition}: the library changes the proof`);
  }
});

test('I1: the Rules: field replaces the property bullet', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const content = flat(read(path));
    const matches = content.match(/for any <input space>, <invariant>/g) ?? [];
    assert.equal(matches.length, 1, `${edition}: the old property form appears only in the I5 rewrite conversion rule`);
    assert.match(content, /When rewriting a spec that carries a property line in the form "for any <input space>, <invariant>" \(written before `Rules:`\), convert it into `Rules:`/,
      `${edition}: the old property form is only for I5 conversion`);
    assert.doesNotMatch(content, /- A property —/, `${edition}: the old property bullet is gone`);
  }
});

test('D1 (F1): a rule with no written source is a NEEDS CLARIFICATION marker in its place, never a rule', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const dod = flat(dodItem(read(path)));
    assert.match(dod, /no written source[^.]*repeats what the code does today[^.]*nobody decided/i,
      `${edition}: what a rule with no source is`);
    assert.ok(dod.includes('[NEEDS CLARIFICATION: <the rule, and its two readings>]'),
      `${edition}: the marker a rule with no source gets`);
    assert.match(dod, /never in `Rules:`/i, `${edition}: it never enters Rules:`);
    assert.doesNotMatch(dod, /cap of 5/i, `${edition}: the question cap is stated once, in the Clarifications item`);
  }
});

test('D1 (F1): the self-check asks the marker of a rule with no written source in its own round', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const selfCheck = flat(section(read(path), '## Self-check'));
    assert.match(selfCheck, /`\[NEEDS CLARIFICATION\]` markers[^.]*rule with no written source[^.]*this round/i,
      `${edition}: the self-check asks the rule's marker in its round`);
    const content = flat(read(path));
    assert.equal(count(content, '5 questions'), 1, `${edition}: the cap of 5 questions is stated once`);
  }
});

test('I1 (F5): the self-check asks every rule for Source:, Limits: and a new case, with a written source', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const selfCheck = flat(section(read(path), '## Self-check'));
    assert.match(selfCheck, /every rule has `Source:` and `Limits:`, and predicts a new case/i,
      `${edition}: the self-check item for rules`);
    assert.match(selfCheck, /`Source:` points at a written source or at a decision of the user, never at what the code does today/i,
      `${edition}: the self-check checks what Source: points at`);
    assert.match(selfCheck, /All four pass/, `${edition}: the self-check counts four rules`);
  }
});

test('I1: the spec example shows a rule under a functional check', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const dod = dodItem(read(path));
    const fence = /```[^\n]*\n([\s\S]*?)\n\s*```/.exec(dod);
    assert.ok(fence, `${edition}: the DoD example`);
    const lines = fence[1].split('\n');
    const at = lines.findIndex((line) => line.trim() === 'Rules:');
    assert.ok(at > 0, `${edition}: the example has a Rules: field under its check`);
    assert.match(lines[at + 1] ?? '', /^\s+- R1 For every [^,]+, .+\.$/, `${edition}: R1 with its sentence`);
    assert.match(lines[at + 2] ?? '', /^\s+Source: \S/, `${edition}: R1 Source: line`);
    assert.match(lines[at + 3] ?? '', /^\s+Limits: \S/, `${edition}: R1 Limits: line`);
    const indent = (line) => /^\s*/.exec(line)[0].length;
    assert.ok(indent(lines[at]) > indent(lines[0]), `${edition}: Rules: is indented under the check`);
  }
});

test('I1: the Rules: field names and the rule ids stay in English in any output language', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const language = flat(section(read(path), '## Language'));
    for (const label of ['`Rules:`', '`Source:`', '`Limits:`', '`R<n>`']) {
      assert.ok(language.includes(label), `${edition}: ${label} among the literals that stay in English`);
    }
  }
});

test('I1: the three editions state the Definition of Done item and the self-check, rules included, word for word', () => {
  const [[first, firstPath], ...others] = Object.entries(EDITIONS('gen-spec'));
  const reference = read(firstPath);
  for (const [edition, path] of others) {
    const content = read(path);
    assert.equal(flat(dodItem(content)), flat(dodItem(reference)), `${edition} DoD item differs from ${first}`);
    assert.equal(flat(section(content, '## Self-check')), flat(section(reference, '## Self-check')),
      `${edition} self-check differs from ${first}`);
  }
});

// ------------------------------------------------------------------ I2, implement

test('I2: implement proves a check with Rules: by an oracle test, rule by rule', () => {
  for (const [edition, path] of Object.entries(EDITIONS('implement'))) {
    const content = read(path);
    const raw = ruleProof(content);
    assert.ok(raw, `${edition}: the paragraph on checks with Rules:`);
    assert.ok(content.indexOf(raw) > content.indexOf('## Phase 4') && content.indexOf(raw) < content.indexOf('## Phase 6'),
      `${edition}: the proof of a rule lives in phase 4 or 5`);
    const text = flat(raw);
    assert.match(text, /property-testing library, each rule gets an oracle test/i, `${edition}: with a library, an oracle test for each rule`);
    assert.match(text, /generated action sequences[^;]*sequences of public calls[^;]*keeps state/i, `${edition}: action sequences over state`);
    assert.match(text, /single generated input[^;]*pure function/i, `${edition}: one input for a pure function`);
    assert.match(text, /driver[^;]*real code[^;]*public API[^;]*records what it observes/i, `${edition}: the driver`);
    assert.match(text, /model[^;]*simple way/i, `${edition}: the model computes the simple way`);
    assert.match(text, /model[^;]*without importing[^;]*production code/i, `${edition}: the model imports no production code`);
    assert.match(text, /model[^;]*without copying[^;]*production output[^;]*snapshot/i, `${edition}: the model copies no snapshot`);
    assert.match(text, /check[^;]*compares[^;]*after every step[^;]*shrinks/i, `${edition}: a check after every step, shrinking`);
    assert.match(text, /sabotage case[^;]*case of the test itself[^;]*deliberately wrong observation[^;]*rejection/i, `${edition}: the sabotage case`);
    assert.match(text, /sabotage case[^.]*rejection; it edits no file, unlike the auditor's sabotage \(loop principle 6\)/i,
      `${edition}: the sabotage case is not the auditor's sabotage`);
    assert.match(text, /rule's id \(`R1`\) in the test's name/i, `${edition}: the id in the test's name`);
  }
});

test("I2: without a library, example tests cite the id; a kept rule's oracle test proves its check by the sabotage case", () => {
  for (const [edition, path] of Object.entries(EDITIONS('implement'))) {
    const text = flat(ruleProof(read(path)));
    assert.match(text, /without the library[^.]*example tests[^.]*cite its id[^.]*edges the rule names/i,
      `${edition}: example tests without a library`);
    assert.match(text, /red before green/i, `${edition}: red before green holds`);
    assert.match(text, /already keeps[^.]*preservation[^.]*oracle test's sabotage case[^.]*rejects/i,
      `${edition}: the oracle test proves preservation by its sabotage case`);
  }
});

test('I2 (F5): where the rule and the code disagree, the rule decides and the failing check is a finding', () => {
  for (const [edition, path] of Object.entries(EDITIONS('implement'))) {
    const text = flat(ruleProof(read(path)));
    assert.match(text, /rule and the code disagree, the rule decides/i, `${edition}: the rule decides`);
    assert.match(text, /failing check is a finding, never a reason to fit the model to production/i,
      `${edition}: the model is never fitted to production`);
  }
});

test('I2: the three implement editions state the proof of a rule word for word', () => {
  const [[first, firstPath], ...others] = Object.entries(EDITIONS('implement'));
  const reference = flat(ruleProof(read(firstPath)));
  assert.ok(reference, `${first}: the paragraph on checks with Rules:`);
  for (const [edition, path] of others) {
    assert.equal(flat(ruleProof(read(path))), reference, `${edition} differs from ${first}`);
  }
});

// ------------------------------------------------------------------ I2, the loop kit

test('I2 (F2): the loop principles point at implement phase 4 for the proof of a rule, without copying it', () => {
  const principles = read(`${KIT}/principles.md`);
  const text = flat(principles);
  assert.doesNotMatch(text, /becomes a property test/, 'the old property-test line is rewritten');
  const line = principles.split('\n').find((l) => l.includes('`Rules:`'));
  assert.ok(line, 'the principles line on rules');
  assert.match(line, /`Rules:`[^.]*`R<n>`[^.]*implement workflow[^.]*phase 4[^.]*oracle test[^.]*property-testing library/i,
    'a rule is proven as implement phase 4 says, by an oracle test with a library');
  assert.match(line, /example tests that cite the id/i, 'example tests without a library');
  assert.doesNotMatch(line, /driver|model|after every step|sabotage case|sequences/i,
    'the parts of the oracle test stay in implement phase 4');
});

test('I2: the executor role proves each rule with an oracle test whose name cites the id, in its three files', () => {
  for (const path of ROLE_FILES) {
    const text = flat(read(path));
    assert.match(text, /rule[^.]*`Rules:`[^.]*oracle test[^.]*implement workflow/i, `${path}: a rule is proven by the oracle test`);
    assert.match(text, /rule's id[^.]*test's name/i, `${path}: the id in the test name`);
    assert.match(text, /oracle test's sabotage case[^.]*red/i, `${path}: the oracle test uses its sabotage case as the red for a rule the code already keeps`);
  }
});

test('I2 (F3): the executor briefing carries the rules of the part in "Done when", proven as implement phase 4 says', () => {
  const briefings = read(`${KIT}/briefings.md`);
  const executor = /## Executor\n\n```markdown\n([\s\S]*?)\n```/.exec(briefings);
  assert.ok(executor, 'the executor template');
  const done = section(executor[1], '## Done when');
  const line = done.split('\n').find((l) => l.startsWith('* ') && l.includes('`R<n>`'));
  assert.ok(line, 'a Done when item for each rule of the part');
  assert.match(line, /phase 4/i, 'the item points at implement phase 4');
  assert.match(line, /oracle test[^,;]*property-testing library/i, 'an oracle test with a library');
  assert.match(line, /example tests that cite the id/i, 'example tests without one');
});

// ------------------------------------------------------------------ the old names

test('the part 1 texts use the rule vocabulary, not the earlier one', () => {
  const files = [
    ...Object.values(EDITIONS('gen-spec')),
    ...Object.values(EDITIONS('implement')),
    `${KIT}/principles.md`,
    `${KIT}/briefings.md`,
    ...ROLE_FILES,
  ];
  for (const path of files) {
    const text = read(path);
    assert.doesNotMatch(text, /\blaws?\b|`Laws:`|`L<n>`|`L1`|Authority:|calibration|histories/i, `${path}: an earlier name is left`);
  }
});
