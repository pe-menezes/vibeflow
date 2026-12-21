// vibeflow-probe: vibeflow-divulgar-4b
//
// Behavior probes from an independent audit of the audit workflow's verdict
// table and stage order, in its three editions. The audit text is the product:
// each probe reads a step of each edition by meaning and, where the step names
// a git command, runs that command in a hermetic sandbox to show what it does.
// Each case states, as comments, the contract it protects (Contract:), the
// plausible regression that breaks it (Breaks when:) and why the
// implementer's tests miss it (Not covered by:). A case marked `todo` asserts
// what an open finding of the audit asks for: it runs and prints without
// failing the suite, and the fix that closes the finding removes the marker.
// Run with: node --test test/*.test.mjs test/audit/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { withSandbox } from '../loop-helpers.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const EDITIONS = {
  shared: 'plugins/vibeflow/skills/audit/SKILL.md',
  cursor: 'cursor/skills/vibeflow-audit/SKILL.md',
  copilot: 'copilot/github/prompts/vibeflow-audit.prompt.md',
};

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const fold = (text) => text.replace(/\s+/g, ' ').trim();
const sentences = (text) => fold(text).split(/(?<=\.)\s+(?=[A-Z`(])/).map((s) => s.trim()).filter(Boolean);

function between(raw, from, to, label) {
  const a = raw.indexOf(from);
  assert.notEqual(a, -1, `${label}: anchor "${from}"`);
  const b = raw.indexOf(to, a + from.length);
  assert.notEqual(b, -1, `${label}: anchor "${to}" after "${from}"`);
  return raw.slice(a, b);
}

function forEachEdition(check) {
  for (const [edition, path] of Object.entries(EDITIONS)) check(read(path), edition);
}

const testsOpening = (raw, label) => fold(between(raw, '4. **Tests** (`4/7 tests`)', '5. **Review**', label).split(/\n\s+- /)[0]);
const failingBullet = (raw, label) => fold(/\n\s+- A test that fails[\s\S]*?(?=\n\s+- |$)/.exec(between(raw, '4. **Tests** (`4/7 tests`)', '5. **Review**', label))?.[0] ?? '');
const reauditItem3 = (raw, label) => fold(between(between(raw, '## Re-audit mode', '## Consolidation mode', label), '\n3. ', '\n4. ', label));
const verdictTable = (raw, label) => fold(between(raw, '\n## Verdict table\n', '\n## Independence', label));
const committedBullet = (raw, label) => fold(between(raw, '- A standalone audit (no loop part, no `--package`, no `--base`)', '- An empty package', label));

// ---------------------------------------------------------------- the stop

// The scope of the stop after an unresolved CRITICAL or HIGH finding: it must
// reach the end of the audit (sabotage is step 6, probes step 7), never end at
// a step before them.
function stopReachesTheEnd(opening) {
  const stop = /nothing that (runs|executes) the change (runs|is run) ([^(.;]*)\(/i.exec(opening);
  if (!stop) return false;
  const scope = stop[3];
  const toTheEnd = /\b(from here on|from then on|for the rest of the audit|until the audit ends|through step 7|to the end)\b/i.test(scope);
  const bounded = /\b(before|until|in) (step [1-6]|this step)\b/i.test(scope);
  return toTheEnd && !bounded;
}

// Contract: with an unresolved CRITICAL or HIGH gate finding, nothing that runs
// the change runs for the rest of the audit: not the suite (step 4), not the
// sabotage (step 6), not the probes (step 7). This is what keeps an audit from
// executing a `DROP TABLE` or a `rm -rf data/` the gate has just flagged.
// Breaks when: the stop is narrowed to a step ("nothing that runs the change
// runs before step 5 ends (suite, sabotage, probe)"), so sabotage and probes
// run the flagged change after the review.
// Not covered by: audit-verdict-contracts.test.mjs ("after an unresolved
// CRITICAL or HIGH finding nothing that runs the change runs") matches the
// words "nothing that runs the change runs" and the three nouns, never the
// scope of the stop; the narrowed sentence passed its 20 cases and the 174
// cases of the other files that read the audit (sabotage S4 of this audit).
test('after an unresolved CRITICAL or HIGH finding, the stop lasts to the end of the audit, past sabotage and probes', () => {
  forEachEdition((raw, edition) => {
    const opening = testsOpening(raw, edition);
    assert.ok(stopReachesTheEnd(opening), `${edition}: ${opening}`);
    const narrowed = opening.replace(/from here on/, 'before step 5 ends');
    assert.notEqual(narrowed, opening, `${edition}: the narrowing changes the text`);
    assert.equal(stopReachesTheEnd(narrowed), false, `${edition}: rejected, the stop ends before sabotage`);
    assert.equal(stopReachesTheEnd(opening.replace(/from here on/, 'in this step')), false, `${edition}: rejected, the stop holds only in step 4`);
    assert.ok(stopReachesTheEnd(opening.replace(/from here on/, 'for the rest of the audit')), `${edition}: accepted, reworded`);
  });
});

// Contract: the re-audit scans the fix diff first and keeps the same stop: a
// fix round that adds a CRITICAL or HIGH operation is not executed by the
// re-audit's suite or probes.
// Breaks when: item 3 of the re-audit keeps "The Critical Gate runs on the fix
// diff first" and drops "with its stop of step 4"; the gate runs first and the
// suite runs anyway.
// Not covered by: audit-verdict-contracts.test.mjs ("the re-audit runs the
// Critical Gate on the fix diff before any test") checks the order and the
// words "step 4", which the item's last clause ("unless it fails on the base
// too (step 4)") already carries; the dropped stop passed 114 cases (sabotage
// S5 of this audit).
function reauditKeepsTheStop(item) {
  const gate = item.search(/\bCritical Gate\b/);
  const suite = item.search(/\bruns? the suite\b/i);
  const before = gate === -1 || suite === -1 ? '' : item.slice(gate, suite);
  return gate !== -1 && suite > gate
    && (/\bstop\b[^;]*\bstep 4\b/i.test(before) || /\bnothing that (runs|executes) the (change|fix)\b/i.test(before)
      || /\bCRITICAL or HIGH\b[^;]*\b(no|nothing)\b[^;]*\b(suite|test)/i.test(before));
}

test('the re-audit keeps the stop of the gate before it runs the suite', () => {
  forEachEdition((raw, edition) => {
    const item = reauditItem3(raw, edition);
    assert.ok(reauditKeepsTheStop(item), `${edition}: ${item}`);
    const dropped = item.replace(/, with its stop of step 4;/, ';');
    assert.notEqual(dropped, item, `${edition}: the sabotage changes the text`);
    assert.equal(reauditKeepsTheStop(dropped), false, `${edition}: rejected, the stop dropped`);
    assert.ok(reauditKeepsTheStop('The Critical Gate runs on the fix diff first; with an unresolved CRITICAL or HIGH finding nothing that runs the fix runs; then run the suite and the probes.'), 'accepted, reworded');
  });
});

// ---------------------------------------------------------------- low and the rows

// Contract: every row of the table that lowers the verdict on a finding of the
// review (files over the budget, an anti-scope item done, an unjustified
// deviation) has a severity that the table lets lower it, so the loop routes
// it to a fix or to the person; and `low`, which never lowers the verdict, is
// kept out of every row. Otherwise the same clean-but-deviating code gets PASS
// from one model and PARTIAL from another, and a PARTIAL with only `low`
// findings opens a fix round with nothing to fix.
// Breaks when: the three rows lose their severity, or move to `low`, or the
// `low` definition stops keeping the rows out ("to which a row still applies").
// Not covered by: audit-verdict-contracts.test.mjs pins the words of the line
// ("no row ... applies", "verdict table's ... row"); the first version of this
// probe looked for any sentence with `low`, "row" and "applies", and accepted
// "to which a row still applies" and the three rows moved to `low` (re-audit 1).
// The severity line split into its three definitions, each from its backticked
// name to the next one.
function severityDefinitions(line) {
  const names = ['defect', 'risk-gap', 'low'];
  const at = names.map((n) => line.indexOf('`' + n + '` ('));
  if (at.some((i) => i === -1)) return null;
  const order = names.map((n, i) => ({ n, i: at[i] })).sort((a, b) => a.i - b.i);
  return Object.fromEntries(order.map(({ n, i }, k) => [n, line.slice(i, k + 1 < order.length ? order[k + 1].i : undefined)]));
}
// What the table says never lowers the verdict: its backticked severities.
function neverLowers(table) {
  const list = /These never lower the verdict:([^.]*)/.exec(table)?.[1] ?? '';
  return [...list.matchAll(/`([a-z-]+)`/g)].map((m) => m[1]);
}
const ROW_WORDS = { budget: /\bbudget\b/, 'anti-scope': /\banti-scope\b/, deviation: /\bdeviation\b/ };
function rowsHaveALoweringSeverity(table, line) {
  const defs = severityDefinitions(line);
  if (!defs) return false;
  const never = neverLowers(table);
  if (!never.includes('low')) return false;
  for (const word of Object.values(ROW_WORDS)) {
    const owners = Object.entries(defs).filter(([, text]) => word.test(text)).map(([name]) => name);
    if (owners.length !== 1 || never.includes(owners[0])) return false;
  }
  return /\b(no|none of the|not any|never)\b[^;.]*\brows?\b/i.test(defs.low)
    && !Object.values(ROW_WORDS).some((word) => word.test(defs.low));
}

test('a finding marked low that also falls under a row of the table: the text says which one decides', () => {
  forEachEdition((raw, edition) => {
    const table = verdictTable(raw, edition);
    const findings = fold(between(raw, '\n## Findings\n', '\n## Output format\n', edition));
    const line = /- Severity: (.*?) - Cause:/.exec(findings)?.[1] ?? '';
    for (const row of ['budget', 'anti-scope', 'deviation']) {
      assert.match(table, new RegExp(`\\b${row}\\b[^|]*\\|\\s*PARTIAL`), `${edition}: the ${row} row gives PARTIAL`);
    }
    assert.ok(rowsHaveALoweringSeverity(table, line), `${edition}: ${line}`);
    const scopeClause = / and a finding under the verdict table's budget, anti-scope or deviation row/;
    assert.match(line, scopeClause, `${edition}: the mutations below change the text`);
    assert.equal(rowsHaveALoweringSeverity(table, line.replace(/to which no row applies/, 'to which a row still applies')), false, `${edition}: rejected, low left open to a row`);
    assert.equal(rowsHaveALoweringSeverity(table, line.replace(scopeClause, '')), false, `${edition}: rejected, the three rows with no severity`);
    assert.equal(rowsHaveALoweringSeverity(table, line.replace(scopeClause, '').replace(/`low` \(anything else\), to which no row applies/, '`low` (anything else, a budget overrun, an anti-scope item or a deviation included), which no other row reaches')), false, `${edition}: rejected, the three rows moved to low`);
    assert.equal(rowsHaveALoweringSeverity(table.replace(/`low`, /, ''), line), false, `${edition}: rejected, a table where low may lower the verdict`);
    const reworded = line.replace(scopeClause, ', and an unapproved budget overrun, anti-scope item done or unjustified deviation')
      .replace(/to which no row applies/, 'never a finding one of the rows covers');
    assert.ok(rowsHaveALoweringSeverity(table, reworded), `${edition}: accepted, reworded: ${reworded}`);
  });
});

// ---------------------------------------------------------------- the base of a re-audit

// Contract: a test that fails in a re-audit is excused only when it already
// failed before the work the part audits, that is on the audit's base. The
// package of a re-audit starts at the round commit, which holds the audited
// work, so "the package's base" of step 4 there is the audited work itself: a
// test the audited round broke, and the fix did not repair, fails on it too.
// Breaks when: (F2 to F4 of the audit, closed in fix 1) the re-audit runs the failing test
// again on the round commit and lists it as a failure that already existed;
// after an audit that failed on the gate and never ran the tests, that is a
// PASS over a broken test.
// Not covered by: audit-verdict-contracts.test.mjs runs the worktree commands
// with the audit's base only, and no test reads item 3 of the re-audit
// against the base of its package.
test('a re-audit runs a failing test again on the audit\'s base, not on the round commit it was packaged from', () => {
  forEachEdition((raw, edition) => {
    withSandbox((box) => {
      // The audited round breaks the check; the fix round touches something else.
      box.write('check.sh', '#!/bin/sh\ngrep -q "export const x = 1" src/rules.ts\n');
      box.git('add', '-A');
      box.git('commit', '-qm', 'the check');
      const auditBase = box.git('rev-parse', 'HEAD').trim();
      box.write('src/rules.ts', 'export const x = 2\n');
      box.git('commit', '-qam', 'the audited round');
      const roundCommit = box.git('rev-parse', 'HEAD').trim();
      box.write('README.md', 'the fix\n');
      const folder = realpathSync(mkdtempSync(join(tmpdir(), 'vibeflow-reaudit-base-')));
      try {
        const runAt = (ref) => {
          const at = join(folder, ref.slice(0, 7));
          const added = spawnSync('git', ['worktree', 'add', '--detach', at, ref], { cwd: box.repo, env: box.env(), encoding: 'utf8' });
          assert.equal(added.status, 0, added.stderr);
          const status = spawnSync('sh', ['check.sh'], { cwd: at, encoding: 'utf8' }).status;
          spawnSync('git', ['worktree', 'remove', '--force', at], { cwd: box.repo, env: box.env(), encoding: 'utf8' });
          return status;
        };
        assert.notEqual(spawnSync('sh', ['check.sh'], { cwd: box.repo }).status, 0, 'the check fails after the fix');
        assert.notEqual(runAt(roundCommit), 0, 'it fails on the round commit too: there it reads as old');
        assert.equal(runAt(auditBase), 0, 'it passes on the audit\'s base: the audited work broke it');
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    });
    const item = reauditItem3(raw, edition);
    assert.ok(rerunsOnTheAuditsBase(item), `${edition}: item 3 of the re-audit says a failing test runs again on the audit's base: ${item}`);
    const named = /the audit's base \(its `Base:` line\), not the round commit/;
    assert.match(item, named, `${edition}: the mutations below change the text`);
    assert.equal(rerunsOnTheAuditsBase(item.replace(named, "the round commit, not the audit's base")), false, `${edition}: rejected, the two bases swapped`);
    assert.equal(rerunsOnTheAuditsBase(item.replace(named, "the package's base")), false, `${edition}: rejected, the package's base (the round commit, in a re-audit)`);
    assert.equal(rerunsOnTheAuditsBase(item.replace(/ A failing test runs again[^.]*\(step 4\)\./, '')), false, `${edition}: rejected, no rerun named`);
    assert.ok(rerunsOnTheAuditsBase(item.replace(named, "the base the audit report's `Base:` line names, never on the round commit")), `${edition}: accepted, reworded`);
  });
});

// The base a failing test runs again on, in item 3 of the re-audit: what the
// sentence names first, before a "not" or "never" that sets the other base
// aside, has to be the audit's (not the re-audit's) and never the round commit
// or the package's base. Pinned by what the base is, not by one wording; the
// first version of this probe matched "not the round commit" or "audit's base"
// anywhere and accepted the two bases swapped (re-audit 1).
function rerunsOnTheAuditsBase(item) {
  const sentence = sentences(item).find((s) => /\b(runs?|is run|are run) again\b|\breruns?\b/i.test(s)) ?? '';
  const on = /\bagain on (.*)$/i.exec(sentence)?.[1] ?? '';
  const named = on.split(/\b(?:not|never|rather than|instead of)\b/i)[0];
  return /(?<!re-)\baudit('s| report's| report)?\b/i.test(named) && /\bbase\b|`Base:`/i.test(named)
    && !/\bround commit\b|\bpackage('s)?\b|\bre-audit\b/i.test(named);
}

// ---------------------------------------------------------------- what "fails on the base too" means

// Contract: a failure is excused as old only when the base shows the same
// failure; a base that cannot run the test at all (a dependency missing in the
// fresh worktree, a build artifact the checkout has) has not shown it, and
// the failure stays the change's.
// Breaks when: (F2 to F4 of the audit, closed in fix 1) the step's command, run as written
// without linking dependencies, makes every test that imports a package fail
// on the base with "Cannot find package", and "one that fails on the base too"
// excuses the change's own failure.
// Not covered by: audit-verdict-contracts.test.mjs runs the worktree commands
// on a sandbox with no dependencies and checks HEAD and status, never what a
// test does inside the new worktree.
test('a failure is old only when the base shows the same failure, not when the base worktree cannot run the test', () => {
  forEachEdition((raw, edition) => {
    withSandbox((box) => {
      box.write('.gitignore', 'node_modules/\n');
      box.write('lib.mjs', 'export const total = (a, b) => a + b;\n');
      box.write('lib.test.mjs', "import dep from 'dep';\nimport { total } from './lib.mjs';\nif (dep !== 'ok' || total(2, 2) !== 4) process.exit(1);\n");
      box.git('add', '-A');
      box.git('commit', '-qm', 'the total and its test');
      const base = box.git('rev-parse', 'HEAD').trim();
      mkdirSync(join(box.repo, 'node_modules/dep'), { recursive: true });
      writeFileSync(join(box.repo, 'node_modules/dep/package.json'), '{"name":"dep","type":"module","main":"index.js"}\n');
      writeFileSync(join(box.repo, 'node_modules/dep/index.js'), "export default 'ok';\n");
      const runTest = (cwd) => spawnSync(process.execPath, ['lib.test.mjs'], { cwd, encoding: 'utf8' });
      assert.equal(runTest(box.repo).status, 0, 'the test passes on the base in the checkout');
      box.write('lib.mjs', 'export const total = (a, b) => a - b;\n');
      assert.notEqual(runTest(box.repo).status, 0, 'the change breaks it');
      const folder = join(realpathSync(mkdtempSync(join(tmpdir(), 'vibeflow-dep-base-'))), 'base');
      try {
        const added = spawnSync('git', ['worktree', 'add', '--detach', folder, base], { cwd: box.repo, env: box.env(), encoding: 'utf8' });
        assert.equal(added.status, 0, added.stderr);
        const there = runTest(folder);
        assert.notEqual(there.status, 0, 'in the base worktree the test fails too');
        assert.match(there.stderr, /Cannot find package 'dep'|ERR_MODULE_NOT_FOUND/, 'for a missing dependency, not for the total');
        spawnSync('git', ['worktree', 'remove', '--force', folder], { cwd: box.repo, env: box.env(), encoding: 'utf8' });
      } finally {
        rmSync(dirname(folder), { recursive: true, force: true });
      }
    });
    const bullet = failingBullet(raw, edition);
    assert.ok(onlyTheSameFailureIsOld(bullet), `${edition}: the bullet says only the same failure is old, and a base that cannot run shows nothing: ${bullet}`);
    const same = / with the same failure \([^)]*\),/;
    const cannot = /A base that cannot run the test[^.]*\./;
    assert.match(bullet, same, `${edition}: the mutations below change the text`);
    assert.match(bullet, cannot, `${edition}: the mutations below change the text`);
    assert.equal(onlyTheSameFailureIsOld(bullet.replace(same, '')), false, `${edition}: rejected, any failure on the base counts as old`);
    assert.equal(onlyTheSameFailureIsOld(bullet.replace(cannot, 'A base that cannot run the test shows the failure too.')), false, `${edition}: rejected, a base that cannot run the test shows the failure`);
    assert.equal(onlyTheSameFailureIsOld(bullet.replace(cannot, 'A base that cannot run the test has not shown it, and the failure already existed.')), false, `${edition}: rejected, a base that cannot run makes the failure old`);
    assert.equal(onlyTheSameFailureIsOld(bullet.replace(cannot, '')), false, `${edition}: rejected, nothing said of a base that cannot run the test`);
    const reworded = bullet.replace(same, ', and only with the identical failure (the same test, assertion or error),')
      .replace(cannot, 'Where the test cannot run at all on the base (a missing module or build output), the base has shown nothing: link the installed dependencies and try once more.');
    assert.ok(onlyTheSameFailureIsOld(reworded), `${edition}: accepted, reworded: ${reworded}`);
  });
});

// The rule of the bullet, by what it does: the sentence that files a failure
// as one that already existed asks for the same (or identical) failure; a base
// where the test cannot run is said to have shown nothing and is never made
// old; and what was not shown is the change's. The first version of this probe
// took any one of the three by an alternation and accepted the bullet with
// either half inverted (re-audit 1).
function onlyTheSameFailureIsOld(bullet) {
  const parts = sentences(bullet);
  const filesOld = parts.filter((s) => /\balready existed\b/i.test(s));
  const sameAsked = filesOld.length > 0 && filesOld.every((s) => /\b(same|identical)\b/i.test(s.split(/\balready existed\b/i)[0]));
  const cannotRun = parts.filter((s) => /\b(cannot|can't|could not|does not|fails to) run\b/i.test(s));
  const cannotShows = cannotRun.length > 0 && cannotRun.every((s) => /\b(not shown|shown nothing|no failure shown)\b/i.test(s)
    && !/\balready existed\b|\bshows the failure\b|\bas old\b/i.test(s));
  const notShownIsTheChange = /\bnot shown\b[^.;]*\b(failure of the change|the change's)\b/i.test(bullet);
  return sameAsked && cannotShows && notShownIsTheChange;
}

// ---------------------------------------------------------------- committed work

// Contract: for work already committed on the default branch, the base is the
// commit right before the work. The bullet finds it from `git log -- <files
// the spec names>`; when a named file existed before the work, that log goes
// back past the work, and its oldest commit is not the work's first.
// Breaks when: (F2 to F4 of the audit, closed in fix 1) the auditor takes the oldest commit
// of that log, the base lands before the file was created, and the package
// carries every change since then: files over the budget and old operations
// the gate flags, none of them the work's.
// Not covered by: audit-verdict-contracts.test.mjs ("the git log the bullet
// names leads to the commit before the work") builds only a file the work
// itself created, where the oldest commit of the log is the work's first.
test('committed work on a file older than the work: the bullet says how to tell the work\'s first commit in the log', () => {
  forEachEdition((raw, edition) => {
    withSandbox((box) => {
      box.write('src/cart.ts', 'export const total = 1\n');
      box.git('add', '-A');
      box.git('commit', '-qm', 'cart, long before the work');
      box.write('src/other.ts', 'export const y = 1\n');
      box.git('add', '-A');
      box.git('commit', '-qm', 'unrelated');
      const beforeWork = box.git('rev-parse', 'HEAD').trim();
      box.write('src/cart.ts', 'export const total = 2\n');
      box.git('commit', '-qam', 'the work, first commit');
      box.write('src/cart.ts', 'export const total = 3\n');
      box.git('commit', '-qam', 'the work, second commit');
      const log = box.git('log', '--format=%H', '--', 'src/cart.ts').trim().split('\n');
      const oldest = log.at(-1);
      const parentOfOldest = spawnSync('git', ['rev-parse', '-q', '--verify', `${oldest}^`], { cwd: box.repo, env: box.env(), encoding: 'utf8' }).stdout.trim();
      assert.notEqual(parentOfOldest, beforeWork, 'the oldest commit of the log is not the work\'s first');
      const changed = box.git('diff', '--name-only', parentOfOldest, 'HEAD').trim().split('\n');
      assert.ok(changed.includes('src/other.ts'), 'a base taken from the oldest commit carries files the work never touched');
    });
    const bullet = committedBullet(raw, edition);
    assert.ok(tellsTheFirstCommit(bullet), `${edition}: the bullet says how to tell the work's first commit from older ones: ${bullet}`);
    const criterion = /the oldest commit whose message and diff do the spec's work, never one older than the work/;
    assert.match(bullet, criterion, `${edition}: the mutations below change the text`);
    assert.equal(tellsTheFirstCommit(bullet.replace(criterion, 'the oldest commit of that log, even one older than the work')), false, `${edition}: rejected, the oldest commit of the log`);
    assert.equal(tellsTheFirstCommit(bullet.replace(criterion, 'the oldest commit whose message and diff do the spec\'s work')), false, `${edition}: rejected, older commits of the file not set aside`);
    assert.equal(tellsTheFirstCommit(bullet.replace(/ or cannot tell them apart/, '')), false, `${edition}: rejected, no way out when the log does not separate them`);
    const reworded = bullet.replace(criterion, 'the earliest commit whose message and changes belong to the spec, not an earlier commit of the same file')
      .replace(/ or cannot tell them apart/, ', or the work\'s commits cannot be separated from older ones');
    assert.ok(tellsTheFirstCommit(reworded), `${edition}: accepted, reworded: ${reworded}`);
  });
});

// The rule of the bullet, by what it does: between the `git log` it names and
// its way out, a sentence picks the work's first commit by what the commit does
// for the spec (its message, its diff or changes) and sets aside the commits of
// the same files from before the work; and the way out covers a log that does
// not separate the two. The first version of this probe matched "before the
// work" or "older than the work" anywhere and accepted the oldest commit of
// the log "even one older than the work" (re-audit 1).
function tellsTheFirstCommit(bullet) {
  const log = bullet.indexOf('`git log -- <files the spec names>`');
  const way = bullet.slice(log).search(/\bWhen the history does not show it\b/);
  if (log === -1 || way === -1) return false;
  const pick = bullet.slice(log, log + way);
  const byWhatItDoes = /\b(message|diff|changes)\b[^.]*\b(spec|work)\b/i.test(pick);
  const olderSetAside = /\b(never|not|no)\b[^.]*\b(older|earlier|before)\b[^.]*\b(work|same files?|spec)\b/i.test(pick);
  const wayOut = /^[^.]*\b(cannot|can't|does not|fails to) (tell|separate|distinguish)\b|^[^.]*\bcannot be (told apart|separated|distinguished)\b/i.test(bullet.slice(log + way));
  return byWhatItDoes && olderSetAside && wayOut;
}

// ---------------------------------------------------------------- the hooks of the base worktree

// Contract: the worktree that step 4 adds on the base runs no hook at all,
// wherever the person keeps their hooks: `.git/hooks`, a folder the user's
// global git config names in `core.hooksPath`, and every hook git runs while
// it adds a worktree (`post-checkout`, and `reference-transaction`, which runs
// on the ref update of the new worktree's HEAD). This runs after the gate, on
// the base, so a hook would be the project's or the person's code running in
// an audit that promised to run only the tests.
// Breaks when: the option is dropped, or the step trades it for a form that
// skips only `post-checkout`, such as `git worktree add --no-checkout --detach
// <folder> <base>` followed by a `reset --hard` in the folder: measured with
// git 2.50.1, that add still runs `reference-transaction`.
// Not covered by: audit-verdict-contracts.test.mjs ("the worktree add of step
// 4 runs no hook of the project") installs only `post-checkout`, in
// `.git/hooks` and in the project's own `core.hooksPath`, never in the user's
// global config and never a hook of another name.
const WORKTREE_ADD = /`(git (?:-c \S+ )*worktree add [^`]*)`/;
const HOOKS = ['post-checkout', 'reference-transaction'];
function hooksThatRun(argv, where, after = null) {
  return withSandbox((box) => {
    const ran = join(box.root, 'ran');
    mkdirSync(ran);
    const dir = where === 'global config' ? join(box.home, 'hooks') : join(box.repo, '.git/hooks');
    mkdirSync(dir, { recursive: true });
    for (const hook of HOOKS) {
      writeFileSync(join(dir, hook), `#!/bin/sh\ntouch '${join(ran, hook)}'\n`);
      chmodSync(join(dir, hook), 0o755);
    }
    if (where === 'global config') writeFileSync(join(box.home, '.gitconfig'), `[core]\n\thooksPath = ${dir}\n`);
    const folder = join(realpathSync(mkdtempSync(join(tmpdir(), 'vibeflow-hooks-'))), 'base');
    try {
      const args = argv.map((token) => ({ '<folder>': folder, '<base>': box.base })[token] ?? token);
      const added = spawnSync('git', args, { cwd: box.repo, env: box.env(), encoding: 'utf8' });
      assert.equal(added.status, 0, added.stderr);
      if (after) assert.equal(spawnSync('git', after, { cwd: folder, env: box.env(), encoding: 'utf8' }).status, 0, 'the step after the add');
      assert.ok(existsSync(join(folder, 'src/rules.ts')), 'the base is checked out');
      spawnSync('git', ['worktree', 'remove', '--force', folder], { cwd: box.repo, env: box.env(), encoding: 'utf8' });
      return readdirSync(ran).sort();
    } finally {
      rmSync(dirname(folder), { recursive: true, force: true });
    }
  });
}

// The add that skips the checkout, then the checkout by `reset --hard`: no
// `post-checkout`, so a test that installs only that hook sees nothing run.
const hooksThatRunNoCheckout = (where) => hooksThatRun(['worktree', 'add', '--no-checkout', '--detach', '<folder>', '<base>'], where, ['reset', '-q', '--hard']);

test('the base worktree of step 4 runs no hook, from the global config or of any name', () => {
  for (const where of ['.git/hooks', 'global config']) {
    assert.deepEqual(hooksThatRun(['worktree', 'add', '--detach', '<folder>', '<base>'], where), HOOKS.slice().sort(),
      `control: a plain worktree add runs both hooks from ${where}`);
  }
  const noCheckout = hooksThatRunNoCheckout('.git/hooks');
  assert.deepEqual(noCheckout, ['reference-transaction'], 'control: rejected, an add that skips only post-checkout still runs a hook');
  forEachEdition((raw, edition) => {
    const template = WORKTREE_ADD.exec(failingBullet(raw, edition))?.[1];
    assert.ok(template, `${edition}: a worktree add command in step 4`);
    const argv = template.split(' ').slice(1);
    for (const where of ['.git/hooks', 'global config']) {
      assert.deepEqual(hooksThatRun(argv, where), [], `${edition}: ${template} runs hooks from ${where}`);
    }
  });
});
