// The rule book in a linked worktree that git does not bring it to, over the missing-base fixture:
// the command that copies the knowledge base brings it too, when it is on, and the copy is no change
// of the work. A project that has no rule book, or has it off, sees the lines it always saw.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { SCRIPTS_DIR, hermeticEnv, runScript } from './loop-helpers.mjs';
import { BASE_FILES, GIT_IDENTITY, MODES, makeMissingBase } from './fixtures/missing-base/make.mjs';

const BOOK = '.vibeflow/rules.md';
const ON = '# Rules\n<!-- vibeflow:rules -->\n\n## cart.R1 The total adds every item\n\nFor every cart, the total is the sum of its items.\n';
const OFF = '# Rules\nHow we write commits.\n';

function withFixture(options, run) {
  const dest = mkdtempSync(join(tmpdir(), 'vibeflow-rule-book-worktree-'));
  try {
    const fx = makeMissingBase(join(dest, 'fx'), options);
    return run({ ...fx, dest, env: hermeticEnv(fx.home) });
  } finally {
    rmSync(dest, { recursive: true, force: true });
  }
}

function git(fx, cwd, ...args) {
  const result = spawnSync('git', args, { cwd, env: { ...fx.env, ...GIT_IDENTITY }, encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout;
}

// The copy command at the end of the preflight's stop line, and its items.
function copyCommand(fx) {
  const out = runScript('preflight.mjs', ['--repo', fx.wt, '--no-network'], fx.env).stdout;
  const [, command] = /^\[stop\] knowledge base: .*: (mkdir -p \.vibeflow && cp -RL .+)$/m.exec(out) ?? [];
  assert.ok(command, out);
  const main = realpathSync(fx.main);
  return { command, items: [...command.matchAll(/'([^']+)'/g)].map(([, path]) => realpathSync(path).replace(`${main}/.vibeflow/`, '')) };
}
const BASE = ['index.md', 'conventions.md', 'decisions.md', 'patterns'];

test('the command that brings the base brings a rule book that is on, last, and only where the worktree has none', () => {
  for (const mode of MODES) {
    withFixture({ mode }, (fx) => {
      assert.deepEqual(copyCommand(fx).items, BASE, `${mode}: with no rule book`);
      writeFileSync(join(fx.main, BOOK), OFF);
      assert.deepEqual(copyCommand(fx).items, BASE, `${mode}: with one that is off`);
      writeFileSync(join(fx.main, BOOK), ON);
      const { command, items } = copyCommand(fx);
      assert.deepEqual(items, [...BASE, 'rules.md'], `${mode}: with one that is on`);

      writeFileSync(join(fx.wt, BOOK), 'of this branch\n');
      assert.deepEqual(copyCommand(fx).items, BASE, `${mode}: the one of the worktree is not written over`);
      rmSync(join(fx.wt, BOOK));

      const copied = spawnSync('sh', ['-c', command], { cwd: fx.wt, env: fx.env, encoding: 'utf8' }); // vibeflow:allow SEC108: the copy command the kit prints, run in a temporary project
      assert.equal(copied.status, 0, copied.stderr);
      assert.equal(readFileSync(join(fx.wt, BOOK), 'utf8'), ON, `${mode}: the command brings it`);
    });
  }
});

test('a rule book that git tracks is not brought: a branch that does not have it has it off', () => {
  withFixture({ mode: 'untracked' }, (fx) => {
    writeFileSync(join(fx.main, BOOK), ON);
    git(fx, fx.main, 'add', '-f', BOOK);
    git(fx, fx.main, 'commit', '-q', '-m', 'rule book', '--', BOOK);
    assert.deepEqual(copyCommand(fx).items, BASE);
  });
});

test('the page that a host with no script follows says when the rule book goes in the command, as the scripts do', () => {
  const page = readFileSync(join(SCRIPTS_DIR, '../knowledge-base.md'), 'utf8').replace(/\s+/g, ' ');
  assert.match(page, /`rules\.md` goes last when the main checkout has it with the line `<!-- vibeflow:rules -->`, git does not track it there, and this checkout has none\./);
});

test('check-briefing gives the same command as the preflight', () => {
  withFixture({}, (fx) => {
    writeFileSync(join(fx.main, BOOK), ON);
    mkdirSync(join(fx.wt, '.vibeflow/briefings'), { recursive: true });
    const briefing = join(fx.wt, '.vibeflow/briefings/cart-1-executor.md');
    writeFileSync(briefing, '# cart · part 1 · executor\n\n## Read first\n* project knowledge: `.vibeflow/index.md`\n');
    const { stdout } = runScript('check-briefing.mjs', [briefing], fx.env);
    assert.ok(stdout.includes(copyCommand(fx).command), stdout);
  });
});

// What each script says of the worktree, with the package's text.
function judged(fx) {
  const out = join(fx.dest, 'package.md');
  const made = runScript('review-package.mjs', [fx.wt, fx.base, out], fx.env);
  assert.ok(existsSync(out), made.out);
  const perimeter = runScript('perimeter.mjs', [fx.wt, fx.base, 'src/**', '.vibeflow/specs/**'], fx.env);
  return { status: made.status, text: readFileSync(out, 'utf8'), perimeter: perimeter.stdout };
}
const LEFT_OUT = (count, book) => `Knowledge base left out: ${count} untracked path(s) under .vibeflow/ (index.md, conventions.md, decisions.md, patterns/${book ? ', rules.md' : ''}); they are the project's knowledge, not a change.`;

test('the rule book copied into the worktree is no change; one that differs from the main checkout\'s is', () => {
  withFixture({ mode: 'untracked' }, (fx) => {
    writeFileSync(join(fx.main, BOOK), ON);
    for (const path of [...BASE_FILES, BOOK]) cpSync(join(fx.main, path), join(fx.wt, path));
    const copied = judged(fx);
    assert.equal(copied.status, 1, 'with nothing but the copies and the spec, the package is empty');
    assert.ok(copied.text.split('\n').includes(LEFT_OUT(6, true)), copied.text);
    assert.ok(copied.perimeter.includes(LEFT_OUT(6, true)), copied.perimeter);
    assert.doesNotMatch(copied.perimeter, /outside \.vibeflow\/rules\.md/);
    const inHook = judged({ ...fx, env: { ...fx.env, GIT_DIR: join(fx.dest, 'other.git') } });
    assert.equal(inHook.perimeter, copied.perimeter, 'a GIT_DIR of another repository, as a git hook leaves, changes nothing');

    // With the spec in git, git lists each new file under .vibeflow/ by its name.
    git(fx, fx.wt, 'add', '.vibeflow/specs');
    git(fx, fx.wt, 'commit', '-q', '-m', 'spec');
    assert.match(git(fx, fx.wt, 'status', '--short'), /^\?\? \.vibeflow\/rules\.md$/m);
    assert.match(judged(fx).text, /; 1 path\(s\) under \.vibeflow\/ changed,/, 'an empty package counts the spec, and not the copy');
    writeFileSync(join(fx.wt, 'src/new.js'), 'export const x = 1;\n');
    assert.doesNotMatch(judged(fx).text, /The total adds every item|^(?:\?\? |- |## New file: )\.vibeflow\/rules\.md/m, 'nor is it in the package of a change');

    writeFileSync(join(fx.wt, BOOK), `${ON}\n## cart.R2 A new one\n`);
    const changed = judged(fx);
    assert.equal(changed.status, 0);
    assert.match(changed.text, /^## New file: \.vibeflow\/rules\.md$/m);
    assert.ok(changed.text.split('\n').includes(LEFT_OUT(5, false)), changed.text.slice(0, 600));
    assert.match(changed.perimeter, /^outside \.vibeflow\/rules\.md$/m);
  });
});

test('a rules.md with no mark line is a change like any other, also when it is equal to the main checkout\'s', () => {
  withFixture({ mode: 'untracked' }, (fx) => {
    for (const dir of [fx.main, fx.wt]) writeFileSync(join(dir, BOOK), OFF);
    writeFileSync(join(fx.wt, 'src/new.js'), 'export const x = 1;\n');
    const own = judged(fx);
    assert.match(own.perimeter, /^outside \.vibeflow\/rules\.md$/m);
    assert.match(own.text, /^## New file: \.vibeflow\/rules\.md$/m);
    assert.doesNotMatch(own.text + own.perimeter, /Knowledge base left out/);
  });
});

// In a worktree of a submodule the first entry git lists is the submodule's git folder, and the main
// checkout is its core.worktree.
test('in a worktree of a submodule the main checkout is the submodule\'s: find names its rule book, and the copy is no change', () => {
  withFixture({ mode: 'untracked' }, (fx) => {
    const parent = join(fx.dest, 'parent');
    mkdirSync(parent);
    git(fx, parent, 'init', '-q', '-b', 'main');
    git(fx, parent, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', fx.plain, 'lib');
    const lib = join(parent, 'lib');
    const wt = join(fx.dest, 'lib-wt');
    git(fx, lib, 'worktree', 'add', '-q', '-b', 'sub', wt);
    for (const path of BASE_FILES) {
      mkdirSync(dirname(join(lib, path)), { recursive: true });
      cpSync(join(fx.main, path), join(lib, path));
    }
    writeFileSync(join(lib, BOOK), ON);

    const { command, items } = copyCommand({ ...fx, main: lib, wt });
    assert.deepEqual(items, [...BASE, 'rules.md']);
    const find = (repo) => runScript('rule-book.mjs', ['find', repo, 'src/cart.js'], fx.env);
    assert.ok(find(wt).stdout.includes(`the main checkout has one, ${join(realpathSync(lib), BOOK)}`), find(wt).stdout);

    assert.equal(spawnSync('sh', ['-c', command], { cwd: wt, env: fx.env }).status, 0); // vibeflow:allow SEC108: the copy command the kit prints, run in a temporary project
    assert.equal(find(wt).status, 0);
    const copied = judged({ ...fx, wt, base: 'HEAD' });
    assert.doesNotMatch(copied.perimeter, /outside /);
    assert.ok(copied.text.split('\n').includes(LEFT_OUT(6, true)), copied.text);
  });
});

test('a rule book that git has, or a new one in the main checkout itself, is a change', () => {
  withFixture({ mode: 'untracked' }, (fx) => {
    writeFileSync(join(fx.main, BOOK), ON);
    cpSync(join(fx.main, BOOK), join(fx.wt, BOOK));
    git(fx, fx.wt, 'add', BOOK);
    const tracked = judged(fx);
    assert.equal(tracked.status, 0, tracked.text);
    assert.match(tracked.text, /^diff --git a\/\.vibeflow\/rules\.md /m);

    const out = join(fx.dest, 'main.md');
    const own = runScript('review-package.mjs', [fx.main, 'HEAD', out], fx.env);
    assert.equal(own.status, 0, own.out);
    assert.match(readFileSync(out, 'utf8'), /^## New file: \.vibeflow\/rules\.md$/m);
  });
});

test('check says that a rule book git ignores goes away with a linked worktree', () => {
  withFixture({ mode: 'ignored' }, (fx) => {
    writeFileSync(join(fx.main, BOOK), ON);
    const check = (repo) => runScript('rule-book.mjs', ['check', repo], fx.env).stdout;
    assert.match(check(fx.main), /git ignores the rule book/);
    assert.doesNotMatch(check(fx.main), /worktree/);
    cpSync(join(fx.main, BOOK), join(fx.wt, BOOK));
    const said = check(fx.wt);
    assert.match(said, /git ignores the rule book.*goes away with this worktree, so take the rules that changed to .*rules\.md before that, and not the whole file/);
    assert.ok(said.includes(join(realpathSync(fx.main), BOOK)), said);
  });
});

test('a rule book that git ignores has no earlier version, so its rules are not new since the base', () => {
  withFixture({ mode: 'ignored' }, (fx) => {
    writeFileSync(join(fx.main, BOOK), `${ON}\n- Source: issue 1\n- Covers: src/cart.js\n- Proof: none: no test yet\n- Status: active\n`);
    const said = runScript('rule-book.mjs', ['check', fx.main, '--base', 'HEAD'], fx.env);
    assert.equal(said.status, 0, said.out);
    assert.match(said.stdout, /^since HEAD: nothing to compare, git ignores the rule book$/m);
    assert.match(said.stdout, /never approved: cart\.R1/);
  });
});

const RULE = (id, sentence, more = '') => `\n## ${id} A title\n\n${sentence}\n\n- Source: issue 1\n- Covers: src/cart.js\n- Proof: none: no test yet\n- Status: active\n- Approved: maintainer, 2026-12-24, in discover\n${more}`;
const HEAD_OF = '# Rules\n<!-- vibeflow:rules -->\n';

test('in a linked worktree the copy of a rule book that the base does not have is compared with the main checkout\'s', () => {
  const total = RULE('cart.R1', 'For every cart, the total is the sum of its items.');
  const empty = RULE('cart.R2', 'An empty cart adds up to zero.');
  // Untracked and ignored are how the copy starts. It is the same work once the branch has it in git.
  const states = { untracked: () => {}, ignored: () => {}, staged: (fx) => git(fx, fx.wt, 'add', BOOK), committed: (fx) => { git(fx, fx.wt, 'add', BOOK); git(fx, fx.wt, 'commit', '-q', '-m', 'work', '--', BOOK); } };
  for (const [state, keep] of Object.entries(states)) {
    withFixture({ mode: state === 'ignored' ? 'ignored' : 'untracked' }, (fx) => {
      const base = git(fx, fx.wt, 'rev-parse', 'HEAD').trim();
      const check = (repo) => runScript('rule-book.mjs', ['check', repo, '--base', base], fx.env);
      const since = (repo) => /^since .*$/m.exec(check(repo).stdout)?.[0];
      const inWorktree = (text) => { writeFileSync(join(fx.wt, BOOK), text); keep(fx); };
      writeFileSync(join(fx.main, BOOK), HEAD_OF + total);
      if (state !== 'ignored') assert.equal(since(fx.main), `since ${base}: new: cart.R1`, 'one born in the main checkout is new');

      inWorktree(HEAD_OF + total);
      assert.equal(since(fx.wt), "since the main checkout's copy: no rule is new, decided again or revoked", state);
      inWorktree(HEAD_OF + total + empty);
      assert.equal(since(fx.wt), "since the main checkout's copy: new: cart.R2", state);
      inWorktree(HEAD_OF + total.replace('every cart', 'a full cart') + empty);
      const narrowed = check(fx.wt);
      assert.equal(narrowed.status, 1, `${state}: ${narrowed.out}`);
      assert.match(narrowed.stdout, /cart\.R1: its sentence changed since the main checkout's copy, with no new Decision:/, state);
      inWorktree(HEAD_OF + total.replace('active', 'revoked') + '- Decision: 2026-12-25, nobody: it had to go\n');
      assert.equal(since(fx.wt), "since the main checkout's copy: revoked: cart.R1", state);

      // One that is only in the main checkout left this copy, or entered there after it was made.
      writeFileSync(join(fx.main, BOOK), HEAD_OF + total + empty + RULE('cart.R3', 'Nobody promises this any more.').replace('active', 'revoked'));
      inWorktree(HEAD_OF + total);
      const lacks = check(fx.wt);
      assert.equal(lacks.status, 0, `${state}: ${lacks.out}`);
      assert.equal(since(fx.wt), "since the main checkout's copy: not here: cart.R2", state);
      writeFileSync(join(fx.wt, 'src/cart.js'), '// another cart\n');
      const find = runScript('rule-book.mjs', ['find', fx.wt, '--base', base], fx.env);
      assert.match(find.stdout, /^cart\.R1 \[no test\] /m, state);
      assert.match(find.stdout, /^cart\.R2 \[not here\] /m, state);
      assert.doesNotMatch(find.stdout, /cart\.R3/, state);
    });
  }
});

const DECIDED = '- Decision: 2026-12-25, maintainer: clearer words\n';
const TOTAL = RULE('cart.R1', 'For every cart, the total is the sum of its items.');
const LOOSE = TOTAL.replace('every cart', 'a full cart');
const PENDING = TOTAL.replace('active', 'undecided').replace('- Approved: maintainer, 2026-12-24, in discover\n', '');
const NO_TEST = '- Proof: none: no test yet';
const TEST_HERE = '- Proof: test/cart.test.js «adds every item»';
const TEST_THERE = '- Proof: test/cart.test.js «cart.R1 adds in cents»';
const BROKEN = '- Broken: one cent off over 100 items\n';
const escaped = (text) => text.replace(/[.[\]]/g, '\\$&');

// The rule book ignored by git in both checkouts, and a test of the worktree in its last commit.
function withTwoCopies(run) {
  withFixture({ mode: 'ignored' }, (fx) => {
    mkdirSync(join(fx.wt, 'test'), { recursive: true });
    writeFileSync(join(fx.wt, 'test/cart.test.js'), "test('adds every item', () => {});\n");
    git(fx, fx.wt, 'add', 'test/cart.test.js');
    git(fx, fx.wt, 'commit', '-q', '-m', 'a test');
    return run({ ...fx, call: (command, base = 'HEAD') => runScript('rule-book.mjs', [command, fx.wt, '--base', base], fx.env) });
  });
}

// Two worktrees at work: the main checkout's rule book was written after this one was made, so what
// is not the same in the two may be of either. What only the main checkout explains is told apart,
// and nothing says that it was not taken out here.
test('in a linked worktree, what the main checkout may have changed since is told apart, and is no finding', () => {
  const emptied = (fx) => writeFileSync(join(fx.wt, 'test/cart.test.js'), '// nothing left\n');
  const tested = (fx) => writeFileSync(join(fx.wt, 'test/cart.test.js'), "test('adds every item', () => {});\ntest('cart.R1 adds in cents', () => {});\n");
  const reworded = TOTAL.replace('the sum', 'always the sum');
  const same = 'no rule is new, decided again or revoked';
  const CASES = {
    // [this copy, the main checkout's now, what the line says]
    'the sentence, with a decision': [TOTAL, reworded + DECIDED, 'not the same here: cart.R1'],
    'the limits, with a decision': [TOTAL, `${TOTAL}- Limits: not the shipping\n${DECIDED}`, 'not the same here: cart.R1'],
    'a second decision, after the one here': [TOTAL + DECIDED, reworded + DECIDED.replace('25', '26'), 'not the same here: cart.R1'],
    'a second decision, on the same day as the one here': [TOTAL + DECIDED, reworded + DECIDED.replace('clearer', 'other'), 'not the same here: cart.R1'],
    'an older decision than the one here': [reworded + DECIDED.replace('25', '26'), TOTAL + DECIDED, 'changed with a decision: cart.R1'],
    'approved, with other words': [PENDING, reworded, 'not the same here: cart.R1'],
    'a test that this checkout has': [TOTAL, TOTAL.replace(NO_TEST, TEST_HERE), 'not the same here: cart.R1'],
    'what was broken, accepted with a decision': [TOTAL + BROKEN, TOTAL + DECIDED, 'not the same here: cart.R1'],
    'a test in the place of what was broken': [TOTAL + BROKEN, TOTAL.replace(NO_TEST, TEST_HERE), 'not the same here: cart.R1'],
    'the sentence, and a new test of this work in the two': [TOTAL.replace(NO_TEST, TEST_THERE), reworded.replace(NO_TEST, TEST_THERE) + DECIDED, 'not the same here: cart.R1', undefined, tested],
    'a rule that this copy lacks': ['', TOTAL, 'not here: cart.R1'],
    'one of the whole repository that this copy lacks': ['', TOTAL.replace('- Covers: src/cart.js', '- Covers: .'), 'not here: cart.R1'],
    'one that nobody promised': ['', PENDING, same],
    // A place that this checkout never had shows which of the two it was.
    'a new test': [TOTAL, TOTAL.replace(NO_TEST, TEST_THERE), 'newer there: cart.R1'],
    'a new test, and the sentence': [TOTAL, reworded.replace(NO_TEST, TEST_THERE) + DECIDED, 'newer there: cart.R1'],
    'fixed, with a new test': [TOTAL + BROKEN, TOTAL.replace(NO_TEST, TEST_THERE), 'newer there: cart.R1'],
    'a rule with its test': ['', TOTAL.replace(NO_TEST, TEST_THERE), 'newer there: cart.R1'],
    'a rule with its code': ['', TOTAL.replace('- Covers: src/cart.js', '- Covers: src/discount.js'), 'newer there: cart.R1'],
    revoked: [TOTAL, TOTAL.replace('active', 'revoked') + DECIDED, 'not the same here: cart.R1'],
    'a second test': [TOTAL.replace(NO_TEST, TEST_HERE), TOTAL.replace(NO_TEST, `${TEST_HERE}; test/cart.test.js «cart.R1 adds in cents»`), same],
    // What the main checkout does not explain is of this work: the last item is the finding.
    'the sentence, with nothing decided': [LOOSE, TOTAL, same, 'its sentence changed since'],
    'the sentence, under the same decision': [LOOSE + DECIDED, TOTAL + DECIDED, same, 'its sentence changed since'],
    'the sentence here, and a new test there': [LOOSE, TOTAL.replace(NO_TEST, TEST_THERE), 'newer there: cart.R1', 'its sentence changed since'],
    'no promise any more': [TOTAL.replace('active', 'undecided'), TOTAL, same, 'it is undecided now since'],
    'a Broken: with no trace': [TOTAL + BROKEN, TOTAL, same, 'Broken: appeared here or left there since'],
    'its test, taken out here': [TOTAL, TOTAL.replace(NO_TEST, TEST_HERE), same, 'its test left since', emptied],
    'its test, taken out here, and a new one there': [TOTAL, TOTAL.replace(NO_TEST, `${TEST_HERE}; test/cart.test.js «cart.R1 adds in cents»`), same, 'its test left since', emptied],
  };
  withTwoCopies((fx) => {
    for (const [name, [here, there, line, finding, work]] of Object.entries(CASES)) {
      writeFileSync(join(fx.wt, BOOK), HEAD_OF + here);
      writeFileSync(join(fx.main, BOOK), HEAD_OF + there);
      // A copy that keeps the date, as cp -p, does not make the main checkout's older.
      utimesSync(join(fx.main, BOOK), 1, 1);
      work?.(fx);
      // The test entered in the last commit: at the base before it, only HEAD says that it was here.
      const results = ['HEAD', 'HEAD~1'].map((base) => fx.call('check', base));
      git(fx, fx.wt, 'checkout', '-q', '--', 'test/cart.test.js');
      for (const result of results) {
        assert.equal(result.status, finding ? 1 : 0, `${name}: ${result.out}`);
        assert.equal(/^since the main checkout's copy: (.*)$/m.exec(result.stdout)?.[1], line, name);
        if (finding) assert.ok(result.stdout.includes(`cart.R1: ${finding}`), `${name}: ${result.stdout}`);
        assert.doesNotMatch(result.stdout, /fewer tests/, name);
      }
    }
  });
});

test('in a linked worktree, find gives the approved words of a rule that is not the same in the two', () => {
  const tested = TOTAL.replace(NO_TEST, TEST_HERE);
  const promise = 'For every cart, the total is the sum of its items.';
  // [this copy, the main checkout's, the line of the title, what is said below it, what is not]
  const CASES = {
    'a promise that this copy took back': [PENDING.replace('every cart', 'a full cart'), tested, 'cart.R1 [as approved] A title', [promise, 'Proof: test/cart.test.js «adds every item»'], /a full cart|undecided/],
    'one that this copy says is broken': [TOTAL + BROKEN, tested, 'cart.R1 [as approved] A title', [promise, 'Proof: test/cart.test.js «adds every item»'], /one cent off/],
    'a new decision there': [TOTAL, TOTAL.replace('every cart', 'every cart and every coupon') + DECIDED, 'cart.R1 [as approved] [no test] A title', ['For every cart and every coupon, the total'], /For every cart, /],
    'one that this work decided': [LOOSE + DECIDED, TOTAL, 'cart.R1 [no test] A title', ['For a full cart, the total'], /every cart/],
    'one that this work decided again': [LOOSE + DECIDED.replace('25', '26'), TOTAL + DECIDED, 'cart.R1 [no test] A title', ['For a full cart, the total'], /every cart/],
    'one decided again there': [LOOSE + DECIDED, TOTAL + DECIDED.replace('25', '26'), 'cart.R1 [as approved] [no test] A title', [promise], /a full cart/],
    'one that the main checkout revoked': [TOTAL, TOTAL.replace('active', 'revoked') + DECIDED, 'cart.R1 [revoked in the main checkout] [no test] A title', [promise], /as approved/],
    'one that nobody promised there': [TOTAL, PENDING.replace('every cart', 'a full cart'), 'cart.R1 [no test] A title', [promise], /a full cart/],
    'the same in the two': [TOTAL, TOTAL, 'cart.R1 [no test] A title', [promise], /as approved|main checkout/],
  };
  withTwoCopies((fx) => {
    writeFileSync(join(fx.wt, 'src/cart.js'), '// another cart\n');
    for (const [name, [here, there, title, below, not]] of Object.entries(CASES)) {
      writeFileSync(join(fx.wt, BOOK), HEAD_OF + here);
      writeFileSync(join(fx.main, BOOK), HEAD_OF + there);
      const { stdout } = fx.call('find');
      const reached = /^REACHED: 1 rule[^\n]*\n\n([\s\S]*?)\n(?:\n|$)/m.exec(stdout)?.[1] ?? '';
      assert.match(reached, new RegExp(`^${escaped(title)}$`, 'm'), `${name}: ${stdout}`);
      for (const text of below) assert.ok(reached.includes(text), `${name}: ${stdout}`);
      assert.doesNotMatch(reached, not, name);
      // The tests of the two versions are run, whichever of them names one.
      assert.equal(/^TESTS TO RUN: 1$/m.test(stdout), there === tested, `${name}: ${stdout}`);
    }
  });
});

// One worktree at work: nobody wrote in the main checkout's rule book since this one was made, so
// every difference is of this work.
test('in a linked worktree made after the last change of the main checkout\'s rule book, every difference is of this work', () => {
  const tested = TOTAL.replace(NO_TEST, TEST_HERE);
  const CASES = {
    'no promise any more, and no approval': [PENDING.replace(NO_TEST, TEST_HERE), 'it is undecided now since'],
    'the same, with other words and no test': [PENDING.replace('every cart', 'a full cart'), 'its sentence changed, its test left, it is undecided now since'],
    'its test out of Proof:': [TOTAL, 'its test left since'],
    'broken, and its test out of Proof:': [TOTAL + BROKEN, 'Broken: appeared, its test left since'],
    'other words, and the old decision out': [tested.replace('every cart', 'a full cart'), 'its sentence changed since'],
    'taken out': ['', 'gone since'],
  };
  withTwoCopies((fx) => {
    writeFileSync(join(fx.main, BOOK), HEAD_OF + tested + DECIDED);
    const later = join(fx.dest, 'later');
    git(fx, fx.wt, 'worktree', 'add', '-q', '--detach', later, 'HEAD');
    mkdirSync(join(later, '.vibeflow'), { recursive: true });
    const call = (command) => runScript('rule-book.mjs', [command, later, '--base', 'HEAD'], fx.env);
    for (const [name, [here, finding]] of Object.entries(CASES)) {
      writeFileSync(join(later, BOOK), HEAD_OF + here);
      const result = call('check');
      assert.equal(result.status, 1, `${name}: ${result.out}`);
      assert.ok(result.stdout.includes(`cart.R1: ${finding} the main checkout's copy`), `${name}: ${result.stdout}`);
      assert.doesNotMatch(result.stdout, /newer there|not here|not the same/, name);
    }
    writeFileSync(join(later, 'src/cart.js'), '// another cart\n');
    assert.match(call('find').stdout, /^cart\.R1 \[gone\] A title$/m);
    writeFileSync(join(later, BOOK), HEAD_OF + PENDING.replace('every cart', 'a full cart') + BROKEN);
    assert.match(call('find').stdout, /^cart\.R1 \[as approved\] A title\n  For every cart, .*\n  Proof: test\/cart\.test\.js «adds every item»\n  at: /m);
    writeFileSync(join(later, BOOK), HEAD_OF + tested + DECIDED);
    assert.equal(call('check').status, 0);

    // One that came with the branch may be older than the worktree, and so than what it lacks.
    writeFileSync(join(later, BOOK), HEAD_OF + tested);
    git(fx, later, 'add', '-f', BOOK);
    git(fx, later, 'commit', '-q', '-m', 'work', '--', BOOK);
    writeFileSync(join(later, BOOK), HEAD_OF + tested.replace('every cart', 'a full cart'));
    const came = runScript('rule-book.mjs', ['check', later, '--base', 'HEAD~1'], fx.env);
    assert.match(came.stdout, /^since the main checkout's copy: not the same here: cart\.R1$/m, came.out);

    // The one of the main checkout may be of another branch, with a rule book of its own.
    git(fx, fx.main, 'switch', '-q', '-c', 'other');
    git(fx, fx.main, 'add', '-f', BOOK);
    git(fx, fx.main, 'commit', '-q', '-m', 'its own rule book', '--', BOOK);
    const third = join(fx.dest, 'third');
    git(fx, fx.wt, 'worktree', 'add', '-q', '--detach', third, 'HEAD');
    mkdirSync(join(third, '.vibeflow'), { recursive: true });
    writeFileSync(join(third, BOOK), HEAD_OF + RULE('mine.R1', 'An empty cart adds up to zero.'));
    const own = runScript('rule-book.mjs', ['check', third, '--base', 'HEAD'], fx.env);
    assert.match(own.stdout, /^since the main checkout's copy: new: mine\.R1; not here: cart\.R1$/m, own.out);
  });
});

test('a rule book that is off in the main checkout is not what a linked worktree is compared with', () => {
  withFixture({ mode: 'ignored' }, (fx) => {
    const total = RULE('cart.R1', 'For every cart, the total is the sum of its items.');
    writeFileSync(join(fx.wt, BOOK), HEAD_OF + total);
    writeFileSync(join(fx.main, BOOK), `# Rules\n${total.replace('every cart', 'a full cart')}`);
    const said = runScript('rule-book.mjs', ['check', fx.wt, '--base', 'HEAD'], fx.env);
    assert.equal(said.status, 0, said.out);
    assert.match(said.stdout, /^since HEAD: nothing to compare, git ignores the rule book$/m);
  });
});

test('in a linked worktree, a rule that the branch itself approved and then lost is gone, whatever the main checkout has', () => {
  withFixture({ mode: 'untracked' }, (fx) => {
    const base = git(fx, fx.wt, 'rev-parse', 'HEAD').trim();
    const total = RULE('cart.R1', 'For every cart, the total is the sum of its items.');
    writeFileSync(join(fx.main, BOOK), HEAD_OF + total);
    writeFileSync(join(fx.wt, BOOK), HEAD_OF + total + RULE('cart.R2', 'An empty cart adds up to zero.'));
    git(fx, fx.wt, 'add', BOOK);
    git(fx, fx.wt, 'commit', '-q', '-m', 'work', '--', BOOK);
    writeFileSync(join(fx.wt, BOOK), HEAD_OF + total);
    writeFileSync(join(fx.wt, 'src/cart.js'), '// another cart\n');
    const result = runScript('rule-book.mjs', ['check', fx.wt, '--base', base], fx.env);
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /cart\.R2: gone since [0-9a-f]{7};/);
    assert.match(runScript('rule-book.mjs', ['find', fx.wt, '--base', base], fx.env).stdout, /^cart\.R2 \[gone\] /m);
  });
});

test('a rule book behind a link has no earlier version: the folder or the file, in the main checkout or in a linked worktree', () => {
  for (const what of ['.vibeflow', BOOK]) {
    withFixture({ mode: 'untracked' }, (fx) => {
      const since = (repo) => /^since .*$/m.exec(runScript('rule-book.mjs', ['check', repo, '--base', 'HEAD'], fx.env).stdout)?.[0];
      writeFileSync(join(fx.main, BOOK), ON);
      rmSync(join(fx.wt, what), { recursive: true, force: true });
      symlinkSync(join(fx.main, what), join(fx.wt, what));
      assert.equal(since(fx.wt), 'since HEAD: nothing to compare, the rule book is behind a link, which git does not follow', what);
      renameSync(join(fx.main, what), join(fx.dest, 'elsewhere'));
      symlinkSync(join(fx.dest, 'elsewhere'), join(fx.main, what));
      assert.equal(since(fx.main), 'since HEAD: nothing to compare, the rule book is behind a link, which git does not follow', what);
    });
  }
});

test('the scripts look for the mark line of the rule book, and for the main checkout, with the same blocks', () => {
  for (const what of ['rule book mark', 'main checkout']) {
    const block = (name) => new RegExp(`// ${what}: start\\n[\\s\\S]*?// ${what}: end\\n`).exec(readFileSync(join(SCRIPTS_DIR, name), 'utf8'))?.[0];
    assert.ok(block('rule-book.mjs'), `rule-book.mjs has the block of the ${what}`);
    for (const name of ['review-package.mjs', 'perimeter.mjs', 'preflight.mjs', 'check-briefing.mjs']) assert.equal(block(name), block('rule-book.mjs'), `${name}: ${what}`);
  }
});
