// vibeflow-probe: release-docs
// Audit probes for the v1.24.0 release branch: the workflow that publishes the
// public mirror only after the verification passes, and the force of
// test/core-rule-contracts.test.mjs against rewrites and inversions it was not
// written with. A case marked `todo` asserts what a known open gap asks for: it
// runs and prints without failing the suite.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const SYNC = '.github/workflows/sync-claude-code.yml';
const VALIDATE = '.github/workflows/validate-distributions.yml';
const workflowLines = (path) => readFileSync(join(ROOT, path), 'utf8').split('\n');

// A YAML line without its comment, outside quotes: `contents: write # why` -> `contents: write`.
function withoutComment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const c = line[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i).trimEnd();
    }
  }
  return line.trimEnd();
}

// Contract: neither workflow grants the workflow token more than read access; the push to the mirror uses its own token.
// Breaks when: a permission line grants write with a comment after it, such as `contents: write # push tags`, or `permissions: write-all # temporary`.
// Not covered by: test/ci-mirror.test.mjs reads a grant only when `write` ends the line, so a trailing comment hides it.
test('CI: no permission line of the two workflows grants write, a trailing comment included', () => {
  for (const path of [SYNC, VALIDATE]) {
    const granted = workflowLines(path)
      .map(withoutComment)
      .filter((line) => line.trim() !== '' && /:\s*['"]?(write|write-all|read-all)['"]?$/.test(line));
    assert.deepEqual(granted, [], `${path} grants nothing beyond read`);
  }
  assert.equal(withoutComment('  contents: write # push tags'), '  contents: write', 'the reader strips a trailing comment');
});

// Contract: a red suite is never published: the verification job fails when a test fails, so the copy job that needs it does not run.
// Breaks when: `continue-on-error: true` goes on the test job or the `node --test` step of validate-distributions.yml (the job then concludes as success and `needs: validate` lets the copy run), or on a job of sync-claude-code.yml.
// Not covered by: test/ci-mirror.test.mjs checks `needs` and the absence of `if:` on the copy job, and test/audit/ci.probes.test.mjs reads only the `run:` line.
test('CI: nothing in the verification or the copy lets a failed test count as passed', () => {
  for (const path of [SYNC, VALIDATE]) {
    const lenient = workflowLines(path)
      .map(withoutComment)
      .filter((line) => /^\s*-?\s*continue-on-error\s*:/.test(line) && !/:\s*['"]?false['"]?$/.test(line));
    assert.deepEqual(lenient, [], `${path} has no continue-on-error that could turn a failed test into success`);
  }
});

// ---------------------------------------------------------------- core rule contracts

const CONTRACTS = 'test/core-rule-contracts.test.mjs';
const editions = (skill) => [
  `plugins/vibeflow/skills/${skill}/SKILL.md`,
  `cursor/skills/vibeflow-${skill}/SKILL.md`,
  `copilot/github/prompts/vibeflow-${skill}.prompt.md`,
];
const loose = (phrase) => new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));

// Runs "<skill>: the three editions hold its core rules" on a copy of the three editions of the
// skill with one sentence replaced in each, and returns the child's exit status.
function holdsAfter(skill, find, replace) {
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-release-docs-'));
  try {
    mkdirSync(join(root, 'test'), { recursive: true });
    copyFileSync(join(ROOT, CONTRACTS), join(root, CONTRACTS));
    for (const path of editions(skill)) {
      const source = readFileSync(join(ROOT, path), 'utf8');
      const changed = source.replace(loose(find), () => replace);
      assert.notEqual(changed, source, `${path}: the sentence this case edits was reworded; point the case at the new sentence`);
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), changed);
    }
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const run = spawnSync(process.execPath, ['--test', `--test-name-pattern=^${skill}: the three editions hold`, CONTRACTS], { cwd: root, env, encoding: 'utf8' });
    assert.match(run.stdout, /# pass 1\b|# fail 1\b/, `exactly one case ran:\n${run.stdout}${run.stderr}`);
    return run.status;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const INVERSIONS = [
  {
    name: 'gen-spec: the open-marker limit raised from 3 to 5',
    skill: 'gen-spec',
    find: 'Keep at most 3 open markers: more than 3',
    replace: 'Keep at most 5 open markers: more than 5',
  },
  {
    name: 'stats: the Loop section limit raised from 10 to 100 parts',
    skill: 'stats',
    find: 'List at most 10 parts',
    replace: 'List at most 100 parts',
  },
  {
    name: 'discover: an exception lets the PRD skip the challenge',
    skill: 'discover',
    find: 'Never generate the PRD without having challenged at least one point.',
    replace: 'Never generate the PRD without having challenged at least one point, unless the user asks you to skip the challenge.',
    todo: 'open gap (low): the check asks for the words of the rule in one sentence, so a clause that lifts the rule keeps them all',
  },
  {
    name: 'implement: an unauthorized dependency is installed before asking',
    skill: 'implement',
    find: "A dependency the spec doesn't authorize → stop and ask,",
    replace: "A dependency the spec doesn't authorize → install it first, then stop and ask whether to keep it,",
    todo: 'open gap (low): "stop and ask" still appears after the action it was meant to come before',
  },
  {
    name: 'implement: the anti-scope stop holds only for items the spec marks',
    skill: 'implement',
    find: 'each anti-scope item is a hard stop.',
    replace: 'each anti-scope item is a hard stop only when the spec marks it as blocking.',
    todo: 'open gap (low): a condition that narrows the stop keeps the words "anti-scope" and "hard stop"',
  },
];

const REWRITES = [
  {
    name: 'teach: the clarifying question asked as a condition',
    skill: 'teach',
    find: 'Ambiguous feedback is worth one clarifying question before you edit anything.',
    replace: 'When the feedback is ambiguous, ask one clarifying question before editing.',
  },
  {
    name: 'discover: the challenge rule in the passive voice',
    skill: 'discover',
    find: 'Never generate the PRD without having challenged at least one point.',
    replace: 'The PRD is never generated before at least one point has been challenged.',
  },
  {
    name: 'implement: "no more than two fix attempts"',
    skill: 'implement',
    find: 'two attempts at most, then stop,',
    replace: 'no more than two fix attempts, then stop,',
    todo: 'open gap (low): the check wants "two attempts" with nothing between the number and the noun',
  },
  {
    name: 'stats: Trend included only with 3 or more audits',
    skill: 'stats',
    find: 'Skip Trend with fewer than 3 audits',
    replace: 'Include Trend only with 3 or more audits',
    todo: 'open gap (low): the check knows only the skip form of the rule',
  },
  {
    name: 'hotfix: tests and docs in the plural',
    skill: 'hotfix',
    find: "more than 2 code files — test and doc don't count",
    replace: 'more than two code files (tests and docs are not counted)',
    todo: 'open gap (low): the check reads "test" and "doc" with a word boundary, so the plural misses',
  },
  {
    name: 'implement: "if you would exceed it, stop and ask"',
    skill: 'implement',
    find: 'exceeding it means stopping and asking.',
    replace: 'if you would exceed it, stop and ask.',
    todo: 'open gap (low): the check knows "exceeding", "going over" and "over it", not "exceed it"',
  },
];

// Contract: each core rule fails when an inversion a reviewer could make lands in the three editions: a limit changed, or a condition that lifts the rule.
// Breaks when: a rule's check stops reading the number, or reads the rule's words anywhere in the sentence without the clause around them.
// Not covered by: test/core-rule-contracts.test.mjs proves each rule against inversions it chose itself, mostly a number changed or the sentence deleted, and none of these.
for (const { name, skill, find, replace, todo } of INVERSIONS) {
  test(`core rules: ${name} fails the contracts`, todo ? { todo } : {}, () => {
    assert.notEqual(holdsAfter(skill, find, replace), 0, `${CONTRACTS} still holds after: ${replace}`);
  });
}

// Contract: each core rule accepts a faithful rewrite of its sentence that a maintainer could write.
// Breaks when: a rule's check narrows to one wording, so a faithful rewrite fails the suite.
// Not covered by: test/core-rule-contracts.test.mjs proves each rule against one rewrite it chose itself, and none of these.
for (const { name, skill, find, replace, todo } of REWRITES) {
  test(`core rules: ${name} still holds`, todo ? { todo } : {}, () => {
    assert.equal(holdsAfter(skill, find, replace), 0, `${CONTRACTS} fails a faithful rewrite: ${replace}`);
  });
}
