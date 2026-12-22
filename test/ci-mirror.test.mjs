// Contracts of the workflow that publishes the plugin to the public mirror
// pe-menezes/vibeflow-claude (.github/workflows/sync-claude-code.yml): the copy
// runs only after the same verification a pull request runs
// (.github/workflows/validate-distributions.yml) passed on the same commit, two
// copies never run at the same time, and the mirror's token exists only in the
// copy job. Each test states, as comments, the change that breaks it.
//
// The suite has no dependencies, so the workflows are read by indentation: a
// key's block is the lines indented deeper than the key, up to the next line at
// the key's indentation or shallower. Comments and blank lines are ignored.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SYNC = '.github/workflows/sync-claude-code.yml';
const VALIDATE = '.github/workflows/validate-distributions.yml';
const MIRROR_SECRET = 'VIBEFLOW_CLAUDE_PAT';

const indentOf = (line) => line.match(/^ */)[0].length;
const meaningful = (line) => line.trim() !== '' && !line.trim().startsWith('#');

function readLines(path) {
  return readFileSync(join(ROOT, path), 'utf8').split('\n');
}

// The direct children of a block, as a Map from key to its own lines (the key
// line first). Sequence items (`- ...`) are not keys and are skipped.
function children(lines) {
  const body = lines.filter(meaningful);
  const out = new Map();
  if (body.length === 0) return out;
  const level = Math.min(...body.map(indentOf));
  let current = null;
  for (const line of body) {
    const indent = indentOf(line);
    if (indent === level) {
      const match = line.slice(indent).match(/^(['"]?)([^'":\s][^'":]*)\1:(\s|$)/);
      current = match && !line.slice(indent).startsWith('- ') ? match[2] : null;
      if (current !== null) out.set(current, [line]);
    } else if (current !== null) {
      out.get(current).push(line);
    }
  }
  return out;
}

// The lines under a key path, without the key line itself; undefined when absent.
function section(lines, ...path) {
  let block = lines;
  for (const key of path) {
    const found = children(block).get(key);
    if (!found) return undefined;
    block = found.slice(1);
  }
  return block;
}

// The value written on the key's own line (`needs: validate` -> 'validate').
function inlineValue(lines, ...path) {
  const parent = path.length > 1 ? section(lines, ...path.slice(0, -1)) : lines;
  if (!parent) return undefined;
  const found = children(parent).get(path.at(-1));
  if (!found) return undefined;
  return found[0].replace(/^\s*['"]?[^:]+['"]?:\s*/, '').replace(/\s+#.*$/, '').trim();
}

// A list written as a flow sequence on the key's line, as block items, or as a scalar.
function listValue(lines, ...path) {
  const inline = inlineValue(lines, ...path);
  if (inline === undefined) return undefined;
  if (inline.startsWith('[')) return inline.slice(1, -1).split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
  if (inline !== '') return [inline.replace(/^['"]|['"]$/g, '')];
  return section(lines, ...path).filter(meaningful).map((l) => l.trim().replace(/^-\s*/, '').replace(/^['"]|['"]$/g, ''));
}

const jobs = (lines) => children(section(lines, 'jobs') ?? []);
const VALIDATE_REF = `./${VALIDATE}`;

function validationJobName(lines) {
  return [...jobs(lines)]
    .filter(([, block]) => (inlineValue(block.slice(1), 'uses') ?? '').replace(/^['"]|['"]$/g, '') === VALIDATE_REF)
    .map(([name]) => name);
}

function copyJobNames(lines) {
  return [...jobs(lines)].filter(([, block]) => block.some((l) => l.includes(MIRROR_SECRET))).map(([name]) => name);
}

// Contract: the verification is a workflow other workflows can call, and it still runs on pull requests and on pushes to main.
// Breaks when: `workflow_call:` leaves the `on:` block of validate-distributions.yml, or the `pull_request` / `push: branches: [main]` triggers change.
test('the verification workflow can be called by another workflow and keeps its own triggers', () => {
  const lines = readLines(VALIDATE);
  const on = children(section(lines, 'on') ?? []);
  assert.ok(on.has('workflow_call'), `${VALIDATE} declares on.workflow_call`);
  assert.ok(on.has('pull_request'), `${VALIDATE} still runs on pull_request`);
  assert.deepEqual(listValue(lines, 'on', 'push', 'branches'), ['main'], `${VALIDATE} still runs on push to main`);
});

// Contract: the copy job starts only after the verification passed on the same run, so a red main is never published.
// Breaks when: `needs: validate` leaves the copy job, the validation job stops calling validate-distributions.yml through `uses:`, or the validation job is renamed without updating `needs`.
test('the copy job depends on a job that calls the verification workflow', () => {
  const lines = readLines(SYNC);
  const validation = validationJobName(lines);
  assert.equal(validation.length, 1, `${SYNC} has exactly one job with uses: ${VALIDATE_REF}`);
  const copies = copyJobNames(lines);
  assert.equal(copies.length, 1, `${SYNC} has exactly one job that uses the mirror token`);
  const copyBlock = section(lines, 'jobs', copies[0]);
  const needs = listValue(copyBlock, 'needs') ?? [];
  assert.ok(needs.includes(validation[0]), `job ${copies[0]} needs ${validation[0]} (needs: ${JSON.stringify(needs)})`);
  assert.equal(section(copyBlock, 'if'), undefined, `job ${copies[0]} has no if: that could run it after a failed verification`);
});

// Contract: the mirror token lives only in the copy job: not in a workflow-level env, not in the validation job, not passed to the called workflow.
// Breaks when: the token moves to a top-level `env:`, the validation job gets `secrets: inherit` or `secrets: { ... }`, or a second job reads it.
test('the mirror token exists only in the copy job', () => {
  const lines = readLines(SYNC);
  const copies = copyJobNames(lines);
  assert.deepEqual(copies.length, 1, `exactly one job reads ${MIRROR_SECRET}`);
  const copyBlock = new Set(section(lines, 'jobs', copies[0]));
  const outside = lines.filter((l) => meaningful(l) && l.includes('secrets.') && !copyBlock.has(l));
  assert.deepEqual(outside, [], 'no secret is read outside the copy job');
  for (const [name, block] of jobs(lines)) {
    if (name === copies[0]) continue;
    assert.equal(section(block.slice(1), 'secrets'), undefined, `job ${name} passes no secrets to the called workflow`);
  }
});

// Contract: the mirror is still published only for pushes to main that touch what the mirror carries.
// Breaks when: a path leaves `on.push.paths`, the branch filter changes, or a second trigger (workflow_dispatch, schedule) is added.
test('the copy keeps its trigger: push to main on the same paths', () => {
  const lines = readLines(SYNC);
  assert.deepEqual([...children(section(lines, 'on') ?? []).keys()], ['push'], `${SYNC} runs only on push`);
  assert.deepEqual(listValue(lines, 'on', 'push', 'branches'), ['main']);
  assert.deepEqual(listValue(lines, 'on', 'push', 'paths'), [
    '.claude-plugin/marketplace.json',
    'plugins/vibeflow/**',
    'CHANGELOG.md',
    'LICENSE',
    '.github/workflows/sync-claude-code.yml',
  ]);
});

// Contract: two copies never run at the same time, and a copy already running is never cancelled halfway through its push.
// Breaks when: the top-level `concurrency:` block is removed, its `group` stops being a fixed name (a per-ref or per-sha group lets two runs overlap), or `cancel-in-progress` becomes true.
test('two copies never run at the same time and a running copy is not cancelled', () => {
  const lines = readLines(SYNC);
  const group = inlineValue(lines, 'concurrency', 'group');
  assert.ok(group, `${SYNC} declares a top-level concurrency.group`);
  assert.doesNotMatch(group, /\$\{\{/, 'the concurrency group is one fixed name for every run');
  assert.equal(inlineValue(lines, 'concurrency', 'cancel-in-progress'), 'false');
});

// Contract: each workflow declares its permissions, and they are at most read access to contents (the push to the mirror uses its own token).
// Breaks when: a top-level `permissions:` is removed, or any `permissions:` grants `write` or `write-all`.
test('both workflows declare read-only permissions', () => {
  for (const path of [SYNC, VALIDATE]) {
    const lines = readLines(path);
    assert.ok(children(lines).has('permissions'), `${path} declares top-level permissions`);
    const broad = lines.filter((l) => meaningful(l) && /:\s*['"]?(write|write-all|read-all)['"]?\s*$/.test(l));
    assert.deepEqual(broad, [], `${path} grants nothing beyond read`);
  }
});
