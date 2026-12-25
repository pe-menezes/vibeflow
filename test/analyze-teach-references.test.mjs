// The analyze and teach SKILL.md files and the loop kit files they read in one
// mode.
//
// What a run without a mode flag needs stays in the SKILL.md; what only
// `teach --from`, `analyze --scope`, `analyze --satellite`, `analyze --rules` or the architect's
// memory needs lives in a kit file. The SKILL.md names it by the edition's full
// kit path, tells the model to read it whole, and says what to do when it is not
// there: a mode stops with the install hint before writing anything, and the
// architect's memory is skipped without a word. Each kit file is in the kit's
// manifest and README, so the installer copies it, and none carries
// `${CLAUDE_SKILL_DIR}`, which only a SKILL.md gets substituted.
//
// Each check runs on the real text and on a broken copy of it, and the broken
// copy has to fail: that is the proof the check holds the rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  EDITIONS,
  KIT_PATHS,
  KIT_SOURCE,
  REFERENCES,
  ROOT,
  reference,
  skill,
} from './analyze-teach-text.mjs';

const fold = (text) => text.replace(/\s+/g, ' ').trim();
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A sentence as a pattern that matches it across line breaks.
const loose = (sentence) => new RegExp(escape(sentence).replace(/ /g, '\\s+'));
const sentences = (text) => fold(text).split(/(?<=[.!?])\s+(?=[A-Z`(*])/);
const EDITION_NAMES = ['shared', 'cursor', 'copilot'];

// The text from one literal to the next occurrence of another; '' when either
// is missing.
function between(text, from, to) {
  const start = text.indexOf(from);
  if (start === -1) return '';
  const end = text.indexOf(to, start + from.length);
  return end === -1 ? '' : text.slice(start, end);
}

// A `## ` section, from its heading to the next `## ` heading or the end.
function section(text, heading) {
  const start = text.indexOf(`\n${heading}`);
  if (start === -1) return '';
  const next = text.indexOf('\n## ', start + heading.length + 1);
  return text.slice(start + 1, next === -1 ? text.length : next);
}

// ------------------------------------------------------------ the kit lists them

function kitListsReference(files, readme, file) {
  return files.includes(file) && readme.includes(`\`${file}\``);
}

test('each file analyze and teach read from the kit is in the kit, its manifest and its README', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, KIT_SOURCE, 'manifest.json'), 'utf8'));
  const readme = readFileSync(join(ROOT, KIT_SOURCE, 'README.md'), 'utf8');
  for (const file of Object.values(REFERENCES)) {
    assert.ok(existsSync(join(ROOT, KIT_SOURCE, file)), `${file} is in the kit`);
    assert.ok(kitListsReference(manifest.files, readme, file), `${file} is in the manifest and the README`);
    const withoutIt = manifest.files.filter((entry) => entry !== file);
    assert.equal(kitListsReference(withoutIt, readme, file), false, `a manifest without ${file} fails`);
    assert.equal(kitListsReference(manifest.files, readme.split(`\`${file}\``).join(''), file), false,
      `a README without ${file} fails`);
  }
});

// ------------------------------------------------------------ the pointers

// The stop says it writes nothing, so a mode without its kit file leaves the
// project as it was.
const MODE_MISSING = 'Without the file, the loop kit is not installed: say so with the install hint and stop, writing nothing.';
const MODE_MISSING_SILENT = 'Without the file, the loop kit is not installed: say so with the install hint and stop.';
const MEMORY_MISSING = 'Without that directory or that file, skip this phase silently.';

// Where each pointer lives in the SKILL.md, the kit file it names, the trigger
// it opens with, and the sentence that says what happens without the file.
const POINTERS = [
  {
    name: 'teach --from',
    workflow: 'teach',
    where: (raw) => section(raw, '## Import from external repo'),
    file: REFERENCES.import,
    trigger: '--from',
    missing: MODE_MISSING,
  },
  {
    name: 'analyze --scope',
    workflow: 'analyze',
    where: (raw) => between(raw, '- `--scope <path>`', '\n- No `.vibeflow/`'),
    file: REFERENCES.scope,
    trigger: '--scope <path>',
    missing: MODE_MISSING,
  },
  {
    name: 'analyze --satellite',
    workflow: 'analyze',
    where: (raw) => between(raw, '- `--satellite <url>`', '\n- `--scope <path>`'),
    file: REFERENCES.satellite,
    trigger: '--satellite <url>',
    missing: MODE_MISSING,
  },
  {
    name: 'analyze --rules',
    workflow: 'analyze',
    where: (raw) => between(raw, '- `--rules [<area>]`', '\n- `--satellite <url>`'),
    file: REFERENCES.rules,
    trigger: '--rules',
    missing: MODE_MISSING,
  },
  {
    name: 'analyze architect memory',
    workflow: 'analyze',
    editions: ['shared'],
    where: (raw) => section(raw, '## Phase 5: Update persistent memory when available'),
    file: REFERENCES.architectMemory,
    missing: MEMORY_MISSING,
  },
];

// Words that write something; a sentence that says "never" is a promise, not
// a write.
const WRITES = /\b(writ|creat|overwrit|remov|delet|clon|upsert|regenerat)\w*/i;

function pointerHolds(raw, edition, pointer) {
  const text = fold(pointer.where(raw));
  if (!text) return `${edition}: ${pointer.name} has no place in the SKILL.md`;
  const path = `${KIT_PATHS[edition]}/${pointer.file}`;
  if (!new RegExp(`read \`${escape(path)}\` whole and follow it`).test(text)) {
    return `${edition}: ${pointer.name} does not say to read \`${path}\` whole and follow it`;
  }
  if (pointer.trigger && !text.includes(`With \`${pointer.trigger}\`, read \`${path}\``)) {
    return `${edition}: ${pointer.name} lost its trigger`;
  }
  if (!text.includes(pointer.missing)) return `${edition}: ${pointer.name} does not say what to do without the file`;
  // Without the file, nothing is written: no sentence before the stop writes.
  const before = text.slice(0, text.indexOf(pointer.missing));
  const writing = sentences(before).find((s) => WRITES.test(s) && !/\bnever\b/i.test(s));
  if (writing) return `${edition}: ${pointer.name} writes before the stop: "${writing}"`;
  return null;
}

test('each edition points at each kit file by its full path, to be read whole, with what to do when it is missing', () => {
  for (const pointer of POINTERS) {
    for (const edition of pointer.editions ?? EDITION_NAMES) {
      const raw = skill(pointer.workflow, edition);
      assert.equal(pointerHolds(raw, edition, pointer), null);
      // Each broken copy changes this pointer's own place, so another
      // pointer's sentence cannot stand in for it.
      const own = pointer.where(raw);
      const broken = (change) => raw.replace(own, change(own));
      const path = `${KIT_PATHS[edition]}/${pointer.file}`;
      const notWhole = broken((text) => text.replace(new RegExp(`${escape(`\`${path}\``)}\\s+whole`, 'g'), `\`${path}\``));
      assert.ok(pointerHolds(notWhole, edition, pointer), `${edition}: dropping "whole" from ${pointer.name} fails`);
      const shortPath = broken((text) => text.split(`\`${path}\``).join(`\`${pointer.file}\``));
      assert.ok(pointerHolds(shortPath, edition, pointer), `${edition}: a path without the kit for ${pointer.name} fails`);
      const noFallback = broken((text) => text.replace(loose(pointer.missing), ''));
      assert.ok(pointerHolds(noFallback, edition, pointer), `${edition}: dropping the missing-file case of ${pointer.name} fails`);
      const writesFirst = broken((text) => text.replace(loose(pointer.missing), `Create \`.vibeflow/x.md\` first. ${pointer.missing}`));
      assert.ok(pointerHolds(writesFirst, edition, pointer), `${edition}: a write before the stop of ${pointer.name} fails`);
      if (pointer.missing === MODE_MISSING) {
        const silentStop = broken((text) => text.replace(loose(MODE_MISSING), MODE_MISSING_SILENT));
        assert.ok(pointerHolds(silentStop, edition, pointer), `${edition}: a stop of ${pointer.name} that does not say it writes nothing fails`);
      }
      if (pointer.trigger) {
        const noTrigger = broken((text) => text.split(`With \`${pointer.trigger}\`, read`).join('Then read'));
        assert.ok(pointerHolds(noTrigger, edition, pointer), `${edition}: dropping the trigger of ${pointer.name} fails`);
      }
    }
  }
});

// Cursor and Copilot have no architect memory directory: their Phase 5 is the
// Pattern Docs Available update, and they name no memory file.
test('only the shared analyze reads the architect memory file', () => {
  const names = (raw) => raw.includes(REFERENCES.architectMemory);
  for (const edition of ['cursor', 'copilot']) {
    const raw = skill('analyze', edition);
    assert.equal(names(raw), false, `${edition}: names the architect memory file`);
    assert.equal(names(`${raw}\nRead \`x/${REFERENCES.architectMemory}\`.`), true, `${edition}: naming it fails`);
  }
});

// ------------------------------------------------------------ the install hint

const RELATIVE = '(in OpenCode, Codex and Hermes, the same path relative to the directory of this SKILL.md)';
const HINTS = {
  shared: 'updating the Vibeflow plugin installs it, and where this SKILL.md sits in `.opencode/skills/`, `npx setup-vibeflow@latest --opencode --force` (setup-vibeflow 0.18.0 or newer) installs it',
  cursor: '`npx setup-vibeflow@latest --cursor --force` (setup-vibeflow 0.17.0 or newer) installs it',
  copilot: '`npx setup-vibeflow@latest --copilot --force` (setup-vibeflow 0.17.0 or newer) installs it',
};

// Claude Code before 2.1.69 leaves the variable in the path, and the fix there
// is a newer Claude Code, not a plugin update. The file editions use fixed
// paths and never name the variable.
const SKILL_VARIABLE = '${CLAUDE_SKILL_DIR}';
const OLD_CLAUDE_CODE = 'In Claude Code, a path that still shows `${CLAUDE_SKILL_DIR}` means a version older than 2.1.69, and the install hint is to update Claude Code, not the plugin.';

function hintProblems(raw, edition) {
  const text = fold(raw);
  const kitParagraph = fold(between(raw, 'The loop kit lives at', '\n\n'));
  const problems = [];
  if (!text.includes(`The loop kit lives at \`${KIT_PATHS[edition]}/\``)) problems.push('no kit location');
  if (text.split(HINTS[edition]).length !== 2) problems.push('the install hint is not there once');
  if (edition === 'shared' && text.split(RELATIVE).length !== 2) problems.push('the relative path is not said once');
  if (edition !== 'shared' && text.includes(RELATIVE)) problems.push('a file edition speaks of the shared path');
  if (edition === 'shared' && kitParagraph.split(OLD_CLAUDE_CODE).length !== 2) {
    problems.push('the kit paragraph does not say once that an unsubstituted variable means updating Claude Code');
  }
  if (edition !== 'shared' && text.includes(SKILL_VARIABLE)) problems.push('a file edition names the SKILL.md variable');
  return problems;
}

test('analyze and teach say where the kit lives and how to install it, once, in each edition', () => {
  for (const workflow of ['analyze', 'teach']) {
    for (const edition of EDITION_NAMES) {
      const raw = skill(workflow, edition);
      const label = `${edition}/${workflow}`;
      assert.deepEqual(hintProblems(raw, edition), [], label);
      assert.ok(hintProblems(raw.replace(loose(HINTS[edition]), ''), edition).length, `${label}: no hint fails`);
      assert.ok(hintProblems(`${raw}\n${HINTS[edition]}\n`, edition).length, `${label}: the hint twice fails`);
      assert.ok(hintProblems(raw.split(`\`${KIT_PATHS[edition]}/\``).join('`loop/`'), edition).length,
        `${label}: a kit location without the full path fails`);
      if (edition === 'shared') {
        assert.ok(hintProblems(raw.replace(loose(RELATIVE), ''), edition).length, `${label}: no relative path fails`);
        const old = loose(OLD_CLAUDE_CODE);
        assert.ok(hintProblems(raw.replace(old, ''), edition).length, `${label}: no old Claude Code case fails`);
        assert.ok(hintProblems(raw.replace(old, OLD_CLAUDE_CODE.replace('update Claude Code, not the plugin', 'update the plugin')), edition).length,
          `${label}: an old Claude Code case that says to update the plugin fails`);
        assert.ok(hintProblems(raw.replace(old, OLD_CLAUDE_CODE.replace('In Claude Code, a path', 'A path')), edition).length,
          `${label}: an old Claude Code case that does not name Claude Code fails`);
        const elsewhere = raw.replace(old, '').replace('\n## ', `\n${OLD_CLAUDE_CODE}\n\n## `);
        assert.ok(hintProblems(elsewhere, edition).length, `${label}: the old Claude Code case outside the kit paragraph fails`);
      } else {
        assert.ok(hintProblems(`${raw}\n${OLD_CLAUDE_CODE}\n`, edition).length, `${label}: a file edition naming the variable fails`);
      }
    }
  }
});

// ------------------------------------------------------------ inside the kit files

// The names of the other workflows in one edition's form. A name that goes on
// with a hyphen is something else, such as the temp folder `vibeflow-teach-<n>`.
const EDITION_NAME = /\bvibeflow-(?:analyze|teach|gen-spec|prompt-pack|implement|audit|quick|hotfix|discover|stats)\b(?!-)|\/vibeflow:/;

function kitFileProblems(file, text) {
  const problems = [];
  if (!text) return [`${file} is not in the kit`];
  if (text.includes(SKILL_VARIABLE)) problems.push(`${file} carries ${SKILL_VARIABLE}`);
  if (EDITION_NAME.test(text)) problems.push(`${file} names a workflow in one edition's form`);
  if (!/^# .+\n\nRead by the (?:analyze|teach) workflow /.test(text)) problems.push(`${file} does not open with who reads it`);
  return problems;
}

test('each kit file analyze and teach read opens with who reads it, without the SKILL.md variable or an edition name', () => {
  for (const [key, file] of Object.entries(REFERENCES)) {
    const text = reference(key);
    assert.deepEqual(kitFileProblems(file, text), []);
    assert.ok(kitFileProblems(file, `${text}\nRead \`${SKILL_VARIABLE}/../implement/loop/x.md\`.\n`).length,
      `${file}: the variable fails`);
    assert.ok(kitFileProblems(file, `${text}\nRun the vibeflow-gen-spec skill.\n`).length, `${file}: an edition name fails`);
    assert.ok(kitFileProblems(file, text.replace(/\n\nRead by the /, '\n\nUsed by the ')).length,
      `${file}: no opening fails`);
  }
});

// ------------------------------------------------------------ the run without a mode flag

// A run without a mode flag reads the SKILL.md alone, so what it does has to be
// there, and not only in a kit file a mode reads.
const ANALYZE_OWN = [
  ['the phases in order', (raw) => ['## Phase 0: Detect mode', '## Phase 1: Discovery', '## Phase 1.5: Rules integration',
    '## Phase 2: Convention mining', '## Phase 3: Pattern deep dive', '## Phase 3.5: Review and enrich', '## Phase 4: Compile',
    '## Phase 5:', '## Disk check against the index', '## After saving, report to the user:']
    .map((h) => raw.indexOf(`\n${h}`)).every((at, i, all) => at !== -1 && (i === 0 || at > all[i - 1]))],
  ['the .gitignore it writes', (raw) => raw.includes('# Vibeflow: the knowledge base is versioned; the papers of one feature are not.')],
  ['the incremental mode', (raw) => fold(raw).includes('**Incremental mode.** Read `Analyzed: <date>` from `index.md`')],
  ['the stop when nothing changed', (raw) => fold(raw).includes('Nothing changed and the block is not due → report "No changes detected since <date>. .vibeflow/ is up to date." and stop.')],
  ['the rule that keeps imported docs out of the legacy rewrite', (raw) =>
    fold(raw).includes('That rule is for local docs: a doc in `patterns/external-*/` has no markers by design and stays as it is.')],
  ['the rule on imported sources', (raw) => /\*\*Imported sources\.\*\* Every mode that writes/.test(fold(raw))],
  ['the pattern doc template', (raw) => raw.includes('# Pattern: <Name>\n\n<!-- vibeflow:auto:start -->')],
  ['the index.md template', (raw) => raw.includes('<!-- vibeflow:patterns:start -->') && raw.includes('## Pitfalls\n')],
  ['the Tests bullet', (raw) => fold(raw).includes('Record both commands without running them.')],
  ['the disk check', (raw) => fold(section(raw, '## Disk check against the index')).includes('never with Glob or Grep')],
];

const TEACH_OWN = [
  ['the rule on markers', (raw) => fold(section(raw, '## The one rule that governs every edit')).includes('**outside** the `<!-- vibeflow:auto:start/end -->` markers')],
  ['the stop without a base', (raw) => fold(section(raw, '## Before starting')).includes('Run') && fold(raw).includes('first to create the knowledge base.')],
  ['the four categories', (raw) => ['### (a) An existing pattern doc is wrong or outdated', '### (b) A new convention',
    '### (c) An architectural decision', '### (d) A pattern with no doc yet'].every((h) => raw.includes(`\n${h}\n`))],
  ['the report', (raw) => section(raw, '## After updating').includes('Report which category you identified')],
  ['an imported doc on the same subject is no collision', (raw) =>
    fold(section(raw, '## Classify the feedback')).includes('An imported document in `patterns/external-*/` on the same subject is not a collision')],
  ['the import never deletes a local pattern nor writes to conventions.md', (raw) =>
    fold(section(raw, '## Import from external repo')).includes('The import never deletes a local pattern and never writes to `.vibeflow/conventions.md`')],
];

function ownProblems(raw, checks) {
  return checks.filter(([, holds]) => !holds(raw)).map(([name]) => name);
}

// The SKILL.md with one of its parts moved out, the way a cut that sends a
// common rule to the kit would leave it.
function withoutPart(raw, part) {
  const at = raw.indexOf(part);
  assert.ok(at !== -1, `the part to move is in the text: ${part.slice(0, 60)}`);
  return raw.slice(0, at) + raw.slice(at + part.length);
}

// On a host with an architect memory directory, Phase 5 runs in a plain run,
// so its guards are in the SKILL.md too: only the MEMORY.md template is in the
// kit file.
const MEMORY_GUARD = 'Never create `MEMORY.md` at the project root or guess a memory path.';

test('analyze without a mode flag finds in its own SKILL.md all it does', () => {
  for (const edition of EDITION_NAMES) {
    const raw = skill('analyze', edition);
    assert.deepEqual(ownProblems(raw, ANALYZE_OWN), [], `${edition}/analyze`);
    if (edition === 'shared') {
      const phase5 = fold(section(raw, '## Phase 5: Update persistent memory when available'));
      assert.ok(phase5.includes(MEMORY_GUARD), 'shared/analyze: the Phase 5 guard is in the SKILL.md');
      assert.ok(!fold(section(raw.replace(loose(MEMORY_GUARD), ''), '## Phase 5: Update persistent memory when available')).includes(MEMORY_GUARD),
        'shared/analyze: the guard left only in the kit file fails');
    }
    for (const part of [section(raw, '## Phase 3: Pattern deep dive'), section(raw, '## Disk check against the index'),
      raw.slice(raw.indexOf('**Incremental mode.**'), raw.indexOf('\n\n', raw.indexOf('**Incremental mode.**'))),
      raw.slice(raw.indexOf('```gitignore'), raw.indexOf('```\n', raw.indexOf('```gitignore') + 3) + 4),
      fold(raw).includes('**Imported sources.**') ? raw.slice(raw.indexOf('**Imported sources.**'), raw.indexOf('\n\n', raw.indexOf('**Imported sources.**'))) : 'x']) {
      assert.ok(ownProblems(withoutPart(raw, part), ANALYZE_OWN).length, `${edition}/analyze: moving "${part.slice(0, 40)}" out fails`);
    }
  }
});

test('teach without --from finds in its own SKILL.md all it does', () => {
  for (const edition of EDITION_NAMES) {
    const raw = skill('teach', edition);
    assert.deepEqual(ownProblems(raw, TEACH_OWN), [], `${edition}/teach`);
    for (const part of [section(raw, '## Classify the feedback'), section(raw, '## The one rule that governs every edit'),
      section(raw, '## After updating'), section(raw, '### (d) A pattern with no doc yet')]) {
      assert.ok(ownProblems(withoutPart(raw, part), TEACH_OWN).length, `${edition}/teach: moving "${part.slice(0, 40)}" out fails`);
    }
    const promise = 'The import never deletes a local pattern';
    assert.ok(ownProblems(raw.replace(loose(promise), 'The import may delete a local pattern'), TEACH_OWN).length,
      `${edition}/teach: the import promise left only in the kit file fails`);
  }
});
