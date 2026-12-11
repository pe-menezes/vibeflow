// Contracts of laws with an oracle, part 1 of the spec `oracle-laws`:
// - I1: gen-spec writes the rules a person approves as laws, in a `Laws:`
//   field under a functional DoD check, each law with an id `L<n>`, an
//   `Authority:` line and a `Limits:` line; a rule with no written source is a
//   question in `## Clarifications`, never a law;
// - I2: implement, the executor role and the loop principles prove each law
//   with an oracle test (histories, driver, independent model, a check after
//   every step, a calibration, the law's id in the test's name), or with
//   example tests that cite the id where the project has no property-testing
//   library.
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

// The paragraph block of implement that says how a check with `Laws:` is
// proven: from its opening words to the next phase heading.
function lawProof(content) {
  const start = content.indexOf('A DoD check that carries `Laws:`');
  if (start === -1) return '';
  const end = content.indexOf('\n## ', start);
  return content.slice(start, end === -1 ? undefined : end);
}

// ------------------------------------------------------------------ I1, gen-spec

test('I1: gen-spec writes laws in a Laws: field with an id, an Authority: line and a Limits: line', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const label = `${edition}/gen-spec`;
    const dod = flat(dodItem(read(path)));
    assert.ok(dod, `${label}: Definition of Done item`);
    assert.ok(dod.includes('`Laws:`'), `${label}: the Laws: field`);
    assert.ok(dod.includes('`L<n>`'), `${label}: the law id L<n>`);
    assert.match(dod, /`L<n>`[^.]*unique in the spec/i, `${label}: the id is unique in the spec`);
    assert.ok(dod.includes('For every <domain>, <promise>.'), `${label}: the law sentence form`);
    assert.ok(dod.includes('`Authority:`'), `${label}: the Authority: line`);
    assert.ok(dod.includes('`Limits:`'), `${label}: the Limits: line`);
    assert.match(dod, /`Authority:`[^.]*(document|PRD)[^.]*existing test[^.]*decision[^.]*who[^.]*when/i,
      `${label}: Authority names a document, an existing test, the PRD or a decision with who and when`);
    assert.match(dod, /`Limits:`[^.]*does not claim/i, `${label}: Limits says what the law does not claim`);
    assert.match(dod, /never extra checks/i, `${label}: Laws: is a field of a check, never a check`);
  }
});

test('I1: a law predicts a new case; a sentence that foresees no input beyond its examples stays in Scenarios:', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const dod = flat(dodItem(read(path)));
    assert.match(dod, /new case/i, `${edition}: a law predicts a new case`);
    assert.match(dod, /no input beyond its examples[^.]*`Scenarios:`/i,
      `${edition}: a list of examples stays in Scenarios:`);
  }
});

test('I1: a law is written with or without a property-testing library; the library changes only its proof', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const dod = flat(dodItem(read(path)));
    assert.match(dod, /whether or not the project has a property-testing library/i, `${edition}: law without a library`);
    assert.match(dod, /how implement proves it/i, `${edition}: the library changes the proof`);
  }
});

test('I1: the Laws: field replaces the property bullet', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const content = flat(read(path));
    assert.doesNotMatch(content, /for any <input space>, <invariant>/, `${edition}: the old property form is gone`);
    assert.doesNotMatch(content, /- A property —/, `${edition}: the old property bullet is gone`);
  }
});

test('D1: a rule with no written source is a question in Clarifications, counted in the cap, never a law', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const dod = flat(dodItem(read(path)));
    assert.match(dod, /no written source[^.]*repeats what the code does today[^.]*nobody decided/i,
      `${edition}: what a rule with no source is`);
    assert.match(dod, /`## Clarifications` as a question/i, `${edition}: it becomes a question`);
    assert.match(dod, /counts against the cap of 5 questions/i, `${edition}: the question counts against the cap`);
    assert.match(dod, /never in `Laws:`/i, `${edition}: it never enters Laws:`);
  }
});

test('I1: the self-check asks every law for Authority:, Limits: and a new case', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const selfCheck = flat(section(read(path), '## Self-check'));
    assert.match(selfCheck, /every law has `Authority:` and `Limits:`, and predicts a new case/i,
      `${edition}: the self-check item for laws`);
    assert.match(selfCheck, /All four pass/, `${edition}: the self-check counts four rules`);
  }
});

test('I1: the spec example shows a law under a functional check', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const dod = dodItem(read(path));
    const fence = /```[^\n]*\n([\s\S]*?)\n\s*```/.exec(dod);
    assert.ok(fence, `${edition}: the DoD example`);
    const lines = fence[1].split('\n');
    const at = lines.findIndex((line) => line.trim() === 'Laws:');
    assert.ok(at > 0, `${edition}: the example has a Laws: field under its check`);
    assert.match(lines[at + 1] ?? '', /^\s+- L1 For every [^,]+, .+\.$/, `${edition}: L1 with its sentence`);
    assert.match(lines[at + 2] ?? '', /^\s+Authority: \S/, `${edition}: L1 Authority: line`);
    assert.match(lines[at + 3] ?? '', /^\s+Limits: \S/, `${edition}: L1 Limits: line`);
    const indent = (line) => /^\s*/.exec(line)[0].length;
    assert.ok(indent(lines[at]) > indent(lines[0]), `${edition}: Laws: is indented under the check`);
  }
});

test('I1: the Laws: field names stay in English in any output language', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const language = flat(section(read(path), '## Language'));
    for (const label of ['`Laws:`', '`Authority:`', '`Limits:`']) {
      assert.ok(language.includes(label), `${edition}: ${label} among the literals that stay in English`);
    }
  }
});

test('I1: the three editions state the Definition of Done item, laws included, word for word', () => {
  const [[first, firstPath], ...others] = Object.entries(EDITIONS('gen-spec'));
  const reference = flat(dodItem(read(firstPath)));
  for (const [edition, path] of others) {
    assert.equal(flat(dodItem(read(path))), reference, `${edition} differs from ${first}`);
  }
});

// ------------------------------------------------------------------ I2, implement

test('I2: implement proves a check with Laws: by an oracle test, part by part', () => {
  for (const [edition, path] of Object.entries(EDITIONS('implement'))) {
    const content = read(path);
    const raw = lawProof(content);
    assert.ok(raw, `${edition}: the paragraph on checks with Laws:`);
    assert.ok(content.indexOf(raw) > content.indexOf('## Phase 4') && content.indexOf(raw) < content.indexOf('## Phase 6'),
      `${edition}: the proof of a law lives in phase 4 or 5`);
    const text = flat(raw);
    assert.match(text, /property-testing library[^.]*oracle test/i, `${edition}: with a library, an oracle test`);
    assert.match(text, /generated sequences of public calls[^;]*keeps state/i, `${edition}: histories over state`);
    assert.match(text, /single generated input[^;]*pure function/i, `${edition}: one input for a pure function`);
    assert.match(text, /driver[^;]*real code[^;]*public API[^;]*records what it observes/i, `${edition}: the driver`);
    assert.match(text, /model[^;]*simple way/i, `${edition}: the model computes the simple way`);
    assert.match(text, /model[^;]*without importing[^;]*production code/i, `${edition}: the model imports no production code`);
    assert.match(text, /model[^;]*without copying[^;]*production output[^;]*snapshot/i, `${edition}: the model copies no snapshot`);
    assert.match(text, /check[^;]*compares[^;]*after every step[^;]*shrinks/i, `${edition}: a check after every step, shrinking`);
    assert.match(text, /calibration[^;]*deliberately wrong observation[^;]*rejection/i, `${edition}: the calibration`);
    assert.match(text, /law's id \(`L1`\) in the test's name/i, `${edition}: the id in the test's name`);
  }
});

test('I2: without a library, example tests cite the id; a kept law proves its check by the calibration', () => {
  for (const [edition, path] of Object.entries(EDITIONS('implement'))) {
    const text = flat(lawProof(read(path)));
    assert.match(text, /without the library[^.]*example tests[^.]*cite its id[^.]*edges the law names/i,
      `${edition}: example tests without a library`);
    assert.match(text, /red before green/i, `${edition}: red before green holds`);
    assert.match(text, /already keeps[^.]*preservation[^.]*calibration[^.]*rejects/i,
      `${edition}: preservation is proven by the calibration`);
  }
});

test('I2: the three implement editions state the proof of a law word for word', () => {
  const [[first, firstPath], ...others] = Object.entries(EDITIONS('implement'));
  const reference = flat(lawProof(read(firstPath)));
  assert.ok(reference, `${first}: the paragraph on checks with Laws:`);
  for (const [edition, path] of others) {
    assert.equal(flat(lawProof(read(path))), reference, `${edition} differs from ${first}`);
  }
});

// ------------------------------------------------------------------ I2, the loop kit

test('I2: the loop principles prove a law with an oracle test, not a bare property test', () => {
  const text = flat(read(`${KIT}/principles.md`));
  assert.doesNotMatch(text, /becomes a property test/, 'the old property-test line is rewritten');
  assert.match(text, /`Laws:`[^.]*`L<n>`[^.]*oracle test[^.]*property-testing library/i, 'a law is proven by an oracle test');
  assert.match(text, /oracle test[^.]*histories[^.]*driver[^.]*model[^.]*neither imports[^.]*nor copies[^.]*check after every step[^.]*calibration[^.]*id in the test's name/i,
    'the parts of the oracle test');
  assert.match(text, /without the library[^.]*example tests cite the id/i, 'example tests without a library');
});

test('I2: the executor role proves each law with an oracle test whose name cites the id', () => {
  const text = flat(read(`${KIT}/roles/executor.md`));
  assert.match(text, /law[^.]*`Laws:`[^.]*oracle test[^.]*implement workflow/i, 'a law is proven by the oracle test');
  assert.match(text, /law's id[^.]*test's name/i, 'the id in the test name');
  assert.match(text, /calibration[^.]*red/i, 'a law the code already keeps has the calibration as its red');
});

test('I2: the executor briefing carries the laws of the part in "Done when"', () => {
  const briefings = read(`${KIT}/briefings.md`);
  const executor = /## Executor\n\n```markdown\n([\s\S]*?)\n```/.exec(briefings);
  assert.ok(executor, 'the executor template');
  const done = section(executor[1], '## Done when');
  assert.match(done, /^\* .*`L<n>`.*oracle test.*id/m, 'a Done when item for each law of the part');
});
