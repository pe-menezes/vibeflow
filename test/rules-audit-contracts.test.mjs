// Contracts of rules with an oracle, part 2 of the spec `oracle-laws`:
// - I3: the audit's step 6 (`6/7 sabotage`) runs the mutation check on risk
//   code and on the code each rule covers (the functions its oracle driver
//   calls, changed or not), gives each survivor in that code one of four
//   outcomes and never the label "equivalent mutant", and runs the check by
//   hand, under the hashed-copy rules of sabotage, where the project has no
//   mutation tool; step 5 checks each rule's proof (a test citing the id, its
//   sabotage case, a model independent of production) and the banned patterns
//   of the model and the check; the report carries `### Rules`, one line per
//   rule;
// - I5: a spec without `Rules:` keeps step 6 on risk code only and its
//   `### Rules` section says so; the property line of specs written before
//   `Rules:` is checked as a criterion of its DoD check, never reported for a
//   missing `Source:`, id or sabotage case.
// The field names and the report line are literals the PR body reads, so they
// are matched byte for byte; the prose is matched by meaning, on a copy with
// whitespace collapsed, in every edition with workflow logic, and the loop kit
// carries the new target where it states the mutation tool and in the
// auditor's briefing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUDIT_EDITIONS, auditAsRead } from './audit-text.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ');

const EDITIONS = {
  shared: 'plugins/vibeflow/skills/audit/SKILL.md',
  cursor: 'cursor/skills/vibeflow-audit/SKILL.md',
  copilot: 'copilot/github/prompts/vibeflow-audit.prompt.md',
};
const KIT = 'plugins/vibeflow/skills/implement/loop';

// An edition as the model reads it in a loop part: the SKILL.md, then the kit
// files it points at, where steps 6 and 7 live in full and the report lines
// only they write; the edition's kit path is written as `<kit>`, so the editions
// compare word for word.
const readEdition = (edition) => auditAsRead(edition).split(AUDIT_EDITIONS[edition].kit).join('<kit>');

const forEachEdition = (fn) => {
  for (const edition of Object.keys(EDITIONS)) fn(readEdition(edition), edition);
};

// A numbered step of the audit's Steps, from its "<n>. **" to the next one; a
// step said in the SKILL.md and again in full in a kit file is both parts.
function step(content, n) {
  const parts = [];
  for (let start = content.indexOf(`\n${n}. **`); start !== -1; start = content.indexOf(`\n${n}. **`, start + 1)) {
    const end = content.indexOf(`\n${n + 1}. `, start + 1);
    parts.push(content.slice(start, end === -1 ? undefined : end));
  }
  return parts.join('\n');
}

// The report template: the first fenced block after "## Output format", then
// the lines a run of steps 6 and 7 writes, from the kit file's "## Report lines".
function template(content) {
  const fence = (heading) => {
    const at = content.indexOf(heading);
    return at === -1 ? '' : /```[^\n]*\n([\s\S]*?)\n```/.exec(content.slice(at))?.[1] ?? '';
  };
  return [fence('## Output format'), fence('## Report lines')].join('\n');
}

// A `### <name>` section of the report template, up to the next one, in the
// SKILL.md's template and in the kit file's report lines.
function templateSection(content, name) {
  return [...template(content).matchAll(new RegExp(`### ${name}\\n([\\s\\S]*?)(?=\\n### |$)`, 'g'))]
    .map((match) => match[1]).join('\n');
}

const count = (text, needle) => text.split(needle).length - 1;

// ------------------------------------------------------------ I3, step 6

test('I3: step 6 keeps its stage name and adds the mutation check on the code a rule covers', () => {
  forEachEdition((content, edition) => {
    const raw = step(content, 6);
    assert.match(raw, /^\s*6\. \*\*Sabotage, only in risk code\*\*/, `${edition}: step 6 opens with its name`);
    assert.match(raw, /`6\/7 sabotage`/, `${edition}: the stage keeps its name`);
    const text = flat(raw);
    assert.match(text, /mutation check[^.]*code (each|a) rule covers/i, `${edition}: the mutation check covers the code of each rule`);
    assert.match(text, /functions the rule's oracle driver calls[^.]*changed in the part or not/i,
      `${edition}: the code a rule covers is the functions its driver calls, changed or not`);
    assert.match(text, /only on those functions, never on the whole project/i,
      `${edition}: the tool runs on those functions only`);
    assert.match(content, /`Stage: <k>\/7 <name>`/, `${edition}: still seven stages`);
    assert.doesNotMatch(content, /\/8 /, `${edition}: no eighth stage`);
  });
});

test('I3: a survivor in code a rule covers has one of four outcomes', () => {
  forEachEdition((content, edition) => {
    const text = flat(step(content, 6));
    assert.match(text, /survivor in code a rule covers has one of four outcomes/i, `${edition}: four outcomes`);
    assert.match(text, /action sequence that does not reach the change, or a check that does not look at it: a `risk-gap` finding/i,
      `${edition}: an unreached change or an unchecked effect is risk-gap`);
    assert.match(text, /rule is missing: a finding with cause `spec`[^;]*asked of the person/i,
      `${edition}: a missing rule is a spec-cause question`);
    assert.match(text, /no legal action sequence observes the change: dead code, a `low` finding that recommends removing it/i,
      `${edition}: dead code is low, with the removal recommended`);
    assert.match(text, /dead code[^;]*only after[^;]*missing (action )?sequence[^;]*observation[^;]*rule[^;]*ruled out/i,
      `${edition}: dead code only after the other causes are ruled out`);
    assert.match(text, /rule allows both answers: an allowed alternative, reported with the rule's clause and no finding/i,
      `${edition}: an allowed alternative cites the clause and opens no finding`);
  });
});

test('I3: a survivor is never labeled an equivalent mutant', () => {
  forEachEdition((content, edition) => {
    const text = flat(step(content, 6));
    assert.match(text, /never labeled an equivalent mutant/i, `${edition}: the label is banned`);
    assert.match(text, /fits none of the four[^.]*sequences tried and what they showed[^.]*`risk-gap`/i,
      `${edition}: a survivor that fits no outcome stays a risk-gap with the sequences tried`);
    assert.equal(count(flat(content).toLowerCase(), 'equivalent mutant'), 1, `${edition}: "equivalent mutant" only in the ban`);
  });
});

test('I3: with no mutation tool, the mutation check on the code a rule covers is done by hand under the sabotage copy rules', () => {
  forEachEdition((content, edition) => {
    const text = flat(step(content, 6));
    assert.match(text, /no mutation tool, the mutation check is done by hand there/i, `${edition}: by hand without a tool`);
    assert.match(text, /each under the same copy, hash and record rules as a sabotage/i,
      `${edition}: the same hashed-copy rules as sabotage`);
    assert.match(text, /mutation check uses the rule scope of item D/i,
      `${edition}: the mutation check uses the same rules as item D`);
    assert.match(text, /no risk code in the diff and no rule in scope, say so and skip the stage/i,
      `${edition}: the stage is skipped only with no risk code and no rule in scope`);
  });
});

// The sentence lives in step 6, the step it qualifies.
test('I3: "mutation mostly finds weak tests of correct code" holds only for code no rule covers', () => {
  forEachEdition((content, edition) => {
    const text = flat(step(content, 6));
    assert.match(text, /in code no rule covers, mutation mostly finds weak tests of correct code/i,
      `${edition}: the sentence is scoped to code no rule covers`);
    assert.match(text, /in code a rule covers[^.]*survivor is a gap in the rule's proof/i,
      `${edition}: in code a rule covers, a survivor is a proof gap`);
    assert.doesNotMatch(text, /testing scenarios; mutation mostly finds/i, `${edition}: the unscoped sentence is gone`);
  });
});

// ------------------------------------------------------------ I3, step 5

test('I3: step 5 checks the rules in scope for id, sabotage case and independent model', () => {
  forEachEdition((content, edition) => {
    const text = flat(step(content, 5));
    assert.match(text, /\*\*D\. Rules\*\*/, `${edition}: the review has a rules item`);
    assert.match(text, /a standalone audit checks every rule in the spec's `Rules:` fields/i,
      `${edition}: standalone scope`);
    assert.match(text, /in the loop, check only the rule ids the auditor briefing names for the part/i,
      `${edition}: scope inside the loop`);
    assert.match(text, /check for a test that cites the rule's id `R<n>`/i,
      `${edition}: a test that cites the id`);
    assert.match(text, /in an oracle test, its sabotage case/i, `${edition}: the oracle sabotage case`);
    assert.match(text, /model that neither imports the production code that runs the behavior nor copies expected values from production output/i,
      `${edition}: the model is independent of production`);
    assert.match(text, /each miss is a `defect` finding with cause `proof`/i, `${edition}: a miss is a defect with cause proof`);
    assert.match(text, /independence of the model is a judgment from reading it, not a guarantee/i,
      `${edition}: the independence check is review, not proof`);
  });
});

test('I3 (F5): step 5 lists the banned patterns of the model and the check', () => {
  forEachEdition((content, edition) => {
    const text = flat(step(content, 5));
    assert.match(text, /check whose only assertion is "does not throw", "exists" or "settles"/i,
      `${edition}: a check that asserts only that nothing broke`);
    assert.match(text, /unless the rule itself promises only that/i, `${edition}: the exception of a rule that promises only that`);
    assert.match(text, /same expression on both sides of a comparison/i, `${edition}: the same expression on both sides`);
    assert.match(text, /model that branches on the name of a generated case/i, `${edition}: a model that branches on a case name`);
  });
});

// ------------------------------------------------------------ I3, report

test('I3: the report template carries ### Rules with one line per rule, between Findings and Sabotage', () => {
  forEachEdition((content, edition) => {
    const lines = template(content).split('\n').map((l) => l.trim());
    const at = (heading) => lines.indexOf(heading);
    assert.ok(at('### Rules') > at('### Findings') && at('### Rules') < at('### Sabotage'),
      `${edition}: ### Rules sits between Findings and Sabotage`);
    const rules = templateSection(content, 'Rules').split('\n');
    assert.ok(rules.includes('- R<n> — <test> — sabotage case: <case | missing | n/a (example tests)> — mutants: <killed> killed, <survived> survived (<finding ids>)'),
      `${edition}: the rule line, word for word`);
  });
});

test('I3: the sabotage template records a mutant of a rule, its kill, its finding or its allowed alternative', () => {
  forEachEdition((content, edition) => {
    const sabotage = templateSection(content, 'Sabotage');
    assert.ok(sabotage.split('\n').includes('- <file:line> — mutant of R<n> — <the wrong change> — killed by <test> | survived → <finding id> | allowed alternative: <clause of R<n>>'),
      `${edition}: the mutant line`);
  });
});

// The verdict table holds every open `risk-gap` below PASS, and the severity
// line makes a survivor in code a rule covers a `risk-gap`.
test('I3: the verdict table holds the risk-gap of a rule below PASS', () => {
  forEachEdition((content, edition) => {
    const table = content.slice(content.indexOf('## Verdict table'), content.indexOf('## Independence and the loop kit'));
    assert.ok(table.split('\n').includes('| an open `defect` or `risk-gap` | PARTIAL |'), `${edition}: an open risk-gap holds the verdict below PASS`);
  });
});

// ------------------------------------------------------------ I5, compatibility

test('I5: a spec without Rules: keeps step 6 on risk code only, and ### Rules says the spec has none', () => {
  forEachEdition((content, edition) => {
    assert.match(flat(step(content, 6)), /spec without `Rules:` keeps this stage on risk code only/i,
      `${edition}: step 6 on risk code only`);
    assert.match(templateSection(content, 'Rules'), /"The spec has no rules\." when the spec has no rules, or "No rules in scope for this part\." when the spec has rules and the part has none in scope/,
      `${edition}: the report distinguishes a spec without rules from a part without rules in scope`);
    assert.match(flat(step(content, 5)), /skip this item when the audit has no rules in scope and say so in one line under `### Rules`/i,
      `${edition}: the rules item says it was skipped`);
  });
});

test('I5: the property line of specs written before Rules: is a DoD criterion, never a finding for a missing Source:, id or sabotage case', () => {
  forEachEdition((content, edition) => {
    const text = flat(step(content, 5));
    assert.match(text, /property line in the form "for any <input space>, <invariant>"[^.]*written before `Rules:`[^.]*checked as a criterion of its DoD check under A/i,
      `${edition}: the old property line is a DoD criterion`);
    assert.match(text, /never reported for lacking `Source:`, an id or a sabotage case/i,
      `${edition}: no finding for what the old form never had`);
    assert.ok(templateSection(content, 'Rules').split('\n').includes('- property (written before `Rules:`, no id) — <test> — checked as a DoD criterion'),
      `${edition}: the template line for an old property`);
  });
});

// ------------------------------------------------------------ editions

test('I3: the three editions state steps 5 and 6, the ### Rules template and the verdict rules word for word', () => {
  const parts = (content) => [
    flat(step(content, 5)),
    flat(step(content, 6)),
    templateSection(content, 'Rules'),
    flat(content.slice(content.indexOf('## Verdict rules'), content.indexOf('Update `.vibeflow/decisions.md`'))),
  ];
  const reference = parts(readEdition('shared'));
  for (const edition of Object.keys(EDITIONS)) {
    assert.deepEqual(parts(readEdition(edition)), reference, `${edition} differs from shared`);
  }
});

// ------------------------------------------------------------ the loop kit

test('I3: the loop principles run the mutation tool on the code each rule covers as well', () => {
  const principles = read(`${KIT}/principles.md`);
  const line = principles.split('\n').find((l) => l.includes('mutation tool'));
  assert.ok(line, 'the principles line on the mutation tool');
  assert.match(line, /part's lines and on the functions each rule's oracle driver calls \(or its example tests call\), changed or not/i,
    'the tool also runs on the code each rule covers');
  assert.match(line, /audit workflow's step 6/i, 'the outcomes of a survivor stay in the audit workflow');
  assert.doesNotMatch(line, /dead code|allowed alternative|equivalent mutant/i, 'the four outcomes are not copied here');
  const lines = principles.split('\n').length;
  const words = principles.split(/\s+/).filter(Boolean).length;
  assert.ok(lines < 150 && words < 3000, `principles.md stays under its ceiling (${lines} lines, ${words} words)`);
});

test('I3: the auditor briefing carries the rules of the part in its risk block', () => {
  const briefings = read(`${KIT}/briefings.md`);
  const auditor = /## Auditor\n\n```markdown\n([\s\S]*?)\n```/.exec(briefings);
  assert.ok(auditor, 'the auditor template');
  const risk = /## Risk and sabotage\n([\s\S]*?)\n## /.exec(auditor[1])?.[1] ?? '';
  const line = risk.split('\n').find((l) => l.startsWith('* ') && l.includes('`R<n>`'));
  assert.ok(line, 'a risk item for the rules of the part');
  assert.match(line, /functions its oracle driver calls \(or its example tests call\)/i, 'each rule with the functions its driver or example tests call');
  assert.match(line, /mutation check[^.]*step 6/i, 'the mutation check covers them, as audit step 6 says');
  assert.match(line, /`none` when the part has no rules/i, 'none when the part has no rules');
  assert.match(line, /these ids scope item D and the mutation check/i, 'the briefing names the rule ids for review and mutation');
  assert.match(risk, /survivors on the part's lines and on the functions the rules cover/i,
    'the mutation tool report covers the rules too');
});

test('the part 2 texts use the rule vocabulary, not the earlier one', () => {
  forEachEdition((content, edition) => {
    for (const n of [5, 6]) {
      assert.doesNotMatch(step(content, n), /\blaws?\b|`Laws:`|`L<n>`|Authority:|calibration|histories|gap check/i,
        `${edition}: step ${n} keeps an earlier name`);
    }
    assert.doesNotMatch(templateSection(content, 'Rules'), /\blaws?\b|calibration/i, `${edition}: ### Rules keeps an earlier name`);
  });
});

// ------------------------------------------------------------ fix 1 (audit A3 to A7)
// Each contract pins where its clause ends, not only how it opens: the audit
// of part 2 measured that an exception appended at the end of a sentence
// leaves an opening-only regex green (finding A8).

// The rest of `text` after `opening`, up to the first of `stops`.
function after(text, opening, stops = ['.']) {
  const at = text.indexOf(opening);
  if (at === -1) return null;
  const rest = text.slice(at + opening.length);
  const ends = stops.map((s) => rest.indexOf(s)).filter((i) => i !== -1);
  return rest.slice(0, ends.length ? Math.min(...ends) : undefined);
}

test('A3: a rule\'s Limits: never closes a survivor; the allowed alternative cites the rule\'s promise', () => {
  forEachEdition((content, edition) => {
    const text = flat(step(content, 6));
    const rest = after(text, 'The allowed alternative cites a clause of the rule\'s promise, never of its `Limits:`');
    assert.equal(rest,
      ': a stated limit closes no survivor, and one that only the `Limits:` would explain is a `risk-gap`, or a finding with cause `spec` when the rule that would cover it is missing',
      `${edition}: the Limits: clause, to its end`);
  });
});

test('A4: the mutation check on rule code is sabotage with its own target, and the kit\'s "only" lines say so', () => {
  forEachEdition((content, edition) => {
    const rest = after(flat(step(content, 6)), 'The mutation check on the code a rule covers is the same technique as sabotage');
    assert.equal(rest, ', with its own target', `${edition}: the sentence, to its end`);
  });
  const principles = read(`${KIT}/principles.md`).split('\n').find((l) => l.includes('Sabotage is done only by the auditor'));
  assert.match(principles ?? '', /outside the mutation check on the code a rule covers, and only in risk code: money and totals, credentials and permissions, deleting or overwriting data, date and time boundaries\./,
    'principles: sabotage only in risk code, outside the mutation check');
  const briefings = read(`${KIT}/briefings.md`).split('\n').find((l) => l.startsWith('* sabotage only there'));
  assert.match(briefings ?? '', /^\* sabotage only there, outside the mutation check on the code a rule covers \(next item\), each undone/,
    'auditor briefing: sabotage only there, outside the mutation check');
});

test('A5: the severity definitions cover a rule without its proof and a risk-gap in code a rule covers', () => {
  forEachEdition((content, edition) => {
    const findings = flat(content.slice(content.indexOf('## Findings'), content.indexOf('## Output format')));
    const severity = after(findings, '- Severity, by what whoever uses this gets if it ships as it is: ', ['- Cause:']);
    assert.equal(severity?.trim(),
'- `defect`: wrong behavior someone meets in ordinary use, or that, however rare, loses or exposes data, moves money, gives access, sends something or stops someone\'s work. A broken rule is one, and so are a rule without the proof that item D of step 5 asks for and a finding under the verdict table\'s budget, anti-scope or deviation row. - `limit`: wrong behavior that is rare or needs an odd setup, and does none of that harm. It gets one line saying how it is reached, and no fix, test or new round. In doubt about the harm, it is a `defect`. - `risk-gap`: code right, in risk code or code a rule covers (step 6), with no test to stop what would be a `defect`. - `low`: anything else.',
      `${edition}: the severity line, to its end`);
    assert.match(findings, /`proof` \(code right, test missing or weak\),/, `${edition}: the proof cause is unchanged`);
  });
});

test('A6: the target runs down to each decision a rule depends on, with a mutant on each', () => {
  forEachEdition((content, edition) => {
    const text = flat(step(content, 6));
    const target = after(text, 'functions the rule\'s oracle driver calls (or its example tests call), changed in the part or not');
    assert.equal(target,
      ', and the project\'s own functions those call, down to each decision the rule depends on (a comparison, a condition, a sort key); outside libraries stay out',
      `${edition}: the target, to its end`);
    const each = after(text, 'At least one mutant targets each of those decisions');
    assert.equal(each, ', from the tool or by hand', `${edition}: a mutant on each decision`);
  });
  const principles = read(`${KIT}/principles.md`).split('\n').find((l) => l.includes('mutation tool'));
  assert.match(principles ?? '', /oracle driver calls \(or its example tests call\), changed or not, and the project's functions they call, down to each decision the rule depends on, before the audit/,
    'principles: the target down to each decision');
  const briefings = read(`${KIT}/briefings.md`).split('\n').find((l) => l.startsWith('* rules of this part:'));
  assert.match(briefings ?? '', /functions its oracle driver calls \(or its example tests call\) and the project's functions they call, down to each decision the rule depends on>/,
    'auditor briefing: the target down to each decision');
});

test('A7: when the mutation check did not run, the ### Rules line says not run, with why', () => {
  forEachEdition((content, edition) => {
    assert.ok(templateSection(content, 'Rules').split('\n').includes('- R<n> — <test> — sabotage case: <case | missing | n/a (example tests)> — mutants: not run (<why>)'),
      `${edition}: the not-run line in the template`);
    const rest = after(flat(step(content, 6)), 'Each line of `### Rules` then says `mutants: not run (<why>)`');
    assert.equal(rest, '', `${edition}: step 6 says what ### Rules writes when the stage is skipped, and nothing more`);
  });
});
