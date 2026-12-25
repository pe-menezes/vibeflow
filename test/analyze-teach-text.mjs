// Where each part of the analyze and teach workflows lives, for the tests that
// read them.
//
// Each SKILL.md (or prompt) carries what a run without a mode flag reads. What
// only one mode or one host needs lives in the loop kit, in a file the SKILL.md
// tells the model to read whole when that mode comes up:
//
//   analyze/scope.md            analyze `--scope <path>`
//   analyze/satellite.md        analyze `--satellite <url>`
//   analyze/rules.md            analyze `--rules [<area>]`
//   analyze/architect-memory.md analyze Phase 5, when the host exposes an
//                               architect memory directory (the shared skill
//                               only: Cursor and Copilot have no such memory)
//   teach/import.md             teach `--from <url|path>`
//
// The kit has one source in this repository; each edition names it by its own
// installed path.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KIT_SOURCE, ROOT } from './audit-text.mjs';

export { KIT_SOURCE, ROOT };

export const KIT_PATHS = {
  shared: '${CLAUDE_SKILL_DIR}/../implement/loop',
  cursor: '.cursor/skills/vibeflow-implement/loop',
  copilot: '.github/vibeflow/loop',
};

export const EDITIONS = {
  analyze: {
    shared: 'plugins/vibeflow/skills/analyze/SKILL.md',
    cursor: 'cursor/skills/vibeflow-analyze/SKILL.md',
    copilot: 'copilot/github/prompts/vibeflow-analyze.prompt.md',
  },
  teach: {
    shared: 'plugins/vibeflow/skills/teach/SKILL.md',
    cursor: 'cursor/skills/vibeflow-teach/SKILL.md',
    copilot: 'copilot/github/prompts/vibeflow-teach.prompt.md',
  },
};

export const REFERENCES = {
  scope: 'analyze/scope.md',
  satellite: 'analyze/satellite.md',
  rules: 'analyze/rules.md',
  architectMemory: 'analyze/architect-memory.md',
  import: 'teach/import.md',
};

// The references each edition of a workflow reads, in the order it reads them.
export function referencesOf(workflow, edition) {
  if (workflow === 'teach') return ['import'];
  return edition === 'shared' ? ['rules', 'satellite', 'scope', 'architectMemory'] : ['rules', 'satellite', 'scope'];
}

const readRepo = (path) => readFileSync(join(ROOT, path), 'utf8');

function pathOf(workflow, edition) {
  const path = EDITIONS[workflow]?.[edition];
  if (!path) throw new Error(`unknown edition: ${workflow}/${edition}`);
  return path;
}

// The SKILL.md (or prompt) of an edition, as it is on disk.
export function skill(workflow, edition) {
  return readRepo(pathOf(workflow, edition));
}

// A reference as it is in the kit; '' when the kit does not have it, so a check
// that looks for a rule there fails on the rule.
export function reference(key) {
  const file = REFERENCES[key];
  if (!file) throw new Error(`unknown reference: ${key}`);
  const path = join(KIT_SOURCE, file);
  return existsSync(join(ROOT, path)) ? readRepo(path) : '';
}

export const scopeMode = () => reference('scope');
export const satelliteMode = () => reference('satellite');
export const rulesMode = () => reference('rules');
export const architectMemory = () => reference('architectMemory');
export const teachImport = () => reference('import');

// The SKILL.md followed by every kit file this edition points at: all the text
// a run in any mode can read. A check that a sentence never says something,
// anywhere the model reads it, uses this. A check of what a run without a mode
// flag does reads `skill()` alone.
export function asRead(workflow, edition) {
  return [skill(workflow, edition), ...referencesOf(workflow, edition).map(reference)].join('\n\n');
}

// `asRead` for an edition named by the path of its SKILL.md or prompt; the file
// itself for any other path.
export function asReadAt(path) {
  for (const [workflow, editions] of Object.entries(EDITIONS)) {
    for (const [edition, own] of Object.entries(editions)) {
      if (own === path) return asRead(workflow, edition);
    }
  }
  return readRepo(path);
}
