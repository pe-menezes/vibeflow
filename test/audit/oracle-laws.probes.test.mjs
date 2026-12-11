// Behavior probes from the independent audit of oracle-laws part 1: the
// `Laws:` field gen-spec writes (I1) and the oracle test implement, the
// executor role and the loop principles ask for (I2). These texts are the
// contract the audit (part 2) and the PR body (part 3) read, so each probe pins
// what another workflow depends on, by meaning, on a copy with whitespace
// collapsed. Each case states, as comments, the contract it protects, the
// plausible regression that breaks it, and why the executor's tests in
// test/oracle-laws-contracts.test.mjs did not catch it. A case marked `todo`
// asserts what a known open gap asks for: it runs and prints without failing
// the suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ');

const EDITIONS = (workflow) => ({
  shared: `plugins/vibeflow/skills/${workflow}/SKILL.md`,
  cursor: `cursor/skills/vibeflow-${workflow}/SKILL.md`,
  copilot: `copilot/github/prompts/vibeflow-${workflow}.prompt.md`,
});
const KIT = 'plugins/vibeflow/skills/implement/loop';

// The text under a Markdown heading that starts with `prefix`, up to the next
// heading of the same or a higher level. Empty when the heading is absent.
function sectionStarting(content, prefix) {
  const lines = content.split('\n');
  const start = lines.findIndex((line) => line.startsWith(prefix));
  if (start === -1) return '';
  const level = /^#+/.exec(prefix)[0].length;
  const end = lines.findIndex((line, i) => i > start && new RegExp(`^#{1,${level}}\\s`).test(line));
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

// A numbered principle of principles.md, from "<n>. **" to the next one.
function principle(content, n) {
  const start = content.indexOf(`\n${n}. **`);
  if (start === -1) return '';
  const next = content.indexOf(`\n${n + 1}. **`, start + 1);
  const heading = content.indexOf('\n## ', start + 1);
  const ends = [next, heading].filter((i) => i !== -1);
  return content.slice(start, ends.length ? Math.min(...ends) : undefined);
}

const NUMBERS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

// Contract: where the project has a property-testing library, every law of the spec gets an oracle test; the oracle test is the law's proof, not an option the implementer may skip.
// Breaks when: the sentence softens to "a law may get an oracle test" (or "can"), which leaves the audit of part 2 with laws that have no test to trace; measured in this audit: that edit, made in all three editions, left test/oracle-laws-contracts.test.mjs and test/spec-contracts.test.mjs green (sabotage S4).
// Not covered by: the executor's I2 test matches /property-testing library[^.]*oracle test/, which holds for "may get" as well as for "each law gets"; the word-for-word test only catches an edit made in one edition.
test('I2: with a library, each law gets an oracle test, in every implement edition', () => {
  for (const [edition, path] of Object.entries(EDITIONS('implement'))) {
    const text = flat(read(path));
    const at = text.indexOf('A DoD check that carries `Laws:`');
    assert.ok(at !== -1, `${edition}: the paragraph on checks with Laws:`);
    const paragraph = text.slice(at, at + 400);
    assert.match(paragraph, /\b(each|every) law (gets|has|is proven by) an oracle test/i,
      `${edition}: every law is proven by an oracle test where a library exists`);
    assert.doesNotMatch(paragraph, /\blaw (may|can|might) (get|have)/i, `${edition}: the oracle test is not optional`);
  }
});

// Contract: the executor role sends the reader to "the implement workflow ... its phase 4" for the oracle test; that phase holds the paragraph, in every edition.
// Breaks when: the paragraph moves to Phase 5 (or the phases are renumbered) and the role keeps pointing at phase 4, so an executor reading the role finds no oracle test where it is told to look.
// Not covered by: the executor's I2 test accepts the paragraph anywhere between "## Phase 4" and "## Phase 6", so a move to Phase 5 passes it.
test('I2: the phase the executor role points at holds the proof of a law', () => {
  const role = flat(read(`${KIT}/roles/executor.md`));
  const pointer = /implement workflow describes it in its phase (\d+)/.exec(role);
  assert.ok(pointer, 'the role points at a phase of implement');
  for (const [edition, path] of Object.entries(EDITIONS('implement'))) {
    const phase = flat(sectionStarting(read(path), `## Phase ${pointer[1]}:`));
    assert.ok(phase, `${edition}: Phase ${pointer[1]} exists`);
    assert.match(phase, /A DoD check that carries `Laws:` is proven law by law/, `${edition}: the proof of a law is in Phase ${pointer[1]}`);
  }
});

// Contract: the role and the executor briefing cite "loop principle 7" for laws; principle 7 of principles.md is the one that says a law is proven by an oracle test.
// Breaks when: the principles are renumbered, or the law line moves to another principle (for instance principle 6, "Proof scales with risk"), and the pointers in roles/executor.md and briefings.md keep citing 7.
// Not covered by: the executor's principles test searches the whole of principles.md, so the line passes wherever it sits.
test('I2: the principle the role and the briefing cite for laws is the one that states them', () => {
  const sources = [`${KIT}/roles/executor.md`, `${KIT}/briefings.md`];
  const cited = new Set();
  for (const path of sources) {
    for (const line of read(path).split('\n').filter((l) => l.includes('`Laws:`') || /`L<n>`/.test(l))) {
      for (const m of line.matchAll(/loop principle (\d+)/g)) cited.add(Number(m[1]));
    }
  }
  assert.ok(cited.size > 0, 'the law lines cite a loop principle');
  const principles = read(`${KIT}/principles.md`);
  for (const n of cited) {
    const body = flat(principle(principles, n));
    assert.match(body, /`Laws:`[^.]*oracle test/, `principle ${n} states that a law is proven by an oracle test`);
  }
});

// Contract: the self-check names how many rules it has, and that number is the number of rules it lists, in every gen-spec edition.
// Breaks when: a later part adds or removes a self-check rule (part 2 and 3 touch nearby text) and leaves "four rules" / "All four pass" as they were, so the model checks a different list than the one it is told to count.
// Not covered by: the executor's self-check test matches the literal "All four pass" and the text of rule 4, never the count of the numbered list.
test('I1: the self-check count word matches its numbered rules', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const section = sectionStarting(read(path), '## Self-check');
    const items = section.split('\n').filter((line) => /^\d+\. \S/.test(line)).length;
    const intro = /against (\w+) rules/.exec(section);
    const all = /All (\w+) pass/.exec(section);
    assert.ok(intro && all, `${edition}: the self-check states its count`);
    assert.equal(NUMBERS[intro[1]], items, `${edition}: "against ${intro[1]} rules" vs ${items} listed`);
    assert.equal(NUMBERS[all[1]], items, `${edition}: "All ${all[1]} pass" vs ${items} listed`);
  }
});

// Contract: the law id `L<n>` stays in English in a spec written in any language, because the audit traces each law to the test whose name cites the id.
// Breaks when: the literal list of ## Language is trimmed and a spec in Portuguese writes "Lei 1", which no test name cites as `L1`.
// Not covered by: the executor's Language test checks `Laws:`, `Authority:` and `Limits:`, not the id.
test('I1: the law id L<n> is among the literals that stay in English', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const language = flat(sectionStarting(read(path), '## Language'));
    assert.match(language, /law ids `L<n>`/, `${edition}: L<n> stays in English`);
  }
});

// Contract: the executor briefing's law line agrees with implement on the proof without a property-testing library: example tests that cite the id.
// Breaks when: (open today) the template says only "proven by an oracle test", so in a project without a library the orchestrator prescribes an oracle test that implement does not ask for, and the executor stops on an unauthorized dependency.
// Not covered by: the executor's briefing test only checks that a Done when line carries `L<n>`, an oracle test and the id.
test('I2: the executor briefing law line admits the proof without a library', { todo: 'open low finding F3: briefings.md Done when says "proven by an oracle test" with no path for a project without a property-testing library' }, () => {
  const briefings = read(`${KIT}/briefings.md`);
  const line = briefings.split('\n').find((l) => l.startsWith('* ') && l.includes('`L<n>`'));
  assert.ok(line, 'the Done when line for laws');
  assert.match(line, /example tests|without (the|a) (property-testing )?library|phase 4/i,
    'the line admits example tests, or points at implement phase 4, where the project has no library');
});

// Contract: gen-spec says when the question for a rule with no written source is asked, so it lands in `## Clarifications` as a question with its answer, inside a round the workflow already has.
// Breaks when: (open today) the law bullet says the question "counts against the cap of 5", but the Clarifications item lists only the PRD gate's and the self-check's questions and the self-check rules never look at a rule kept out of `Laws:`; a model either asks outside any round or writes an unanswered question into a section defined as asked questions with answers.
// Not covered by: the executor's D1 test checks the law bullet's own sentences, not how they meet the Clarifications item and the self-check.
test('D1: the question for a rule with no source belongs to a round gen-spec names', { todo: 'open low finding F1: the law question has no round; the Clarifications item names only the PRD gate and the self-check' }, () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const content = read(path);
    const selfCheck = flat(sectionStarting(content, '## Self-check'));
    const spec = flat(sectionStarting(content, '## The spec'));
    const clarifications = spec.slice(spec.indexOf('- **Clarifications**'), spec.indexOf('- **References**'));
    assert.match(`${selfCheck} ${clarifications}`, /no written source|without (a|its) (written )?source|kept out of `Laws:`|law question|question (on|about|for) a (law|rule)/i,
      `${edition}: the self-check or the Clarifications item names the question for a rule with no source`);
  }
});
