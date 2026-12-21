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
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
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

// Contract: every finding has one severity, and `low` is "anything else"; the
// table gives PARTIAL to a pattern deviation, to files over the budget and to
// an anti-scope item done, and says `low` never lowers the verdict. An
// unjustified deviation is not wrong behavior and not missing proof of risk
// code, so by the severity rule it is `low`: the text has to say which of the
// two wins, or the same clean-but-deviating code gets PASS from one model and
// PARTIAL from another.
// Breaks when: (this is the open finding) nothing ties the two together.
// Not covered by: audit-verdict-contracts.test.mjs checks the rows and the
// list of what never lowers each on its own, and rejects a table where "a
// `low` finding gives PARTIAL"; no test reads the rows against the severities.
test('a finding marked low that also falls under a row of the table: the text says which one decides', { todo: 'open finding F1: a pattern deviation, a budget overrun and an anti-scope item are low by the severity rule, the table gives them PARTIAL, and the same table says low never lowers the verdict; nothing says which wins' }, () => {
  forEachEdition((raw, edition) => {
    const table = verdictTable(raw, edition);
    const findings = fold(between(raw, '\n## Findings\n', '\n## Output format\n', edition));
    assert.match(table, /\bdeviation\b[^|]*\|\s*PARTIAL/, `${edition}: the deviation row`);
    assert.match(findings, /`low` \(anything else\)/, `${edition}: low is anything else`);
    const pieces = [table, findings].flatMap((part) => part.split(/ - |\| /)).flatMap(sentences);
    const settles = pieces.some((s) => /`low`/.test(s)
      && /\b(row|rows)\b/i.test(s)
      && /\b(still|whatever|regardless|wins|decides|applies)\b/i.test(s)
      && !/^These never lower the verdict/.test(s));
    assert.ok(settles, `${edition}: no sentence says whether a row of the table applies to a low finding`);
  });
});

// ---------------------------------------------------------------- the base of a re-audit

// Contract: a test that fails in a re-audit is excused only when it already
// failed before the work the part audits, that is on the audit's base. The
// package of a re-audit starts at the round commit, which holds the audited
// work, so "the package's base" of step 4 there is the audited work itself: a
// test the audited round broke, and the fix did not repair, fails on it too.
// Breaks when: (this is the open finding) the re-audit runs the failing test
// again on the round commit and lists it as a failure that already existed;
// after an audit that failed on the gate and never ran the tests, that is a
// PASS over a broken test.
// Not covered by: audit-verdict-contracts.test.mjs runs the worktree commands
// with the audit's base only, and no test reads item 3 of the re-audit
// against the base of its package.
test('a re-audit runs a failing test again on the audit\'s base, not on the round commit it was packaged from', { todo: 'open finding F2: in a re-audit the package base is the round commit, so a test the audited work broke "fails on the base too" and stops counting' }, () => {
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
    assert.match(item, /\b(audit's|audited part's|part's|first|original) base\b|\bbase of the (audit|part)\b|\bnot the round commit\b/i,
      `${edition}: item 3 of the re-audit says which base a failing test runs on: ${item}`);
  });
});

// ---------------------------------------------------------------- what "fails on the base too" means

// Contract: a failure is excused as old only when the base shows the same
// failure; a base that cannot run the test at all (a dependency missing in the
// fresh worktree, a build artifact the checkout has) has not shown it, and
// the failure stays the change's.
// Breaks when: (this is the open finding) the step's command, run as written
// without linking dependencies, makes every test that imports a package fail
// on the base with "Cannot find package", and "one that fails on the base too"
// excuses the change's own failure.
// Not covered by: audit-verdict-contracts.test.mjs runs the worktree commands
// on a sandbox with no dependencies and checks HEAD and status, never what a
// test does inside the new worktree.
test('a failure is old only when the base shows the same failure, not when the base worktree cannot run the test', { todo: 'open finding F3: a fresh worktree has no installed dependencies, the test fails there for that reason, and the text excuses any failure on the base' }, () => {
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
    assert.match(bullet, /\bsame (failure|error|assertion|reason)\b|\bfor the same reason\b|\b(cannot|could not|does not) run\b[^.]*\bnot shown\b/i,
      `${edition}: the bullet says the base must show the same failure: ${bullet}`);
  });
});

// ---------------------------------------------------------------- committed work

// Contract: for work already committed on the default branch, the base is the
// commit right before the work. The bullet finds it from `git log -- <files
// the spec names>`; when a named file existed before the work, that log goes
// back past the work, and its oldest commit is not the work's first.
// Breaks when: (this is the open finding) the auditor takes the oldest commit
// of that log, the base lands before the file was created, and the package
// carries every change since then: files over the budget and old operations
// the gate flags, none of them the work's.
// Not covered by: audit-verdict-contracts.test.mjs ("the git log the bullet
// names leads to the commit before the work") builds only a file the work
// itself created, where the oldest commit of the log is the work's first.
test('committed work on a file older than the work: the bullet says how to tell the work\'s first commit in the log', { todo: 'open finding F4: git log of a file the spec names lists commits from before the work, and the bullet does not say how to find where the work starts' }, () => {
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
    assert.match(bullet, /\bbefore the work\b|\bolder than the (work|spec)\b|\bask(s)? the person\b|\bthe spec's (own )?commit\b|\bsince the spec\b/i,
      `${edition}: the bullet says how to tell the work's first commit from older ones: ${bullet}`);
  });
});
