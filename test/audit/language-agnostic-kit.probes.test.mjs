// vibeflow-probe: vibeflow-agnostico-p5a
// Behavior probes from the audit of part 5a of vibeflow-agnostico. Two groups:
// - the principle test (test/language-agnostic-kit.test.mjs) is run on a copy of the kit with one
//   sentence planted, and must fail when the sentence breaks the principle. The cases under `todo`
//   reproduce open findings of the audit report (.vibeflow/audits/vibeflow-agnostico-p5a-audit.md):
//   the fix that closes the finding removes the marker;
// - the step 7 and re-audit sentences of B3a and B3b tell the agent to act, in the three editions,
//   which the word-bag cases of test/audit-contracts.test.mjs do not check.
// Like the principle test, no assertion here holds a vocabulary of languages: the planted sentences
// are the only place a stack is named, and they are the input, not the rule.
// Each case states, as comments, the contract it protects, the plausible regression that breaks it,
// and why the implementer's tests did not catch it.
// Run with: node --test test/*.test.mjs test/audit/*.test.mjs

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hermeticEnv } from '../loop-helpers.mjs';
import { KIT_SOURCE } from '../audit-text.mjs';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const KIT_DIRS = ['plugins', 'cursor', 'copilot', 'opencode'];
const GEN_SPEC = 'plugins/vibeflow/skills/gen-spec/SKILL.md';
// Step 7 in full, the shared audit's and the other editions', lives in this kit file.
const AUDIT_STEP7 = `${KIT_SOURCE}/audit/sabotage-and-probes.md`;

// A copy of the kit's prose and of the principle test, in a fresh git repository with nothing
// committed (the test lists untracked files too), with `edit` applied to one file. Returns the
// exit status of the principle test on that copy and its output.
function principleTestOn(file, edit) {
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-p5a-probe-'));
  try {
    for (const dir of KIT_DIRS) cpSync(join(ROOT, dir), join(root, dir), { recursive: true });
    mkdirSync(join(root, 'test/fixtures/gate-languages'), { recursive: true });
    cpSync(join(ROOT, 'test/language-agnostic-kit.test.mjs'), join(root, 'test/language-agnostic-kit.test.mjs'));
    cpSync(join(ROOT, 'test/fixtures/gate-languages/matrix.mjs'), join(root, 'test/fixtures/gate-languages/matrix.mjs'));
    // NODE_TEST_CONTEXT, inherited from this test run, would make the child report to a parent
    // that is not listening and exit 0 whatever its tests do.
    const env = hermeticEnv(join(root, 'home'), { NODE_TEST_CONTEXT: undefined });
    mkdirSync(join(root, 'home'));
    const init = spawnSync('git', ['init', '-q'], { cwd: root, env, encoding: 'utf8' });
    assert.equal(init.status, 0, init.stderr);
    const path = join(root, file);
    const before = readFileSync(path, 'utf8');
    const after = edit(before);
    assert.notEqual(after, before, `the planted edit did not change ${file}`);
    writeFileSync(path, after);
    const run = spawnSync(process.execPath, ['--test', 'test/language-agnostic-kit.test.mjs'], { cwd: root, env, encoding: 'utf8' });
    return { status: run.status, output: `${run.stdout}${run.stderr}` };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

// Appends `sentence` after the first sentence of the audit's step 7 that ends with `anchor`.
const after = (anchor, sentence) => (text) => {
  assert.equal(text.split(anchor).length - 1, 1, `anchor "${anchor}" is not unique`);
  return text.replace(anchor, `${anchor} ${sentence}`);
};
const STEP7 = 'Each probe asserts a behavior through the code\'s interface.';
const DOD = 'Functional checks alone are not enough.';

// Contract: the copy itself is sound (the control the todo cases below depend on): the principle
// test passes on the kit as it is, and fails on the spec's mutation (a).
// Regression: a change to the copy helper or to how the principle test lists files (untracked files
// stop being read) would make every case below pass or fail for the wrong reason.
// Why the implementer's tests miss it: they run on the checkout only, never on a planted copy.
test('the principle test passes on a copy of the kit and fails on a planted bare tool name', () => {
  const clean = principleTestOn(GEN_SPEC, (text) => `${text}\n`);
  assert.equal(clean.status, 0, clean.output);
  const planted = principleTestOn(AUDIT_STEP7, after(STEP7, 'Run pytest before the final stage.'));
  assert.notEqual(planted.status, 0, 'a bare "Run pytest" in step 7 passed');
});

// Contract: decision 1 of the feature, a name appears only as an example, labeled as one. A mark
// labels the names it introduces, not every name of its sentence.
// Regression: a sentence that binds a tool ("Write every probe with Jest") gains an example list
// in the same sentence, or sits right before a bold opener that does not end the sentence for the
// reader, and the binding name rides on the list's mark.
// Why the implementer's tests miss it: P1 asks whether the sentence holds a mark anywhere
// (MARK.test(text)), and P2 counts the ecosystems of the whole sentence, so a binding name in one
// ecosystem plus an example list of another passes both.
test('a binding tool name does not ride on an example mark later in its sentence (finding A1)', () => {
  const bound = principleTestOn(AUDIT_STEP7, after(STEP7, 'Write every probe with Jest, and run a mutation tool such as Stryker or mutmut first.'));
  assert.notEqual(bound.status, 0, 'the binding "with Jest" passed on the mark of a later list');
  const joined = principleTestOn(AUDIT_STEP7, after(STEP7, 'Use Jest for every probe. **A mutation tool** (for example Stryker or mutmut) runs first.'));
  assert.notEqual(joined.status, 0, 'the sentence after a bold opener lent its mark to "Use Jest"');
});

// Contract: the runtime exception (exception D of the design) covers the kit's own runtime: the
// command that runs one of the kit's scripts, and the Node.js the scripts need.
// Regression: a skill tells the agent to run the project's tests through node ("Run the project's
// tests with `node --test test/app.test.mjs`") or limits a rule to "Node 18 projects".
// Why the implementer's tests miss it: the excerpt `node [^`]*\.mjs` takes any node command on any
// .mjs file, in any file of the kit, and "Node 18" is taken out wherever it is.
test('the runtime exception does not cover a project command or a rule for Node projects (finding A3)', () => {
  const command = principleTestOn(GEN_SPEC, after(DOD, "Run the project's tests with `node --test test/app.test.mjs`."));
  assert.notEqual(command.status, 0, 'a project test command on node passed as the kit runtime');
  const scope = principleTestOn(GEN_SPEC, after(DOD, 'This applies to Node 18 projects only.'));
  assert.notEqual(scope.status, 0, 'a rule for Node 18 projects passed as the kit runtime');
});

// ---------------------------------------------------------------- re-audit 1 of part 5a
// Cases added by the re-audit of fix 1 (.vibeflow/audits/vibeflow-agnostico-p5a-reaudit-1.md).

// Contract: P1 of part 5a: a sentence that names a term of the vocabulary outside an example fails.
// Fix 1 (C5) reads a term that is also an ordinary English word only where it names a stack; the
// carve-out is for words with an English sense ("Go to", "each node", "Express each", "Swift
// answers"), not for every language name.
// Regression: the list of such words takes in names that mean nothing else in that place, and a
// sentence that binds one of them outside the few contexts the reader knows passes ("Port the probes
// to Rust.", "Assume the project is Java.").
// Why the implementer's tests miss it: the reading case of language-agnostic-kit plants only Go,
// node, Express and Swift; the other twenty words of COMMON have no case (measured on a copy of
// 592ec14: with COMMON reduced to the four words of the spec, the kit and every case still pass,
// and both sentences fail).
test('a language name with no English sense in its place counts outside a stack context (re-audit 1, N2)', () => {
  const port = principleTestOn(AUDIT_STEP7, after(STEP7, 'Port the probes to Rust.'));
  assert.notEqual(port.status, 0, '"Port the probes to Rust." passed the principle test');
  const assume = principleTestOn(AUDIT_STEP7, after(STEP7, 'Assume the project is Java.'));
  assert.notEqual(assume.status, 0, '"Assume the project is Java." passed the principle test');
});

// ---------------------------------------------------------------- re-audit 2 of part 5a
// Case added by the re-audit of fix 2 (.vibeflow/audits/vibeflow-agnostico-p5a-reaudit-2.md).

// Contract: P1 of part 5a with the C5 carve-out of fix 1, both ways at once: a language name with
// no English sense counts wherever it stands, a word with one ("Go to", "each node", "Express each",
// "Swift answers") passes where it is the English word, and a Go that names the language still counts.
// Regression: the common-word list grows again past the words with an English sense (Angular, Ruby,
// Rust back in it), or the stack-context reading widens so that one of the four English sentences
// fails the kit.
// Why the implementer's tests miss it: the reading case of language-agnostic-kit plants no
// "Swift answers" and no name outside the four, and case 9 above plants only Rust and Java; the
// other three sentences of N2 and the four control sentences of the spec had no case (measured on a
// copy of 7dd0bd1 with COMMON back at the twenty-four words of 592ec14: case 9 and this case fail).
test('the N2 sentences fail and the English-word controls pass, on a planted copy of the kit (re-audit 2, N2)', () => {
  for (const sentence of ['Prefer Rust.', 'Probe Angular components only.', 'The probes target Ruby gems.', 'Write the probes in Go.']) {
    const run = principleTestOn(AUDIT_STEP7, after(STEP7, sentence));
    assert.notEqual(run.status, 0, `"${sentence}" passed the principle test`);
  }
  const controls = principleTestOn(AUDIT_STEP7, after(STEP7, ['Go to the next phase.', 'Each node of the dependency graph is a module.',
    'Express each check as a behavior.', 'Swift answers beat slow ones.'].join(' ')));
  assert.equal(controls.status, 0, controls.output);
});
