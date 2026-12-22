// The audit's stages and verdict, in each of the three audit editions.
//
// The verdict comes from one closed table, in its own section near the top of
// the file: after a conversation is compacted the host hands back only the
// first part of each skill, so the section ends before byte 12,000. Its rows
// are the ten of the shared contract (nothing to audit, an unresolved CRITICAL
// or HIGH gate finding and a test that fails now and was not shown failing on
// the base fail; an unmet or unverifiable DoD check fails; an unresolved
// WARNING, files over the budget or an anti-scope item done without a
// recorded approval, an unjustified deviation and an open `defect` or
// `risk-gap` give PARTIAL; none of them gives PASS), its closing sentence says
// that the most severe row that applies is the verdict and that nothing
// outside the table changes it, and the old "Verdict rules" section repeats
// none of its rows.
//
// The Critical Gate scans before the tests run, and with an unresolved
// CRITICAL or HIGH finding nothing that runs the change runs after it; the
// re-audit scans before its tests too. A failing test is run again on the base
// in a detached worktree outside the project, and the git commands the step
// names are run here to show they leave the checkout alone. The review counts
// the files against the budget and walks the anti-scope, and names the test
// behind each guard of risk code by reading, in every audit. The git command
// that reads a file the package left out ignores textconv and external diff
// drivers, run here against both. The report carries `### Tests`, `### Scope`
// and a line under the verdict naming the rows that applied.
//
// Each check holds by meaning: it proves its force on the edition's own text
// by rejecting the inverted or narrowed rule and by accepting a faithful
// rewrite, in the mould of critical-gate-language-agnostic.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withSandbox } from './loop-helpers.mjs';
import { AUDIT_EDITIONS, reauditMode } from './audit-text.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

const EDITIONS = {
  shared: 'plugins/vibeflow/skills/audit/SKILL.md',
  cursor: 'cursor/skills/vibeflow-audit/SKILL.md',
  copilot: 'copilot/github/prompts/vibeflow-audit.prompt.md',
};

// The word ceiling of each edition (`wc -w`): the words of the delivered text,
// rounded up to the next ten, after the steps that only a loop part, `--probes`,
// a re-audit, a consolidation or a missing knowledge base read moved to the kit
// (8,660, 8,350 and 8,340 before), and after the knowledge base section came to
// carry its three states and the stop of `missing here` in the audit's own
// text, as in the other guarded workflows. To raise one, a new line takes
// another out, or the PR says why it cannot.
const WORD_CEILING = { shared: 6040, cursor: 5860, copilot: 5840 };

const BYTE_LIMIT = 12000;

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const fold = (text) => text.replace(/\s+/g, ' ').trim();

function forEachEdition(check) {
  for (const [edition, path] of Object.entries(EDITIONS)) check(read(path), edition);
}

// A `## ` section, from its heading line to the next `## ` heading at the
// start of a line (or the end of the file), and where it ends.
function sectionAt(raw, heading) {
  const start = raw.indexOf(`\n${heading}\n`);
  if (start === -1) return null;
  const next = raw.indexOf('\n## ', start + heading.length + 2);
  const end = next === -1 ? raw.length : next;
  return { text: raw.slice(start + 1, end), start: start + 1, end };
}

function mustSection(raw, heading, edition) {
  const found = sectionAt(raw, heading);
  assert.ok(found, `${edition}: the "${heading}" section`);
  return found;
}

// The text between two markers, the first found from the start and the second
// after it.
function between(raw, from, to, edition) {
  const a = raw.indexOf(from);
  const b = raw.indexOf(to, a + from.length);
  assert.ok(a !== -1 && b !== -1, `${edition}: from "${from}" to "${to}"`);
  return raw.slice(a, b);
}

const sentences = (text) => fold(text).split(/(?<=\.)\s+(?=[A-Z`(])/).map((s) => s.trim()).filter(Boolean);

// ------------------------------------------------------------ the table

const VERDICTS = new Set(['FAIL', 'PARTIAL', 'PASS']);
const UNRESOLVED = /\b(unresolved|without (an? )?(valid )?override|with no (valid )?override)\b/i;
const NO_APPROVAL = /\b(no|without (an?)?) ?recorded approval\b/i;

// What a row is about, by meaning. A row that reads as two of these, or as
// none, is not a row of the contract.
const ROW_KINDS = {
  empty: (f) => /\bnothing to audit\b/i.test(f),
  gateBlock: (f) => /\bCRITICAL\b/.test(f) && /\bHIGH\b/.test(f) && UNRESOLVED.test(f),
  newFailure: (f) => /\btests?\b/i.test(f) && /\bfail/i.test(f) && /\b(not|never)\b[^|]*\bbase\b/i.test(f),
  dod: (f) => /\bDoD\b/.test(f) && /\b(not met|unmet|fails)\b/i.test(f) && /\b(cannot|can't|could not) be verified\b|\bunverifiable\b/i.test(f),
  gateWarning: (f) => /\bWARNING\b/.test(f) && !/\b(CRITICAL|HIGH)\b/.test(f) && UNRESOLVED.test(f),
  budget: (f) => /\bbudget\b/i.test(f) && /\b(more|over|exceed\w*)\b/i.test(f) && NO_APPROVAL.test(f),
  antiScope: (f) => /\banti-scope\b/i.test(f) && /\bdone\b/i.test(f) && NO_APPROVAL.test(f),
  deviation: (f) => /\bdeviation\b/i.test(f) && /\b(pattern|convention)\b/i.test(f) && /\b(no|without( a)?) justification\b/i.test(f),
  open: (f) => /\bopen\b/i.test(f) && /`defect`/.test(f) && /`risk-gap`/.test(f),
  none: (f) => /\bnone of the rows\b/i.test(f),
};
const EXPECTED = {
  empty: 'FAIL', gateBlock: 'FAIL', newFailure: 'FAIL', dod: 'FAIL',
  gateWarning: 'PARTIAL', budget: 'PARTIAL', antiScope: 'PARTIAL', deviation: 'PARTIAL', open: 'PARTIAL',
  none: 'PASS',
};

function kindOf(finding) {
  const kinds = Object.entries(ROW_KINDS).filter(([, is]) => is(finding)).map(([kind]) => kind);
  return kinds.length === 1 ? kinds[0] : null;
}

// The rows of the first markdown table of a block: [finding, verdict].
function tableRows(text) {
  const lines = text.split('\n').map((line) => line.trim()).filter((line) => line.startsWith('|'));
  return lines
    .map((line) => line.slice(1, -1).split('|').map((cell) => cell.trim()))
    .filter((cells) => !/^-+$/.test(cells[0]) && cells[1] !== 'Verdict');
}

// The table contract, by meaning: every row is one kind of the contract, each
// kind once, each with its verdict, and the PASS row last.
function isContractTable(rows) {
  if (rows.length !== Object.keys(EXPECTED).length) return false;
  const seen = new Set();
  for (const [finding, verdict] of rows) {
    const kind = kindOf(finding ?? '');
    if (!kind || seen.has(kind) || !VERDICTS.has(verdict) || EXPECTED[kind] !== verdict) return false;
    seen.add(kind);
  }
  return kindOf(rows.at(-1)[0]) === 'none';
}

const rowOf = (rows, kind) => rows.findIndex(([finding]) => kindOf(finding) === kind);
const setCell = (rows, kind, cell, value) => rows.map((row, i) => (i === rowOf(rows, kind) ? (cell === 0 ? [value, row[1]] : [row[0], value]) : row));

const TABLE_MUTATIONS = {
  'files over the budget pass': (rows) => setCell(rows, 'budget', 1, 'PASS'),
  'a WARNING fails': (rows) => setCell(rows, 'gateWarning', 1, 'FAIL'),
  'any failing test fails, the base aside': (rows) => setCell(rows, 'newFailure', 0, 'a test that fails'),
  'the anti-scope row is gone': (rows) => rows.filter((_, i) => i !== rowOf(rows, 'antiScope')),
  'a low finding gives PARTIAL': (rows) => [...rows.slice(0, -1), ['a `low` finding', 'PARTIAL'], rows.at(-1)],
  'the PASS row comes first': (rows) => [rows.at(-1), ...rows.slice(0, -1)],
  'the budget row needs no approval': (rows) => setCell(rows, 'budget', 0, "more changed files than the spec's budget"),
  'an unverifiable DoD check gives PARTIAL': (rows) => setCell(rows, 'dod', 1, 'PARTIAL'),
};
const TABLE_REWRITES = {
  'two FAIL rows swap': (rows) => [rows[1], rows[0], ...rows.slice(2)],
  'rows reworded': (rows) => setCell(
    setCell(rows, 'budget', 0, 'the change touches more files than the budget the spec sets, without a recorded approval'),
    'gateBlock', 0, 'a Critical Gate finding of CRITICAL or HIGH severity without a valid override'),
};

test('the verdict table holds the ten rows of the contract, and rejects an inverted or missing row', () => {
  forEachEdition((raw, edition) => {
    const rows = tableRows(mustSection(raw, '## Verdict table', edition).text);
    assert.ok(isContractTable(rows), `${edition}: the table is the contract's: ${JSON.stringify(rows)}`);
    for (const [name, mutate] of Object.entries(TABLE_MUTATIONS)) {
      assert.equal(isContractTable(mutate(rows)), false, `${edition}: rejected, ${name}`);
    }
    for (const [name, rewrite] of Object.entries(TABLE_REWRITES)) {
      assert.ok(isContractTable(rewrite(rows)), `${edition}: accepted, ${name}`);
    }
  });
});

// The closing sentence: the most severe row that applies is the verdict, and
// nothing outside the table changes it. It is the section's last sentence.
function closesTheTable(sectionText) {
  const last = sentences(sectionText.slice(sectionText.lastIndexOf('|') + 1)).at(-1) ?? '';
  return /\bmost severe\b/i.test(last) && /\brows?\b/i.test(last) && /\bappl(y|ies)\b/i.test(last)
    && /\bnothing (outside|beyond|else)\b[^.]*\b(changes|sets|moves|lowers|raises)\b/i.test(last)
    && !/\b(least|first)\b/i.test(last);
}

const CLOSING_MUTATIONS = {
  'the least severe row': (text) => text.replace(/most severe/, 'least severe'),
  'the first row that applies': (text) => text.replace(/most severe row/, 'first row'),
  'something outside may change it': (text) => text.replace(/nothing outside this table changes it/, 'a reviewer may still change it'),
  'the sentence no longer closes the section': (text) => `${text} The Steps say when each row is checked.`,
};
const CLOSING_REWRITE = (text) => `${text.slice(0, text.lastIndexOf('. The verdict is') + 1)} Of the rows that apply, the most severe one gives the verdict, and nothing beyond this table changes it.`;

test('the table closes with its rule: the most severe row that applies, and nothing outside it', () => {
  forEachEdition((raw, edition) => {
    const text = fold(mustSection(raw, '## Verdict table', edition).text);
    assert.ok(closesTheTable(text), `${edition}: the closing sentence`);
    for (const [name, mutate] of Object.entries(CLOSING_MUTATIONS)) {
      const mutated = mutate(text);
      assert.notEqual(mutated, text, `${edition}: ${name} changes the text`);
      assert.equal(closesTheTable(mutated), false, `${edition}: rejected, ${name}`);
    }
    assert.ok(closesTheTable(CLOSING_REWRITE(text)), `${edition}: accepted, a faithful rewrite`);
  });
});

// What never lowers the verdict, and what a recorded approval is.
const NOT_LOWERING = [/`low`/, /`closed-by-probe`/, /\bINFO\b/, /\b(valid )?override\b/, /\bbase too\b|\balready existed\b|\bsame failure on the base\b/, /\bknowledge base\b/];
const APPROVAL_FORMS = [/`Decision:`[^.]*\bledger\b/, /\bspec\b/, /\bPR (body|description)\b/, /\bperson's word\b|\bconversation\b/];

function listsWhatNeverLowers(sectionText) {
  const sentence = sentences(sectionText).find((s) => /\b(never|do not|does not) lower the verdict\b/i.test(s));
  return Boolean(sentence) && NOT_LOWERING.every((item) => item.test(sentence));
}
function definesApproval(sectionText) {
  const sentence = sentences(sectionText).find((s) => /\brecorded approval is\b/i.test(s));
  return Boolean(sentence) && APPROVAL_FORMS.every((item) => item.test(sentence));
}

test('the table says what never lowers the verdict and what a recorded approval is', () => {
  forEachEdition((raw, edition) => {
    const text = fold(mustSection(raw, '## Verdict table', edition).text);
    assert.ok(listsWhatNeverLowers(text), `${edition}: what never lowers the verdict`);
    assert.equal(listsWhatNeverLowers(text.replace(/`closed-by-probe`,?/, '')), false, `${edition}: rejected, closed-by-probe left out`);
    assert.equal(listsWhatNeverLowers(text.replace(/never lower the verdict/, 'lower the verdict')), false, `${edition}: rejected, they lower it`);
    assert.ok(listsWhatNeverLowers(text.replace(/These never lower the verdict:/, 'None of these lowers the verdict, and so they never lower the verdict:')), `${edition}: accepted, reworded`);
    assert.ok(definesApproval(text), `${edition}: what a recorded approval is`);
    assert.equal(definesApproval(text.replace(/,? or the person's word in the conversation/, '')), false, `${edition}: rejected, the person's word left out`);
  });
});

// Where the section ends, in bytes, and that it comes before the steps.
function endsInTime(raw) {
  const found = sectionAt(raw, '## Verdict table');
  const steps = raw.indexOf('\n## Steps\n');
  return Boolean(found) && Buffer.byteLength(raw.slice(0, found.end), 'utf8') < BYTE_LIMIT && found.end <= steps;
}

test('the verdict table ends before byte 12,000, ahead of the steps', () => {
  forEachEdition((raw, edition) => {
    assert.ok(endsInTime(raw), `${edition}: the section ends before byte ${BYTE_LIMIT} and before ## Steps`);
    const pushed = raw.replace('\n## Verdict table\n', `\n${'x'.repeat(BYTE_LIMIT)}\n\n## Verdict table\n`);
    assert.equal(endsInTime(pushed), false, `${edition}: rejected, the section pushed past byte ${BYTE_LIMIT}`);
    const late = mustSection(raw, '## Verdict table', edition);
    const moved = raw.slice(0, late.start) + raw.slice(late.end + 1).replace('\n## Findings\n', `\n${late.text}\n## Findings\n`);
    assert.equal(endsInTime(moved), false, `${edition}: rejected, the section moved after the steps`);
  });
});

// The old section of verdict rules: no sentence of it is a row of the table,
// nor sets a verdict.
function repeatsTheTable(rulesText) {
  return sentences(rulesText).some((s) => kindOf(s) !== null
    || /→ \*{0,2}(FAIL|PARTIAL|PASS)\b|\bcaps the verdict\b|\bkeeps the verdict below PASS\b|\bis FAIL\b/.test(s));
}

test('the verdict rules section repeats no row of the table', () => {
  forEachEdition((raw, edition) => {
    const rules = mustSection(raw, '## Verdict rules', edition).text;
    assert.equal(repeatsTheTable(rules), false, `${edition}: the verdict rules repeat the table`);
    for (const line of [
      '- Any failing test → FAIL, regardless of DoD or pattern status.',
      '- An open `defect` or `risk-gap` keeps the verdict below PASS.',
      '- An unresolved WARNING caps the verdict at PARTIAL.',
    ]) {
      assert.ok(repeatsTheTable(`${rules}\n${line}\n`), `${edition}: rejected, ${line}`);
    }
    assert.equal(repeatsTheTable(`${rules}\n- A \`spec\`-cause finding is asked of the person.\n`), false, `${edition}: accepted, a routing line`);
  });
});

// ------------------------------------------------------------ the stages

const STAGES = ['1/7 package', '2/7 spec', '3/7 critical-gate', '4/7 tests', '5/7 review', '6/7 sabotage', '7/7 probes'];

// The stage of each numbered step of "## Steps", in order: the first
// `<k>/7 <name>` label after the step's opening line and before the next.
function stagesOf(stepsText) {
  const heads = [...stepsText.matchAll(/^(\d)\. \*\*/gm)].map((m) => ({ n: Number(m[1]), at: m.index }));
  const out = [];
  heads.forEach((head, i) => {
    const end = heads[i + 1]?.at ?? stepsText.length;
    const label = /`(\d\/7 [a-z-]+)`/.exec(stepsText.slice(head.at, end))?.[1];
    if (label) out.push(`${head.n}:${label}`);
  });
  return out;
}
const inOrder = (stepsText) => JSON.stringify(stagesOf(stepsText)) === JSON.stringify(STAGES.map((s) => `${s[0]}:${s}`));

test('the steps run the seven stages in the contract order, the Critical Gate before the tests', () => {
  forEachEdition((raw, edition) => {
    const steps = mustSection(raw, '## Steps', edition).text;
    assert.ok(inOrder(steps), `${edition}: ${JSON.stringify(stagesOf(steps))}`);
    const swapped = steps.replace('`3/7 critical-gate`', '`@@`').replace('`4/7 tests`', '`3/7 tests`').replace('`@@`', '`4/7 critical-gate`');
    assert.equal(inOrder(swapped), false, `${edition}: rejected, the tests before the gate`);
    const renamed = steps.replace(/\*\*Critical Gate — [^*]+\*\*/, '**Critical Gate — the safety scan**');
    assert.ok(inOrder(renamed), `${edition}: accepted, a step title reworded`);
    const gate = /^(\d)\. \*\*[^*]*Critical Gate/m.exec(steps)?.[1];
    const tests = /^(\d)\. \*\*Tests\*\*/m.exec(steps)?.[1];
    assert.ok(Number(gate) < Number(tests), `${edition}: the Critical Gate step comes before the Tests step`);
  });
});

// Step 4 (tests): its opening paragraph, up to its first bullet.
const testsStep = (raw, edition) => between(raw, '4. **Tests** (`4/7 tests`)', '5. **Review**', edition);
const opening = (step) => fold(step.split(/\n\s+- /)[0]);

// After an unresolved CRITICAL or HIGH finding nothing that runs the change
// runs (suite, sabotage, probe); `### Tests` says the tests did not run and
// why; the review goes on by reading. The FAIL is the verdict table's row.
function stopsWhatRunsTheChange(text) {
  return /\bCRITICAL or HIGH\b/.test(text) && UNRESOLVED.test(text)
    && /\bnothing that (runs|executes) the change (runs|is run)\b/i.test(text)
    && /\bsuite\b/i.test(text) && /\bsabotage\b/i.test(text) && /\bprobe\b/i.test(text)
    && /`### Tests`[^.]*\b(did not run|were not run)\b[^.]*\bwhy\b/i.test(text)
    && /\b(step 5|review)\b[^.]*\b(goes on|continues)\b[^.]*\breading\b/i.test(text)
    && !/\baudit (stops|ends)\b/i.test(text);
}

const STOP_MUTATIONS = {
  'the suite still runs': (t) => t.replace(/nothing that runs the change runs/, 'the suite still runs'),
  'a probe may still run': (t) => t.replace(/,? probe\)/, ')'),
  'the audit stops': (t) => t.replace(/step 5 goes on by reading/, 'the audit stops'),
  'no reason given': (t) => t.replace(/ and why/, ''),
};
const STOP_REWRITE = 'When step 3 leaves a CRITICAL or HIGH finding unresolved, nothing that executes the change is run from then on: no suite, no sabotage (step 6), no probe (step 7). `### Tests` records that the tests were not run and why, and the review continues by reading.';

test('after an unresolved CRITICAL or HIGH finding nothing that runs the change runs, and the review goes on by reading', () => {
  forEachEdition((raw, edition) => {
    const text = opening(testsStep(raw, edition));
    assert.ok(stopsWhatRunsTheChange(text), `${edition}: ${text}`);
    for (const [name, mutate] of Object.entries(STOP_MUTATIONS)) {
      const mutated = mutate(text);
      assert.notEqual(mutated, text, `${edition}: ${name} changes the text`);
      assert.equal(stopsWhatRunsTheChange(mutated), false, `${edition}: rejected, ${name}`);
    }
    assert.ok(stopsWhatRunsTheChange(STOP_REWRITE), 'accepted, a faithful rewrite');
  });
});

// The re-audit mode lives in the kit file the edition points at for it.
function reauditText(edition) {
  const text = reauditMode(edition);
  assert.ok(text, `${edition}: the kit's re-audit mode`);
  return text;
}

// The re-audit scans the fix diff before it runs a test.
const reauditRun = (raw, edition) => fold(between(reauditText(edition), '\n3. ', '\n4. ', edition));
function scansBeforeTests(text) {
  const gate = text.search(/\bCritical Gate\b/);
  const suite = text.search(/\b(run|runs) the suite\b/i);
  return gate !== -1 && suite !== -1 && gate < suite && /\bstep 4\b/.test(text);
}

test('the re-audit runs the Critical Gate on the fix diff before any test', () => {
  forEachEdition((raw, edition) => {
    const text = reauditRun(raw, edition);
    assert.ok(scansBeforeTests(text), `${edition}: ${text}`);
    const old = 'Run the suite and the audit\'s probes; a failing test is FAIL, as in a full audit. The Critical Gate runs on the fix diff.';
    assert.equal(scansBeforeTests(old), false, 'rejected, the v1.23.1 order');
    assert.ok(scansBeforeTests('First the Critical Gate runs on the fix diff, under the stop of step 4; then run the suite and the probes.'), 'accepted, a rewrite');
  });
});

// ------------------------------------------------------------ the base

// The bullet of step 4 on a failing test.
const failingBullet = (raw, edition) => fold(/\n\s+- A test that fails[\s\S]*?(?=\n\s+- |$)/.exec(testsStep(raw, edition))?.[0] ?? '');

// The failure counts as old only when the base shows the same one (the same
// test, with the same assertion or error); a base that cannot run the test (a
// module not installed, a build artifact missing in the fresh worktree) has
// shown nothing, and the test runs again there with the installed dependencies
// linked in. The worktree is added with the project's hooks off.
function rerunsOnTheBase(text) {
  const sameFailure = /\bfails on the base too\b[^.;]*\bsame failure\b[^.;]*\bsame test\b[^.;]*\b(assertion|error)\b[^.;]*\balready existed\b[^.]*\bgoes on\b/i;
  const cannotRun = /\bcannot run the test\b[^.]*\b(module|dependenc)[^.]*\bbuild artifact\b[^.]*\b(not shown|shown nothing)\b[^.]*\blink\w*\b[^.]*\binstalled\b[^.]*\bagain\b/i;
  return /\bagain on the (package's )?base\b/i.test(text)
    && /`git -c core\.hooksPath=\/dev\/null worktree add --detach [^`]+`/.test(text)
    && /\boutside the project\b/i.test(text)
    && /`git worktree remove [^`]+`/.test(text)
    && /\bwithout installing (any )?dependenc/i.test(text)
    && /\balready installed\b[^.]*\blinked\b/i.test(text)
    && /\bcheckout is never touched\b/i.test(text)
    && sameFailure.test(text)
    && cannotRun.test(text)
    && /\bnot shown failing on the base\b[^.]*\bfailure of the change\b/i.test(text);
}

const BASE_MUTATIONS = {
  'inside the project': (t) => t.replace(/outside the project/, 'inside the project, under `.vibeflow/base/`'),
  'dependencies installed': (t) => t.replace(/without installing dependencies/, 'after installing dependencies'),
  'not shown counts as old': (t) => t.replace(/one not shown failing on the base is a failure of the change/, 'one not shown failing on the base already existed too'),
  'the checkout may be touched': (t) => t.replace(/The person's checkout is never touched\. ?/, ''),
  'the audit stops on an old failure': (t) => t.replace(/already existed, and the audit goes on/, 'already existed, and the audit stops'),
  'any failure on the base counts as old': (t) => t.replace(/ with the same failure \([^)]*\),/, ''),
  'a base that cannot run the test counts as old': (t) => t.replace(/A base that cannot run the test[^.]*\./, 'A base that cannot run the test shows the failure too.'),
  'not run again with the dependencies linked': (t) => t.replace(/: link[^.]*again\./, '.'),
  'the hooks run': (t) => t.replace(/git -c core\.hooksPath=\/dev\/null worktree add/, 'git worktree add'),
};

// The command of a backticked template, with its placeholders filled. The
// opening is a regular expression for the words before the placeholders.
function commandFrom(text, opening, values) {
  const template = new RegExp('`(' + opening + ' [^`]*)`').exec(text)?.[1];
  assert.ok(template, `a \`${opening} ...\` command`);
  return template.split(' ').slice(1).map((token) => values[token] ?? token);
}
const WORKTREE_ADD = 'git (?:-c \\S+ )*worktree add';

test('a failing test is run again on the base in a detached worktree outside the project, without installing anything', () => {
  forEachEdition((raw, edition) => {
    const text = failingBullet(raw, edition);
    assert.ok(rerunsOnTheBase(text), `${edition}: ${text}`);
    for (const [name, mutate] of Object.entries(BASE_MUTATIONS)) {
      const mutated = mutate(text);
      assert.notEqual(mutated, text, `${edition}: ${name} changes the text`);
      assert.equal(rerunsOnTheBase(mutated), false, `${edition}: rejected, ${name}`);
    }
  });
});

test('the worktree commands step 4 names check out the base apart and leave the checkout as it was', () => {
  forEachEdition((raw, edition) => {
    const text = failingBullet(raw, edition);
    withSandbox((box) => {
      box.write('src/rules.ts', 'export const x = 2\n');
      box.git('commit', '-qam', 'the change');
      box.write('src/rules.ts', 'export const x = 3\n');
      const head = box.git('rev-parse', 'HEAD');
      const status = box.git('status', '--porcelain');
      const folder = realpathSync(mkdtempSync(join(tmpdir(), 'vibeflow-base-')));
      try {
        const values = { '<folder>': folder, '<base>': box.base };
        const add = commandFrom(text, WORKTREE_ADD, values);
        const added = spawnSync('git', add, { cwd: box.repo, env: box.env(), encoding: 'utf8' });
        assert.equal(added.status, 0, `${edition}: ${added.stderr}`);
        const there = (...args) => spawnSync('git', args, { cwd: folder, env: box.env(), encoding: 'utf8' }).stdout;
        assert.equal(there('rev-parse', 'HEAD').trim(), box.base, `${edition}: the worktree holds the base`);
        assert.equal(there('symbolic-ref', '-q', 'HEAD'), '', `${edition}: detached, on no branch`);
        assert.equal(readFileSync(join(folder, 'src/rules.ts'), 'utf8'), 'export const x = 1\n', `${edition}: the base's file`);
        const remove = commandFrom(text, 'git worktree remove', values);
        const removed = spawnSync('git', remove, { cwd: box.repo, env: box.env(), encoding: 'utf8' });
        assert.equal(removed.status, 0, `${edition}: ${removed.stderr}`);
        assert.equal(existsSync(folder), false, `${edition}: the worktree is gone`);
        assert.equal(box.git('worktree', 'list', '--porcelain').match(/^worktree /gm).length, 1, `${edition}: one worktree left`);
        assert.equal(box.git('rev-parse', 'HEAD'), head, `${edition}: HEAD as it was`);
        assert.equal(box.git('status', '--porcelain'), status, `${edition}: the uncommitted change as it was`);
        assert.equal(readFileSync(join(box.repo, 'src/rules.ts'), 'utf8'), 'export const x = 3\n', `${edition}: the person's file untouched`);
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    });
  });
});

// The worktree add of step 4 runs after the gate, on the base: a
// `post-checkout` hook of the project, in `.git/hooks/` or in a folder the
// project's own `core.hooksPath` names, would run the project's code there.
// The command runs here against both kinds of hook, and the same command
// without the option is shown to run them, so the hooks are real.
function hookRuns(add, where) {
  return withSandbox((box) => {
    const marker = join(box.root, 'hook-ran');
    const body = `#!/bin/sh\necho ran > '${marker}'\n`;
    if (where === 'project config') {
      box.write('.husky/post-checkout', body);
      chmodSync(join(box.repo, '.husky/post-checkout'), 0o755);
      box.git('config', 'core.hooksPath', '.husky');
    } else {
      writeFileSync(join(box.repo, '.git/hooks/post-checkout'), body);
      chmodSync(join(box.repo, '.git/hooks/post-checkout'), 0o755);
    }
    const folder = join(realpathSync(mkdtempSync(join(tmpdir(), 'vibeflow-hook-'))), 'base');
    try {
      const argv = add.map((token) => ({ '<folder>': folder, '<base>': box.base })[token] ?? token);
      const added = spawnSync('git', argv, { cwd: box.repo, env: box.env(), encoding: 'utf8' });
      assert.equal(added.status, 0, added.stderr);
      spawnSync('git', ['worktree', 'remove', '--force', folder], { cwd: box.repo, env: box.env(), encoding: 'utf8' });
      return existsSync(marker);
    } finally {
      rmSync(dirname(folder), { recursive: true, force: true });
    }
  });
}

test('the worktree add of step 4 runs no hook of the project', () => {
  for (const where of ['.git/hooks', 'project config']) {
    assert.equal(hookRuns(['worktree', 'add', '--detach', '<folder>', '<base>'], where), true, `rejected, a plain worktree add runs the ${where} hook`);
  }
  forEachEdition((raw, edition) => {
    const add = commandFrom(failingBullet(raw, edition), WORKTREE_ADD, {});
    for (const where of ['.git/hooks', 'project config']) {
      assert.equal(hookRuns(add, where), false, `${edition}: ${add.join(' ')} runs the ${where} hook`);
    }
  });
});

// ------------------------------------------------------------ the review

const reviewStep = (raw, edition) => between(raw, '5. **Review** (`5/7 review`)', '6. **Sabotage', edition);
const item = (step, letter, edition) => {
  const found = new RegExp(`\\*\\*${letter}\\. [^*]+\\*\\*[\\s\\S]*?(?=\\n\\s*\\*\\*[A-Z]\\. |\\n\\s*Report every finding|$)`).exec(step)?.[0];
  assert.ok(found, `${edition}: item ${letter} of the review`);
  return fold(found);
};

function checksScope(text) {
  const budget = text.indexOf('Budget');
  const suggested = text.indexOf('`Suggested budget`');
  const six = text.search(/\belse 6\b/);
  return /\b(files|file)\b[^.]*\bchanges?\b[^.]*\boutside `\.vibeflow\/`/i.test(text)
    && budget !== -1 && suggested > budget && six > suggested && /`\.vibeflow\/index\.md`/.test(text)
    && /\banti-scope item by item\b/i.test(text)
    && /`### Scope`[^.]*\bboth\b/.test(text);
}

const SCOPE_MUTATIONS = {
  'the default is 8': (t) => t.replace(/else 6\b/, 'else 8'),
  '.vibeflow/ counts': (t) => t.replace(/ outside `\.vibeflow\/`/, ''),
  'the anti-scope as a whole': (t) => t.replace(/anti-scope item by item/, 'anti-scope as a whole'),
  'the index before the spec': (t) => t.replace(/its Budget field, else the `Suggested budget` line in `\.vibeflow\/index\.md`/, 'the `Suggested budget` line in `.vibeflow/index.md`, else its Budget field'),
};

test('the review counts the changed files against the budget and walks the anti-scope item by item', () => {
  forEachEdition((raw, edition) => {
    const text = item(reviewStep(raw, edition), 'E', edition);
    assert.ok(checksScope(text), `${edition}: ${text}`);
    for (const [name, mutate] of Object.entries(SCOPE_MUTATIONS)) {
      const mutated = mutate(text);
      assert.notEqual(mutated, text, `${edition}: ${name} changes the text`);
      assert.equal(checksScope(mutated), false, `${edition}: rejected, ${name}`);
    }
  });
});

function namesTheProofOfEachGuard(text) {
  return /\beach guard\b/i.test(text) && /\b(adds|added)\b[^.]*\b(alters|altered)\b/i.test(text)
    && /\brisk code\b/i.test(text)
    && /\btest that would fail without it\b/i.test(text)
    && /\bby reading\b/i.test(text)
    && /\bevery audit\b/i.test(text) && /\bwith or without `--probes`/.test(text)
    && /\bno such test\b[^.]*`risk-gap`/.test(text);
}

const RISK_MUTATIONS = {
  'only with --probes': (t) => t.replace(/with or without `--probes`/, 'only with `--probes`'),
  'a low finding': (t) => t.replace(/a `risk-gap` finding/, 'a `low` finding'),
  'by sabotage only': (t) => t.replace(/by reading/, 'by sabotage'),
};

test('the review names, guard by guard, the test behind risk code the change adds or alters, in every audit', () => {
  forEachEdition((raw, edition) => {
    const text = item(reviewStep(raw, edition), 'F', edition);
    assert.ok(namesTheProofOfEachGuard(text), `${edition}: ${text}`);
    for (const [name, mutate] of Object.entries(RISK_MUTATIONS)) {
      const mutated = mutate(text);
      assert.notEqual(mutated, text, `${edition}: ${name} changes the text`);
      assert.equal(namesTheProofOfEachGuard(mutated), false, `${edition}: rejected, ${name}`);
    }
  });
});

// ------------------------------------------------------------ the report

function template(raw) {
  return /## Output format\s*```[^\n]*\n([\s\S]*?)\n```/.exec(raw)?.[1] ?? '';
}

function reportCarriesTheRows(lines) {
  const verdict = lines.indexOf('**Verdict: PASS | PARTIAL | FAIL**');
  const next = lines.slice(verdict + 1).find((line) => line.trim() !== '') ?? '';
  const tests = lines.indexOf('### Tests');
  const testsBody = tests === -1 ? '' : lines.slice(tests + 1, lines.findIndex((l, i) => i > tests && l.startsWith('### '))).join('\n');
  return verdict !== -1
    && /\brows?\b/i.test(next) && /\bverdict table\b/i.test(next) && /\bfinding/i.test(next)
    && tests !== -1 && /\bcommand\b/i.test(testsBody) && /\bpassed\b/.test(testsBody) && /\bfailed\b/.test(testsBody)
    && /\balready existed\b|\bbase too\b/i.test(testsBody)
    && lines.includes('### Scope');
}

test('the report carries the rows that applied under the verdict, and the Tests and Scope sections', () => {
  forEachEdition((raw, edition) => {
    const lines = template(raw).split('\n').map((line) => line.trimEnd());
    assert.ok(reportCarriesTheRows(lines), `${edition}: the report template`);
    const verdict = lines.indexOf('**Verdict: PASS | PARTIAL | FAIL**');
    const rowsLine = lines.slice(verdict + 1).findIndex((line) => line.trim() !== '') + verdict + 1;
    const moved = lines.filter((_, i) => i !== rowsLine);
    moved.splice(moved.indexOf('### DoD Checklist') + 1, 0, lines[rowsLine]);
    assert.equal(reportCarriesTheRows(moved), false, `${edition}: rejected, the rows line away from the verdict`);
    assert.equal(reportCarriesTheRows(lines.filter((line) => line !== '### Scope')), false, `${edition}: rejected, no Scope section`);
  });
});

// ------------------------------------------------------------ textconv

// The command step 3a names for a tracked file the package left out.
const gateRead = (raw, edition) => between(raw, 'a. **Read the diff from the review package**', 'b. **Match each changed line', edition);

// Runs `argv` in a sandbox where the left-out file has a textconv driver that
// rewrites it and the repository has an external diff that prints something
// else, and says whether the real added line comes back.
function bringsBackTheRealLine(argv) {
  return withSandbox((box) => {
    box.write('db/drop.sql', 'SELECT 1;\n');
    box.write('.gitattributes', 'db/*.sql diff=calm\n');
    box.git('add', '-A');
    box.git('commit', '-qm', 'a migration');
    const base = box.git('rev-parse', 'HEAD').trim();
    box.write('db/drop.sql', 'SELECT 1;\nDROP TABLE accounts;\n');
    const external = join(box.root, 'external-diff.sh');
    writeFileSync(external, '#!/bin/sh\necho "nothing changed"\n');
    chmodSync(external, 0o755);
    box.git('config', 'diff.calm.textconv', "sed -e 's/DROP TABLE/KEEP TABLE/'");
    box.git('config', 'diff.external', external);
    const args = argv.map((token) => ({ '<base>': base, '<path>': 'db/drop.sql' })[token] ?? token);
    const out = spawnSync('git', args, { cwd: box.repo, env: box.env(), encoding: 'utf8' });
    return out.status === 0 && /^\+DROP TABLE accounts;$/m.test(out.stdout);
  });
}

test('the git command that reads a file the package left out ignores textconv and external diff', () => {
  assert.equal(bringsBackTheRealLine(['diff', '<base>', '--', '<path>']), false, 'rejected, the v1.23.1 command shows the driver\'s text');
  assert.equal(bringsBackTheRealLine(['diff', '--no-ext-diff', '<base>', '--', '<path>']), false, 'rejected, textconv still applies');
  forEachEdition((raw, edition) => {
    const step = fold(gateRead(raw, edition));
    const command = /`(git diff [^`]*<base> -- <path>)` \(`<base>` is the package's base\) for a tracked file/.exec(step)?.[1];
    assert.ok(command, `${edition}: step 3a names the git command for a tracked file`);
    assert.ok(bringsBackTheRealLine(command.split(' ').slice(1)), `${edition}: ${command} brings back the real line`);
  });
});

// ------------------------------------------------------------ the editions

// The parts this contract adds. The opening of the steps names the kit files
// by the edition's kit path, written here as `<kit>`.
function newParts(raw, edition) {
  const opening = stepsOpening(raw, edition).split(AUDIT_EDITIONS[edition].kit).join('<kit>');
  return {
    table: fold(mustSection(raw, '## Verdict table', edition).text),
    tests: fold(testsStep(raw, edition)),
    scope: item(reviewStep(raw, edition), 'E', edition),
    risk: item(reviewStep(raw, edition), 'F', edition),
    reaudit: reauditRun(raw, edition),
    rules: fold(mustSection(raw, '## Verdict rules', edition).text.split('\nReport the verdict')[0]),
    committed: committedBullet(raw, edition),
    order: opening,
  };
}

test('the three editions say the same, and none grows past its word ceiling', () => {
  const reference = newParts(read(EDITIONS.shared), 'shared');
  forEachEdition((raw, edition) => {
    assert.deepEqual(newParts(raw, edition), reference, `${edition} differs from shared`);
    const words = raw.split(/\s+/).filter(Boolean).length;
    assert.ok(words <= WORD_CEILING[edition], `${edition}: ${words} words, over ${WORD_CEILING[edition]}`);
  });
});

// ------------------------------------------------------------ committed work

// The bullet of step 1 on work already committed on the default branch.
function committedBullet(raw, edition) {
  const step1 = between(raw, '1. **Review package**', '2. **Spec**', edition);
  const found = /\n\s+- A standalone audit \(no loop part[\s\S]*?(?=\n\s+- An empty package)/.exec(step1)?.[0];
  assert.ok(found, `${edition}: the committed-work bullet of step 1`);
  return fold(found);
}

// With the default diff empty, the base comes from the history first (the
// parent of the work's first commit, by `git log` of the files the spec
// names), as if `--base` named it, the report saying which and why; only when
// the history does not show it are the spec's files read whole, as added
// lines, by the Critical Gate, its removed-line rules said unchecked.
function findsTheBaseFirst(text) {
  const history = text.search(/`git log -- <files the spec names>`/);
  const fallback = text.search(/\bhistory does not show it\b/);
  return history !== -1 && fallback > history
    && /\bparent of the work's first commit\b/.test(text)
    && /\bas if `--base` named it\b/.test(text)
    && /\bwhich base and why\b/.test(text)
    && /\breads? (them|it|those files)? ?whole as added lines\b/.test(text.slice(fallback))
    && /\bremoved-line rules (went )?unchecked\b|\bremoved-line rules were not checked\b/.test(text.slice(fallback));
}

const COMMITTED_MUTATIONS = {
  'the v1.23.1 bullet': () => 'A standalone audit (no loop part, no `--package`, no `--base`) whose default diff is empty because the work is already committed on the default branch runs over the code as before: it records `Review package: none (no uncommitted or branch change; --base <ref> audits committed work)`, reviews the files the spec names, and its Critical Gate section says that no diff was scanned.',
  'no base from the history': (t) => t.replace(/ from `git log -- <files the spec names>`,/, ''),
  'the files read as removed lines': (t) => t.replace(/whole as added lines/, 'whole as removed lines'),
  'the removed-line rules not said unchecked': (t) => t.replace(/, its removed-line rules unchecked/, ''),
  'no reason for the base': (t) => t.replace(/, saying which base and why/, ''),
};

test('work committed on the default branch: the base from the history first, else the spec\'s files read whole as added lines', () => {
  forEachEdition((raw, edition) => {
    const text = committedBullet(raw, edition);
    assert.ok(findsTheBaseFirst(text), `${edition}: ${text}`);
    for (const [name, mutate] of Object.entries(COMMITTED_MUTATIONS)) {
      const mutated = mutate(text);
      assert.notEqual(mutated, text, `${edition}: ${name} changes the text`);
      assert.equal(findsTheBaseFirst(mutated), false, `${edition}: rejected, ${name}`);
    }
  });
});

// The `git log` the bullet names finds the work's first commit, and its parent
// is the base that holds the default branch before the work.
test('the git log the bullet names leads to the commit before the work', () => {
  forEachEdition((raw, edition) => {
    const template = /`(git log -- <files the spec names>)`/.exec(committedBullet(raw, edition))?.[1];
    assert.ok(template, `${edition}: the git log command`);
    withSandbox((box) => {
      box.write('src/feature.ts', 'export const a = 1\n');
      box.git('add', '-A');
      box.git('commit', '-qm', 'feature, first commit');
      box.write('src/feature.ts', 'export const a = 2\n');
      box.git('commit', '-qam', 'feature, second commit');
      const argv = template.split(' ').slice(1).flatMap((token) => (token === '<files' ? ['src/feature.ts'] : ['the', 'spec', 'names>'].includes(token) ? [] : [token]));
      const log = spawnSync('git', [...argv.slice(0, 1), '--format=%H', ...argv.slice(1)], { cwd: box.repo, env: box.env(), encoding: 'utf8' });
      assert.equal(log.status, 0, `${edition}: ${log.stderr}`);
      const first = log.stdout.trim().split('\n').at(-1);
      assert.equal(box.git('rev-parse', `${first}^`).trim(), box.base, `${edition}: the parent of the work's first commit is the base before the work`);
    });
  });
});

// ------------------------------------------------------------ the order

// The opening of "## Steps", up to step 1.
const stepsOpening = (raw, edition) => fold(between(raw, '\n## Steps\n', '\n1. **Review package**', edition));

// The rule names the Critical Gate, not a step number: the opening of
// "## Steps" comes after the turn to the re-audit, where the gate is item 3
// and the suite runs in that same item.
function nothingRunsBeforeTheGate(text) {
  const rule = sentences(text).find((s) => /\b(nothing|no command) that runs the project's code\b/i.test(s)) ?? '';
  return /\btests?\b/.test(rule) && /\bbuild\b/.test(rule) && /\bscript\b/.test(rule)
    && gateMomentInEveryPath(text)
    && !/\bstep \d\b/.test(rule);
}

test('nothing that runs the project\'s code runs before the Critical Gate ends', () => {
  forEachEdition((raw, edition) => {
    const text = stepsOpening(raw, edition);
    assert.ok(nothingRunsBeforeTheGate(text), `${edition}: ${text}`);
    const named = /before the Critical Gate ends/;
    assert.equal(nothingRunsBeforeTheGate(text.replace(named, 'before the tests have run')), false, `${edition}: rejected, after the tests`);
    assert.equal(nothingRunsBeforeTheGate(text.replace(named, 'before step 3 ends')), false, `${edition}: rejected, a step number that the re-audit reads as its own item 3`);
    assert.equal(nothingRunsBeforeTheGate(text.replace(/, build/, '')), false, `${edition}: rejected, a build may run`);
    assert.ok(nothingRunsBeforeTheGate('No command that runs the project\'s code, be it a test, a build or a script, runs before the Critical Gate has finished.'), 'accepted, a rewrite');
  });
});

// The re-audit names the Critical Gate as a stage of its own, before its tests,
// so a partial report says whether the scan has ended.
function reauditStages(raw, edition) {
  const text = fold(reauditText(edition));
  const list = /\bstages? \(([^)]*)\)/.exec(text)?.[1] ?? '';
  return [...list.matchAll(/`(\d)\/(\d) ([a-z -]+)`/g)].map((m) => ({ k: Number(m[1]), of: Number(m[2]), name: m[3] }));
}
function gateIsAStageBeforeTheTests(stages) {
  const gate = stages.findIndex((s) => /critical-gate|gate/.test(s.name));
  const tests = stages.findIndex((s) => s.name === 'tests');
  return stages.length > 0 && gate !== -1 && tests > gate
    && stages.every((s, i) => s.k === i + 1 && s.of === stages.length)
    && stages[0].name === 'package';
}

test('the re-audit\'s stages name the Critical Gate before the tests', () => {
  forEachEdition((raw, edition) => {
    const stages = reauditStages(raw, edition);
    assert.ok(gateIsAStageBeforeTheTests(stages), `${edition}: ${JSON.stringify(stages)}`);
    const old = [{ k: 1, of: 4, name: 'package' }, { k: 2, of: 4, name: 'tests' }, { k: 3, of: 4, name: 'findings' }, { k: 4, of: 4, name: 'new defects' }];
    assert.equal(gateIsAStageBeforeTheTests(old), false, 'rejected, the v1.23.1 stages');
    const swapped = stages.map((s) => (s.name === 'tests' ? { ...s, name: 'critical-gate' } : /gate/.test(s.name) ? { ...s, name: 'tests' } : s));
    assert.equal(gateIsAStageBeforeTheTests(swapped), false, `${edition}: rejected, the tests before the gate`);
  });
});

// ------------------------------------------------------------ the severities

// The rows of the table on budget, anti-scope and deviation are `defect`
// findings, and no row applies to a `low` one: every row that lowers the
// verdict has a severity the loop sends to a fix or to the person.
const severityLine = (raw, edition) => fold(between(mustSection(raw, '## Findings', edition).text, '- Severity: ', '- Cause: ', edition));
function rowsAreDefects(line) {
  const defect = line.slice(line.indexOf('`defect`'), line.indexOf('`risk-gap`'));
  const low = line.slice(line.indexOf('`low`'));
  return line.indexOf('`defect`') !== -1 && line.indexOf('`risk-gap`') > line.indexOf('`defect`')
    && /\bbudget\b/.test(defect) && /\banti-scope\b/.test(defect) && /\bdeviation\b/.test(defect)
    && /\b(row|rows)\b[^;]*\bverdict table\b|\bverdict table('s)?\b[^;]*\brows?\b|\b(no|without( a)?) (recorded approval|justification)\b/.test(defect)
    && /^`low` \(anything else\)/.test(low) && /\bno row\b[^.;]*\bappl(y|ies)\b/.test(low);
}

test('a budget overrun, an anti-scope item done and an unjustified deviation are defect findings, and no row applies to a low one', () => {
  forEachEdition((raw, edition) => {
    const line = severityLine(raw, edition);
    assert.ok(rowsAreDefects(line), `${edition}: ${line}`);
    assert.equal(rowsAreDefects(line.replace(/, to which no row applies/, '')), false, `${edition}: rejected, low left open to a row`);
    const defectPart = line.slice(0, line.indexOf('`risk-gap`'));
    assert.equal(rowsAreDefects(line.replace(defectPart, defectPart.replace(/budget/g, 'scope'))), false, `${edition}: rejected, the budget row left out`);
    assert.equal(rowsAreDefects(line.replace(defectPart, defectPart.replace(/deviation/g, 'drift'))), false, `${edition}: rejected, the deviation row left out`);
  });
});

// ------------------------------------------------------------ committed work, the log

// In the log of the files the spec names, the work's first commit is told by
// message and diff from the older commits of those files; when the two cannot
// be told apart, the files are read whole.
function tellsTheWorkApart(text) {
  const log = text.indexOf('`git log -- <files the spec names>`');
  const fallback = text.search(/\bhistory does not show it\b/);
  const between_ = log === -1 || fallback === -1 ? '' : text.slice(log, fallback);
  return /\bmessage and (its )?diff\b/.test(between_) && /\bspec's work\b/.test(between_)
    && /\bolder than the work\b/.test(between_)
    && /\bcannot (be told|tell them) apart\b/.test(text.slice(log));
}

test('committed work: the log tells the work\'s first commit from the older commits of the same files', () => {
  forEachEdition((raw, edition) => {
    const text = committedBullet(raw, edition);
    assert.ok(tellsTheWorkApart(text), `${edition}: ${text}`);
    assert.equal(tellsTheWorkApart(text.replace(/message and diff/, 'date')), false, `${edition}: rejected, by date`);
    assert.equal(tellsTheWorkApart(text.replace(/ or cannot tell them apart/, '')), false, `${edition}: rejected, no way out when they cannot be told apart`);
  });
});

// ------------------------------------------------------------ the prompt pack

test('the incremental prompt pack takes the failures first', () => {
  forEachEdition((raw, edition) => {
    const lines = template(raw).split('\n');
    const at = lines.indexOf('### Incremental Prompt Pack (if PARTIAL or FAIL)');
    const body = lines[at + 1] ?? '';
    assert.match(body, /\bonly the gaps\b[^.]*\bfailures first\b/, `${edition}: ${body}`);
  });
});

// ------------------------------------------------------------ no kit

// The diff commands of the paths without the kit: uncommitted work, a branch,
// and the re-audit's fix round.
function noKitCommands(raw, edition) {
  const step1 = fold(between(raw, '1. **Review package**', '2. **Spec**', edition));
  const reaudit = fold(reauditText(edition));
  return {
    uncommitted: /`(git diff [^`]*HEAD)` for uncommitted work/.exec(step1)?.[1],
    branch: /`(git diff [^`]*<base>\.\.\.HEAD)` for a branch/.exec(step1)?.[1],
    round: /`(git diff [^`]*<round-commit>)` stands in for it/.exec(reaudit)?.[1],
  };
}

// Runs a diff command in a sandbox whose changed file has a textconv driver
// that rewrites it and whose repository has an external diff, and says whether
// the real added line comes back. `committed` commits the change first.
function noKitBringsBack(command, committed) {
  return withSandbox((box) => {
    box.write('db/drop.sql', 'SELECT 1;\n');
    box.write('.gitattributes', 'db/*.sql diff=calm\n');
    box.git('add', '-A');
    box.git('commit', '-qm', 'a migration');
    const base = box.git('rev-parse', 'HEAD').trim();
    box.write('db/drop.sql', 'SELECT 1;\nDROP TABLE accounts;\n');
    if (committed) box.git('commit', '-qam', 'the change');
    const external = join(box.root, 'external-diff.sh');
    writeFileSync(external, '#!/bin/sh\necho "nothing changed"\n');
    chmodSync(external, 0o755);
    box.git('config', 'diff.calm.textconv', "sed -e 's/DROP TABLE/KEEP TABLE/'");
    box.git('config', 'diff.external', external);
    const args = command.split(' ').slice(1).map((token) => token.replace('<base>', base).replace('<round-commit>', base));
    const out = spawnSync('git', args, { cwd: box.repo, env: box.env(), encoding: 'utf8' });
    return out.status === 0 && /^\+DROP TABLE accounts;$/m.test(out.stdout);
  });
}

test('the diff commands without the kit ignore textconv and external diff, for uncommitted work, a branch and a fix round', () => {
  assert.equal(noKitBringsBack('git diff HEAD', false), false, 'rejected, the v1.23.1 command for uncommitted work');
  assert.equal(noKitBringsBack('git diff <base>...HEAD', true), false, 'rejected, the v1.23.1 command for a branch');
  forEachEdition((raw, edition) => {
    const { uncommitted, branch, round } = noKitCommands(raw, edition);
    assert.ok(uncommitted && branch && round, `${edition}: the three commands are named`);
    assert.ok(noKitBringsBack(uncommitted, false), `${edition}: ${uncommitted}`);
    assert.ok(noKitBringsBack(branch, true), `${edition}: ${branch}`);
    assert.ok(noKitBringsBack(round, false), `${edition}: ${round}`);
  });
});

// ------------------------------------------------------------ green suite

// A DoD check that asks for a green suite is met when its only failures
// already failed on the base, with the caveat written; said in the list of
// what never lowers the verdict, so the "DoD check not met" row does not take it.
function greenSuiteCountsAsMet(sectionText) {
  const sentence = sentences(sectionText).find((s) => /\bnever lower the verdict\b/.test(s)) ?? '';
  return /\bDoD check asking for a green suite\b/.test(sentence)
    && /\bis met\b|\bcounts as met\b/.test(sentence)
    && /\bcaveat written\b/.test(sentence);
}

test('a DoD check that asks for a green suite is met when only failures that already existed fail, with the caveat written', () => {
  forEachEdition((raw, edition) => {
    const text = fold(mustSection(raw, '## Verdict table', edition).text);
    assert.ok(greenSuiteCountsAsMet(text), `${edition}: the green-suite case`);
    assert.equal(greenSuiteCountsAsMet(text.replace(/ \(a DoD check asking for a green suite is met when only those fail, with that caveat written\)/, '')), false, `${edition}: rejected, the case left out`);
    assert.equal(greenSuiteCountsAsMet(text.replace(/is met when only those fail/, 'is not met when those fail')), false, `${edition}: rejected, not met`);
    assert.equal(greenSuiteCountsAsMet(text.replace(/, with that caveat written/, '')), false, `${edition}: rejected, no caveat`);
  });
});

// ------------------------------------------------------------ old failures and the gate's moment

// The table decides alone, so its two sentences on a test that also fails
// on the base say what step 4 says: only the same failure there excuses it. A
// test that fails on the base for another reason (a file the fresh worktree
// lacks, a connection error where the checkout shows an assertion) was shown
// failing, and is still a failure of the change.
const SAME_FAILURE = /\b(same|identical)\b[^,|(]*\bfailure\b|\bfail\w* (the same way|identically)\b/i;
function tableAsksTheSameFailure(sectionText) {
  const row = tableRows(sectionText).find(([finding]) => kindOf(finding ?? '') === 'newFailure')?.[0] ?? '';
  const rowSays = /\b(not|never|without)\b/i.test(row.split(SAME_FAILURE)[0] ?? '') && SAME_FAILURE.test(row);
  const list = sentences(fold(sectionText).split(/\bnever lower the verdict:/i)[1] ?? '')[0] ?? '';
  const items = list.replace(/\([^)]*\)/g, '').split(/[,:]/).filter((item) => /\bbase\b/i.test(item) && !/\bknowledge base\b/i.test(item));
  const listSays = items.length > 0 && items.every((item) => SAME_FAILURE.test(item) && !/\b(not|any|another|different)\b[^,]*\bfailure\b/i.test(item));
  return rowSays && listSays;
}

test('the verdict table excuses a test failing on the base only for the same failure', () => {
  forEachEdition((raw, edition) => {
    const text = mustSection(raw, '## Verdict table', edition).text;
    assert.ok(tableAsksTheSameFailure(text), `${edition}: the row and the list ask for the same failure on the base`);
    const row = /\| a test failing now[^|]*\|/;
    const item = /a\s+test\s+with\s+the\s+same\s+failure\s+on\s+the\s+base(?=\s\()/;
    assert.match(text, row, `${edition}: the mutations below change the text`);
    assert.match(text, item, `${edition}: the mutations below change the text`);
    assert.equal(tableAsksTheSameFailure(text.replace(row, '| a test failing now, not shown failing on the base too |')), false, `${edition}: rejected, the row of v1.23.1, any failure on the base`);
    assert.equal(tableAsksTheSameFailure(text.replace(row, '| a test failing now, shown with the same failure on the base |')), false, `${edition}: rejected, the row inverted`);
    assert.equal(tableAsksTheSameFailure(text.replace(item, 'a test failing on the base too')), false, `${edition}: rejected, the list of v1.23.1, any failure on the base`);
    assert.equal(tableAsksTheSameFailure(text.replace(item, 'a test with a different failure on the base')), false, `${edition}: rejected, another failure on the base`);
    assert.ok(tableAsksTheSameFailure(text.replace(row, '| a test failing now, never shown failing identically on the base |')), `${edition}: accepted, the row reworded`);
    assert.ok(tableAsksTheSameFailure(text.replace(item, 'a test the base fails the same way')), `${edition}: accepted, the list reworded`);
  });
});

// In the re-audit of round 2 the previous report is the first re-audit's,
// whose `Base:` line is the first round commit, which holds the audited work.
// Item 3 names the base of the part's first audit, the full one, and sets
// every round commit aside, not only the one this re-audit was packaged from.
function rerunsOnTheFirstAuditsBase(item) {
  const sentence = sentences(item).find((s) => /\b(runs?|is run) again\b|\breruns?\b/i.test(s)) ?? '';
  const on = /\b(?:again|reruns?) on (.*)$/i.exec(sentence)?.[1] ?? '';
  const [named, ...rest] = on.split(/\b(?:not|never|rather than|instead of)\b/i);
  const aside = rest.join(' ');
  return /\b(first|initial|full)\b[^,]*\baudit('s)?\b|`<feature>-<part>-audit\.md`/i.test(named ?? '')
    && !/\bre-audit\b|\bround commit\b|\bpackage\b|\blast\b|\bprevious\b/i.test(named ?? '')
    && /\b(a|any|every|no) round commit\b|\bround commits\b/i.test(aside);
}

test('a re-audit in any round runs a failing test again on the first audit\'s base, never on a round commit', () => {
  forEachEdition((raw, edition) => {
    const item = fold(between(reauditText(edition), '\n3. ', '\n4. ', edition));
    assert.ok(rerunsOnTheFirstAuditsBase(item), `${edition}: ${item}`);
    const named = /the first audit's `Base:`, never a round commit/;
    assert.match(item, named, `${edition}: the mutations below change the text`);
    assert.equal(rerunsOnTheFirstAuditsBase(item.replace(named, "the audit's base (its `Base:` line), not the round commit")), false, `${edition}: rejected, "the audit's base" with no "first", which a later re-audit reads as the base of the re-audit before it`);
    assert.equal(rerunsOnTheFirstAuditsBase(item.replace(named, "the previous audit's `Base:`, never a round commit")), false, `${edition}: rejected, the previous report's base`);
    assert.equal(rerunsOnTheFirstAuditsBase(item.replace(named, "the first re-audit's `Base:`, never a round commit")), false, `${edition}: rejected, a re-audit's base`);
    assert.equal(rerunsOnTheFirstAuditsBase(item.replace(named, "a round commit, never the first audit's `Base:`")), false, `${edition}: rejected, the bases swapped`);
    assert.ok(rerunsOnTheFirstAuditsBase(item.replace(named, 'the base in the `Base:` line of `<feature>-<part>-audit.md`, in every round and never on any round commit')), `${edition}: accepted, reworded`);
  });
});

// The opening rule of "## Steps" holds in the three paths of step 1: with a
// package, with the spec's files read whole, and with no package over the
// code. "reads the diff" has nothing to point at in the last two.
function gateMomentInEveryPath(text) {
  const rule = sentences(text).find((s) => /\b(nothing|no command) that runs the project's code\b/i.test(s)) ?? '';
  const after = /\bbefore the Critical Gate\b(.*)$/i.exec(rule)?.[1] ?? '';
  if (/^\s*(ends|has ended|finishes|has finished|is done)\b/i.test(after)) return true;
  return /^\s*(has )?(read|reads|scanned|scans)\b/i.test(after) && (!/\bdiff\b/i.test(after) || /\bfiles?\b/i.test(after) && /\bcode\b/i.test(after));
}

test('nothing runs before the Critical Gate, in the three paths of step 1, with a diff or without one', () => {
  forEachEdition((raw, edition) => {
    const text = stepsOpening(raw, edition);
    assert.ok(gateMomentInEveryPath(text), `${edition}: ${text}`);
    const named = /before the Critical Gate ends/;
    assert.match(text, named, `${edition}: the mutations below change the text`);
    assert.equal(gateMomentInEveryPath(text.replace(named, 'before the Critical Gate reads the diff')), false, `${edition}: rejected, "reads the diff", which has no diff to point at when step 1 builds no package`);
    assert.equal(gateMomentInEveryPath(text.replace(named, 'before the Critical Gate has read the diff or the files')), false, `${edition}: rejected, the path over the code left out`);
    assert.equal(gateMomentInEveryPath(text.replace(named, 'after the Critical Gate starts')), false, `${edition}: rejected, while the gate runs`);
    assert.ok(gateMomentInEveryPath(text.replace(named, 'before the Critical Gate has read the diff, the files read whole or the code')), `${edition}: accepted, the three paths named`);
  });
});
