// vibeflow-probe: oracle-laws-2
// Behavior probes from the independent audit of oracle-laws part 2: the
// mutation check on the code a rule covers (step 6 of the audit), the rules
// review (step 5, item D), the verdict rule and the compatibility with specs
// written before `Rules:` (I5). The audit text is the contract the auditor
// executes and the PR body of part 3 reads, so each probe pins where a
// contractual clause ends: the executor's tests in
// test/rules-audit-contracts.test.mjs match the start of each clause, and an
// exception or an exit appended at its end leaves them green (measured in this
// audit, sabotages S2, S4, S5 and S6, each made in all three editions). Prose
// is matched on a copy with whitespace collapsed. A case marked `todo` asserts
// what a known open gap asks for: it runs and prints without failing the suite.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditAsRead } from '../audit-text.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ');

const EDITIONS = {
  shared: 'plugins/vibeflow/skills/audit/SKILL.md',
  cursor: 'cursor/skills/vibeflow-audit/SKILL.md',
  copilot: 'copilot/github/prompts/vibeflow-audit.prompt.md',
};

// Each edition as the model reads it in a loop part: the SKILL.md, then the
// kit files it points at, where step 6 lives in full.
const forEachEdition = (fn) => {
  for (const edition of Object.keys(EDITIONS)) fn(auditAsRead(edition), edition);
};

// A numbered step of the audit's Steps, from "<n>. **" to the next step; a step
// the SKILL.md opens and a kit file gives in full is both parts.
function step(content, n) {
  const parts = [];
  for (let start = content.indexOf(`\n${n}. **`); start !== -1; start = content.indexOf(`\n${n}. **`, start + 1)) {
    const end = content.indexOf(`\n${n + 1}. `, start + 1);
    parts.push(content.slice(start, end === -1 ? undefined : end));
  }
  return parts.join('\n');
}

// The clause of `text` that starts at `opening`, up to the first of `stops`.
function clause(text, opening, stops) {
  const at = text.indexOf(opening);
  if (at === -1) return '';
  const rest = text.slice(at + opening.length);
  const ends = stops.map((s) => rest.indexOf(s)).filter((i) => i !== -1);
  return rest.slice(0, ends.length ? Math.min(...ends) : undefined);
}

const EXIT = /\b(never|not|no|without|unless|except|save|but)\b/i;

// Contract: a survivor whose cause is a missing rule becomes a `spec`-cause finding that goes to the person as a question (I3, D1): the rule is the person's decision, never the auditor's.
// Breaks when: the outcome is turned around by a word ("a finding with cause `spec`, never a question asked of the person"), so the auditor files the missing rule and nobody is asked; measured: that edit, in all three editions, kept test/rules-audit-contracts.test.mjs and test/audit-contracts.test.mjs green (sabotage S2).
// Not covered by: the executor's regex /rule is missing: a finding with cause `spec`[^;]*asked of the person/ accepts any words between "spec" and "asked", a negation included.
test('I3: a survivor that shows a missing rule is a spec-cause question to the person, in every edition', () => {
  forEachEdition((content, edition) => {
    const outcome = clause(flat(step(content, 6)), 'a rule is missing:', [';']);
    assert.ok(outcome, `${edition}: the missing-rule outcome`);
    assert.match(outcome, /cause `spec`/, `${edition}: the finding has cause spec`);
    assert.match(outcome, /question asked of the person/, `${edition}: the person is asked`);
    assert.doesNotMatch(outcome, EXIT, `${edition}: the outcome carries no negation or exception: "${outcome}"`);
  });
});

// Contract: the only exception to the banned "does not throw / exists / settles" check is a rule that itself promises only that (oracles-design, B6); step 5 item D reports every other such check as a defect.
// Breaks when: a second exception is appended to the clause ("unless the rule itself promises only that or the model is hard to write"), an exit the source method forbids; measured: that edit, in all three editions, kept the executor's tests green (sabotage S4).
// Not covered by: the executor's /unless the rule itself promises only that/ matches the prefix and never looks at what follows it before the semicolon.
test('I3 (F5): the banned-check exception names only a rule that promises only that, in every edition', () => {
  forEachEdition((content, edition) => {
    const exception = clause(flat(step(content, 5)), 'unless the rule itself promises only that', [';', '.']);
    assert.equal(exception.trim(), '', `${edition}: nothing more is excepted: "${exception}"`);
  });
});

// Contract: an open risk-gap on code a rule covers keeps the verdict below PASS, with no way out at the verdict (the allowed alternative is settled at step 6, where it opens no finding). Since the verdict table, the row of an open `defect` or `risk-gap` holds every risk-gap, a rule's included.
// Breaks when: the row gains an exit after `risk-gap` (", unless the oracle's author accepts it"); measured on the sentence the table replaced: that edit, in all three editions, kept the other tests green.
// Not covered by: the other tests' check reads the row's verdict, not where its finding cell ends.
test('the verdict row on an open risk-gap ends without an exception, in every edition', () => {
  forEachEdition((content, edition) => {
    const table = content.slice(content.indexOf('## Verdict table'), content.indexOf('## Independence and the loop kit'));
    const row = table.split('\n').find((line) => line.includes('`risk-gap`'));
    assert.equal(row, '| an open `defect` or `risk-gap` | PARTIAL |', `${edition}: the row ends at \`risk-gap\`: "${row}"`);
  });
});

// Contract: I5, a spec without `Rules:` keeps step 6 exactly as before this version: sabotage on risk code only, so the old property line ("for any ...") brings no mutation check and no new finding.
// Breaks when: the sentence widens the target for old specs (", plus the code under its old property line"), which makes an old spec pay for rules it never had; measured: that edit, in all three editions, kept the executor's tests green (sabotage S6).
// Not covered by: the executor's /spec without `Rules:` keeps this stage on risk code only/i matches the prefix of the sentence, not its end.
test('I5: a spec without Rules: keeps step 6 on risk code and nothing more, in every edition', () => {
  forEachEdition((content, edition) => {
    const rest = clause(flat(step(content, 6)), 'A spec without `Rules:` keeps this stage on risk code only', ['.']);
    assert.equal(rest.trim(), '', `${edition}: the sentence ends at "risk code only": "${rest}"`);
  });
});

// Contract: D3, a survivor in code a rule covers that no sequence reaches or no check sees is a risk-gap that opens a fix round, so the rule's own proof (the oracle) gets the missing sequence or observation; the only exception D3 grants is the allowed alternative.
// Breaks when: today already: step 6 keeps "A survivor is a proof gap: a `risk-gap` finding, unless your probe closes it", and Findings reports a gap the auditor's probe closes as `closed-by-probe`, which does not hold the verdict; so an auditor can kill a rule's survivor with an example probe, close it, and pass the part with the oracle still blind there (finding A1).
// Not covered by: the executor's tests check the four outcomes and the verdict line, not the general closed-by-probe exit that sits right after them.
test('D3: a survivor in code a rule covers is not closed by the auditor\'s own probe, in every edition', () => {
  forEachEdition((content, edition) => {
    const text = flat(step(content, 6)) + ' ' + flat(content.slice(content.indexOf('## Findings'), content.indexOf('## Output format')));
    assert.match(text,
      /(code a rule covers|rule's code|a rule's survivor)[^.]*\bprobe\b[^.]*\b(does not|never|cannot|not)\b[^.]*\bclose|\bprobe\b[^.]*\b(does not|never|cannot|not)\b[^.]*\bclose[^.]*(code a rule covers|rule's code|a rule)/i,
      `${edition}: the text says the auditor's probe does not close a survivor in code a rule covers`);
  });
});

// Contract: I2, a rule proven without a property-testing library is proven by example tests that cite its id; item D of step 5 must not report such a rule for lacking an oracle model or a sabotage case.
// Breaks when: today already: item D lists "a test that cites the id; in an oracle test, its sabotage case; and a model that neither imports ... nor copies ...", and only the sabotage case is scoped to an oracle test, so a literal reader reports "no model" as a `defect` for a rule proven by example tests (finding A2).
// Not covered by: the executor's item D test matches each requirement's wording, not which kind of test each one applies to.
test('I2/I3: item D says what a rule proven by example tests (no library) owes, in every edition', () => {
  forEachEdition((content, edition) => {
    const itemD = clause(flat(step(content, 5)), '**D. Rules**', ['Report every finding']);
    assert.ok(itemD, `${edition}: item D`);
    assert.match(itemD, /example tests?|without a property-testing library|no property-testing library/i,
      `${edition}: item D names the example-test proof of a rule`);
  });
});

// Reaudit 1 (fix 1). The two probes above match how the fixed clauses of A1
// and A2 open; these pin where they end, as the executor's fix tests do for
// A3 to A7 (the lesson of finding A8).

// Contract: D3 as fixed for A1: in code a rule covers the auditor's probe never closes a survivor; only extending the rule's proof in a fix round does, it is never `closed-by-probe` and it holds the verdict below PASS, with no exit; Findings says the same.
// Breaks when: an exit is appended to the step 6 clause ("and holds the verdict below PASS, unless your example probe kills the mutant"); measured in reaudit 1, that edit in all three editions (sabotage R1) kept test/rules-audit-contracts.test.mjs, test/audit-contracts.test.mjs and this file green.
// Not covered by: the A1 probe above matches "code a rule covers ... probe ... does not ... close" anywhere in step 6 and Findings, and the Findings sentence alone satisfies it; no executor test reads the step 6 clause.
test('D3 (A1): the rule-code clause of step 6 and its Findings line end without an exit, in every edition', () => {
  forEachEdition((content, edition) => {
    const rest = clause(flat(step(content, 6)), 'In code a rule covers, your probe does not close it', [';']);
    assert.equal(rest,
      ': only extending the rule\'s proof in a fix round does (an action sequence that reaches the change, an observation that sees it, or a new rule), so it is never `closed-by-probe` and holds the verdict below PASS',
      `${edition}: the step 6 clause, to its end: "${rest}"`);
    const findings = flat(content.slice(content.indexOf('## Findings'), content.indexOf('## Output format')));
    const line = clause(findings, 'A survivor in code a rule covers is never `closed-by-probe`', ['.']);
    assert.equal(line, ': the auditor\'s probe does not close it (step 6)', `${edition}: the Findings sentence, to its end: "${line}"`);
  });
});

// Contract: I2 as fixed for A2: item D asks the sabotage case and the model of an oracle test only, and a rule proven by example tests, without a property-testing library, owes tests that cite its id and cover the edges the rule names, and no model.
// Breaks when: the new sentence's end is turned ("…cover the edges the rule names, and a model") or the model leaves the oracle-test scope again ("its sabotage case; and a model"); measured in reaudit 1 on the text in memory: the A2 probe above stays green on both.
// Not covered by: the A2 probe above checks only that item D names example tests; no executor test reads item D's new sentence (test/rules-contracts.test.mjs reads gen-spec and implement, not the audit).
test('I2 (A2): item D scopes the model to an oracle test and asks no model of example tests, in every edition', () => {
  forEachEdition((content, edition) => {
    const itemD = flat(step(content, 5));
    const owes = clause(itemD, 'A rule proven by example tests, in a project without a property-testing library, owes', ['.']);
    assert.equal(owes, ' tests that cite its id and cover the edges the rule names, and no model',
      `${edition}: what a rule proven by example tests owes, to its end: "${owes}"`);
    const oracle = clause(itemD, 'in an oracle test,', ['.']);
    assert.equal(oracle,
      ' its sabotage case and a model that neither imports the production code that runs the behavior nor copies expected values from production output',
      `${edition}: the oracle-test requirements, to their end: "${oracle}"`);
  });
});
