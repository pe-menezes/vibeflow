// Behavior probes from the independent audit of oracle-laws part 1: the
// `Rules:` field gen-spec writes (I1) and the oracle test implement, the
// executor role and the loop principles ask for (I2). These texts are the
// contract the audit (part 2) and the PR body (part 3) read, so each probe pins
// what another workflow depends on, by meaning, on a copy with whitespace
// collapsed. Each case states, as comments, the contract it protects, the
// plausible regression that breaks it, and why the executor's tests in
// test/rules-contracts.test.mjs did not catch it. A case marked `todo`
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

const NUMBERS = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7 };

// Contract: where the project has a property-testing library, every rule of the spec gets an oracle test; the oracle test is the rule's proof, not an option the implementer may skip.
// Breaks when: the sentence softens to "a rule may get an oracle test" (or "can"), which leaves the audit of part 2 with rules that have no test to trace; measured in this audit: that edit, made in all three editions, left the executor's contract tests (now test/rules-contracts.test.mjs) and test/spec-contracts.test.mjs green (sabotage S4).
// Not covered by: the executor's I2 test matched /property-testing library[^.]*oracle test/, which holds for "may get" as well as for "each rule gets"; the word-for-word test only catches an edit made in one edition.
test('I2: with a library, each rule gets an oracle test, in every implement edition', () => {
  for (const [edition, path] of Object.entries(EDITIONS('implement'))) {
    const text = flat(read(path));
    const at = text.indexOf('A DoD check that carries `Rules:`');
    assert.ok(at !== -1, `${edition}: the paragraph on checks with Rules:`);
    const paragraph = text.slice(at, at + 400);
    assert.match(paragraph, /\b(each|every) rule (gets|has|is proven by) an oracle test/i,
      `${edition}: every rule is proven by an oracle test where a library exists`);
    assert.doesNotMatch(paragraph, /\brule (may|can|might) (get|have)/i, `${edition}: the oracle test is not optional`);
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

// Contract: the rule id `R<n>` stays in English in a spec written in any language, because the audit traces each rule to the test whose name cites the id.
// Breaks when: the literal list of ## Language is trimmed and a spec in Portuguese writes "Regra 1", which no test name cites as `R1`.
// Not covered by: the executor's Language test checked `Rules:`, `Source:` and `Limits:`, not the id.
test('I1: the rule id R<n> is among the literals that stay in English', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const language = flat(sectionStarting(read(path), '## Language'));
    assert.match(language, /rule ids `R<n>`/, `${edition}: R<n> stays in English`);
  }
});

// Contract: gen-spec says when the question for a rule with no written source is asked, so it lands in `## Clarifications` as a question with its answer, inside a round the workflow already has.
// Breaks when: (finding F1, fixed in fix round 1) the rule bullet says the question "counts against the cap of 5", but the Clarifications item lists only the PRD gate's and the self-check's questions and the self-check rules never look at a rule kept out of `Rules:`; a model either asks outside any round or writes an unanswered question into a section defined as asked questions with answers.
// Not covered by: the executor's D1 test checked the rule bullet's own sentences, not how they meet the Clarifications item and the self-check.
test('D1: the question for a rule with no source belongs to a round gen-spec names', () => {
  for (const [edition, path] of Object.entries(EDITIONS('gen-spec'))) {
    const content = read(path);
    const selfCheck = flat(sectionStarting(content, '## Self-check'));
    const spec = flat(sectionStarting(content, '## The spec'));
    const clarifications = spec.slice(spec.indexOf('- **Clarifications**'), spec.indexOf('- **References**'));
    assert.match(`${selfCheck} ${clarifications}`, /no written source|without (a|its) (written )?source|kept out of `Rules:`|rule question|question (on|about|for) a rule/i,
      `${edition}: the self-check or the Clarifications item names the question for a rule with no source`);
  }
});
