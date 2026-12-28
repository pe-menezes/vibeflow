// The example lists in the skills and the loop kit state a behavior for any
// stack: the editions of a workflow say the same thing in each example list,
// found by the words around the list, never by the list itself.
// No assertion names a language: the list's content is the editions' to agree
// on, and a test that spelled it would pin today's sentence.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUDIT_EDITIONS, auditAsRead } from './audit-text.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
// An audit edition is read with the kit files it points at, where steps 6 and 7
// live in full; any other file as it is.
const AUDIT_BY_PATH = Object.fromEntries(Object.entries(AUDIT_EDITIONS).map(([name, { path }]) => [path, name]));
const read = (path) => (AUDIT_BY_PATH[path] ? auditAsRead(AUDIT_BY_PATH[path]) : readFileSync(join(ROOT, path), 'utf8'));
const normal = (text) => text.replace(/\s+/g, ' ').trim();

const EDITIONS = {
  audit: [
    'plugins/vibeflow/skills/audit/SKILL.md',
    'cursor/skills/vibeflow-audit/SKILL.md',
    'copilot/github/prompts/vibeflow-audit.prompt.md',
  ],
  implement: [
    'plugins/vibeflow/skills/implement/SKILL.md',
    'cursor/skills/vibeflow-implement/SKILL.md',
    'copilot/github/prompts/vibeflow-implement.prompt.md',
  ],
  genSpec: [
    'plugins/vibeflow/skills/gen-spec/SKILL.md',
    'cursor/skills/vibeflow-gen-spec/SKILL.md',
    'copilot/github/prompts/vibeflow-gen-spec.prompt.md',
  ],
  analyze: [
    'plugins/vibeflow/skills/analyze/SKILL.md',
    'cursor/skills/vibeflow-analyze/SKILL.md',
    'copilot/github/prompts/vibeflow-analyze.prompt.md',
  ],
};
const PRINCIPLES = 'plugins/vibeflow/skills/implement/loop/principles.md';

// Returns the normalized text that follows `start` exactly once in `content`:
// the balanced parenthesis right after it, or everything up to `end`.
function listAfter(content, start, end, where) {
  const text = normal(content);
  const at = text.indexOf(start);
  assert.notEqual(at, -1, `${where}: anchor "${start}" not found`);
  assert.equal(text.indexOf(start, at + 1), -1, `${where}: anchor "${start}" found more than once`);
  const rest = text.slice(at + start.length).trimStart();
  if (end !== undefined) {
    const stop = rest.indexOf(end);
    assert.notEqual(stop, -1, `${where}: end anchor "${end}" not found after "${start}"`);
    return rest.slice(0, stop).trim();
  }
  assert.equal(rest[0], '(', `${where}: no parenthesized list right after "${start}"`);
  let depth = 0;
  for (let i = 0; i < rest.length; i += 1) {
    if (rest[i] === '(') depth += 1;
    if (rest[i] === ')') depth -= 1;
    if (depth === 0) return rest.slice(0, i + 1);
  }
  assert.fail(`${where}: unbalanced parenthesis after "${start}"`);
}

// ------------------------------------------------ the editions agree on each list

// Each list: where it lives, the words before it, and, when it is not a
// parenthesis, the words after it. Lists the loop kit holds once
// (`principles.md`) join the workflow lists they repeat.
const LISTS = [
  { id: 'B1 test runner manifest', files: [...EDITIONS.audit, ...EDITIONS.implement],
    start: "detect the project's runner from the stack" },
  { id: 'B2 mutation tool', files: [...EDITIONS.audit, PRINCIPLES], start: 'a mutation tool' },
  { id: 'B4 property-testing library', files: [...EDITIONS.genSpec, PRINCIPLES], start: 'a property-testing library' },
  { id: 'B5a craftsmanship gate', files: EDITIONS.genSpec,
    start: 'must be a craftsmanship gate', end: 'Functional checks alone are not enough.' },
  { id: 'B5b typing', files: EDITIONS.analyze, start: 'state management, typing' },
  { id: 'B5c stack pitfalls', files: EDITIONS.analyze, start: 'the known pitfalls of the detected stack' },
  { id: "B5d Don'ts format", files: EDITIONS.analyze,
    start: 'Format is a bullet list of concrete prohibitions with a brief rationale', end: "## Don'ts" },
  { id: 'B6 file prefix', files: EDITIONS.analyze, start: 'by file prefix' },
  { id: 'B7 measuring command', files: [PRINCIPLES], start: 'the time and the command that measured it' },
  { id: 'B8 domain classification', files: EDITIONS.analyze, start: 'Classify the project as', end: '**library**' },
  { id: 'B9 incremental filter', files: EDITIONS.analyze,
    start: "Filter out tests, docs, and config that doesn't affect source structure" },
];

test('the editions say the same thing in each example list', () => {
  for (const { id, files, start, end } of LISTS) {
    const [first, ...others] = files;
    const reference = listAfter(read(first), start, end, `${id} in ${first}`);
    assert.ok(reference.length > 0, `${id}: empty list in ${first}`);
    for (const path of others) {
      assert.equal(listAfter(read(path), start, end, `${id} in ${path}`), reference,
        `${id}: ${path} differs from ${first}`);
    }
  }
});
