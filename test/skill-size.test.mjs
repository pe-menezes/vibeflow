// A word ceiling for every skill in every edition, and for every loop kit file
// that a skill reads in place of its own text.
//
// A skill is read whole each time it runs, so its length is a cost paid on
// every call. Each ceiling is the file's word count when it was set, rounded
// up to the next ten, counted the way `wc -w` counts: runs of non-space
// characters, front matter included. The kit files a skill reads in place of
// its own text are the Markdown files of the kit manifest that an edition cites
// by their path in the kit, plus those in a folder named after a workflow
// (`audit/`, `analyze/`, `teach/`).
//
// Every such file needs a ceiling, and a ceiling needs its file: a new skill or
// a new kit reference fails here until it gets one, and a ceiling left behind by
// a removed or renamed file fails too.
//
// When a file goes over, there are three ways out: take another sentence out,
// move to the kit what only one mode or a rare state reads, or raise the ceiling
// here in the same pull request and say there why.
//
// The audit went up by 140 words in 1.32.0, for what lets it stop: the `limit`
// severity, defined by its harm, when the review ends, and one fix round as the
// end of the work. Implement went up by 40, for how many tests to write.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const KIT = 'plugins/vibeflow/skills/implement/loop';

const SKILL_CEILINGS = {
  shared: {
    analyze: 4480,
    audit: 6310,
    discover: 1120,
    'gen-spec': 2910,
    hotfix: 1990,
    implement: 2730,
    'prompt-pack': 1610,
    quick: 1410,
    stats: 920,
    teach: 880,
  },
  cursor: {
    analyze: 4280,
    audit: 6120,
    discover: 1010,
    'gen-spec': 2750,
    hotfix: 1850,
    implement: 2570,
    'prompt-pack': 1490,
    quick: 1260,
    stats: 740,
    teach: 700,
  },
  copilot: {
    analyze: 4270,
    audit: 6110,
    discover: 1000,
    'gen-spec': 2730,
    hotfix: 1810,
    implement: 2540,
    'prompt-pack': 1480,
    quick: 1240,
    stats: 730,
    teach: 690,
  },
};

const KIT_CEILINGS = {
  'analyze/architect-memory.md': 230,
  'analyze/rules.md': 1980,
  'analyze/satellite.md': 550,
  'analyze/scope.md': 490,
  'audit/consolidate-hotfixes.md': 330,
  'audit/reaudit.md': 370,
  'audit/sabotage-and-probes.md': 1600,
  'knowledge-base.md': 480,
  'keep-rules.md': 1480,
  'rule-book.md': 2760,
  'teach/import.md': 2420,
};

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const words = (text) => text.split(/\s+/).filter(Boolean).length;

// Each edition's skill files, found on disk: a skill added to an edition is
// found here whether or not it has a ceiling.
const EDITIONS = {
  shared: { dir: 'plugins/vibeflow/skills', file: (entry) => `${entry}/SKILL.md`, name: (entry) => entry },
  cursor: { dir: 'cursor/skills', file: (entry) => `${entry}/SKILL.md`, name: (entry) => entry.replace(/^vibeflow-/, '') },
  copilot: {
    dir: 'copilot/github/prompts',
    file: (entry) => entry,
    name: (entry) => entry.replace(/^vibeflow-/, '').replace(/\.prompt\.md$/, ''),
  },
};

function skillFiles() {
  const files = [];
  for (const [edition, { dir, file, name }] of Object.entries(EDITIONS)) {
    for (const entry of readdirSync(join(ROOT, dir))) {
      const path = `${dir}/${file(entry)}`;
      if (!existsSync(join(ROOT, path))) continue;
      if (edition === 'copilot' && !entry.endsWith('.prompt.md')) continue;
      files.push({ key: `${edition} ${name(entry)}`, path, text: read(path) });
    }
  }
  return files;
}

// The kit's Markdown files that a skill reads in place of its own text: cited
// by an edition through their path in the kit, or kept in a workflow's folder.
function kitFilesReadByASkill(skills) {
  const listed = JSON.parse(read(`${KIT}/manifest.json`)).files.filter((file) => file.endsWith('.md'));
  const workflows = new Set(skills.map((skill) => skill.key.split(' ')[1]));
  const cited = new Set();
  for (const { text } of skills) {
    for (const [, file] of text.matchAll(/loop\/([A-Za-z0-9_/-]+\.md)/g)) cited.add(file);
  }
  return listed
    .filter((file) => cited.has(file) || (file.includes('/') && workflows.has(file.split('/')[0])))
    .map((file) => ({ key: `kit ${file}`, path: `${KIT}/${file}`, text: read(`${KIT}/${file}`) }));
}

function ceilings() {
  const all = {};
  for (const [edition, table] of Object.entries(SKILL_CEILINGS)) {
    for (const [name, ceiling] of Object.entries(table)) all[`${edition} ${name}`] = ceiling;
  }
  for (const [file, ceiling] of Object.entries(KIT_CEILINGS)) all[`kit ${file}`] = ceiling;
  return all;
}

const WAYS_OUT =
  'take another sentence out, move to the loop kit what only one mode reads, ' +
  'or raise the ceiling in test/skill-size.test.mjs in the same pull request and say why';

// Every problem with the files against the ceilings, one line each.
function ceilingProblems(files, table) {
  const problems = [];
  const found = new Set(files.map((file) => file.key));
  for (const { key, path, text } of files) {
    if (!(key in table)) {
      problems.push(`${path} has no word ceiling: add "${key}" to test/skill-size.test.mjs at its word count rounded up to the next ten`);
      continue;
    }
    const count = words(text);
    if (count > table[key]) problems.push(`${path}: ${count} words, over its ceiling of ${table[key]}; ${WAYS_OUT}`);
  }
  for (const key of Object.keys(table)) {
    if (!found.has(key)) problems.push(`the ceiling "${key}" has no file: remove it from test/skill-size.test.mjs or restore the file`);
  }
  return problems;
}

function repositoryFiles() {
  const skills = skillFiles();
  return [...skills, ...kitFilesReadByASkill(skills)];
}

test('every skill in every edition, and every kit file a skill reads, stays within its word ceiling', () => {
  assert.deepEqual(ceilingProblems(repositoryFiles(), ceilings()), []);
});

test('the ceiling check rejects one word over, a skill with no ceiling and a ceiling with no file', () => {
  const files = repositoryFiles();
  const table = ceilings();
  const audit = files.find((file) => file.key === 'shared audit');
  const atCeiling = 'word '.repeat(table['shared audit']);

  const exact = files.map((file) => (file === audit ? { ...audit, text: atCeiling } : file));
  assert.deepEqual(ceilingProblems(exact, table), [], 'a file at its ceiling passes');

  const over = files.map((file) => (file === audit ? { ...audit, text: `${atCeiling} word` } : file));
  assert.deepEqual(ceilingProblems(over, table), [
    `${audit.path}: ${table['shared audit'] + 1} words, over its ceiling of ${table['shared audit']}; ${WAYS_OUT}`,
  ]);

  const added = [...files, { key: 'cursor review', path: 'cursor/skills/vibeflow-review/SKILL.md', text: 'one two' }];
  assert.deepEqual(ceilingProblems(added, table), [
    'cursor/skills/vibeflow-review/SKILL.md has no word ceiling: add "cursor review" to test/skill-size.test.mjs at its word count rounded up to the next ten',
  ]);

  const kitFile = files.find((file) => file.key === 'kit audit/reaudit.md');
  const removed = files.filter((file) => file !== kitFile);
  assert.deepEqual(ceilingProblems(removed, table), [
    'the ceiling "kit audit/reaudit.md" has no file: remove it from test/skill-size.test.mjs or restore the file',
  ]);
});

test('a kit file counts once an edition cites it by its kit path, and a project file under loop/ does not', () => {
  const skills = skillFiles();
  const keys = (list) => kitFilesReadByASkill(list).map((file) => file.key);
  assert.ok(!keys(skills).includes('kit orchestrator.md'));
  const citing = [...skills, { key: 'shared stats', path: 'x', text: 'read `implement/loop/orchestrator.md` whole' }];
  assert.ok(keys(citing).includes('kit orchestrator.md'));
  const project = [...skills, { key: 'shared stats', path: 'x', text: 'see `.vibeflow/loop/config.md`' }];
  assert.deepEqual(keys(project), keys(skills));
});
