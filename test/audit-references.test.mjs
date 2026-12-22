// The audit's SKILL.md and the files of the loop kit it reads in one mode or state.
//
// What every audit needs stays in the SKILL.md; what only a mode or a rare state
// needs lives in a kit file, and the SKILL.md names it by the edition's full kit
// path, tells the model to read it whole, and says what to do when it is not
// there. Five places do that: the knowledge base not at the root, a sabotage a
// dead attempt left in progress, `--consolidate-hotfixes`, `--reaudit` and the
// sabotage and probes of a loop part or `--probes`. Each kit file is listed in
// the kit's manifest and README, so the installer copies it; none carries
// `${CLAUDE_SKILL_DIR}`, which only a SKILL.md gets substituted, and every
// script it names exists. A standalone audit without `--probes` finds what it
// records in steps 6 and 7 in the SKILL.md itself. The verdict table and steps 1
// to 5 of the shared SKILL.md end before character 20,000, inside what a host
// hands back of a skill after compacting a conversation.
//
// Each check runs on the real text and on a broken copy of it, and the broken
// copy has to fail: that is the proof the check holds the rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AUDIT_EDITIONS,
  AUDIT_REFERENCES,
  KIT_SOURCE,
  ROOT,
  auditSkill,
  referenceSource,
  section,
  skillStep,
  stepIn,
} from './audit-text.mjs';

const fold = (text) => text.replace(/\s+/g, ' ').trim();
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A sentence as a pattern that matches it across line breaks.
const loose = (sentence) => new RegExp(escape(sentence).replace(/ /g, '\\s+'));
const EDITION_NAMES = Object.keys(AUDIT_EDITIONS);

const COMPACTION_LIMIT = 20000;

// ------------------------------------------------------------ the kit lists them

function kitListsReference(files, readme, file) {
  return files.includes(file) && readme.includes(`\`${file}\``);
}

test('each file the audit reads from the kit is in the kit, its manifest and its README', () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, KIT_SOURCE, 'manifest.json'), 'utf8'));
  const readme = readFileSync(join(ROOT, KIT_SOURCE, 'README.md'), 'utf8');
  for (const file of Object.values(AUDIT_REFERENCES)) {
    assert.ok(existsSync(join(ROOT, KIT_SOURCE, file)), `${file} is in the kit`);
    assert.ok(kitListsReference(manifest.files, readme, file), `${file} is in the manifest and the README`);
    const withoutIt = manifest.files.filter((entry) => entry !== file);
    assert.equal(kitListsReference(withoutIt, readme, file), false, `a manifest without ${file} fails`);
    assert.equal(kitListsReference(manifest.files, readme.split(`\`${file}\``).join(''), file), false,
      `a README without ${file} fails`);
  }
});

// ------------------------------------------------------------ the five pointers

// Where each pointer lives in the SKILL.md, the kit file it names, and the
// sentence that says what happens when the file is not there.
const POINTERS = [
  {
    name: 'knowledge base not at the root',
    where: (raw) => section(raw, '## Knowledge base'),
    file: 'knowledge-base.md',
    missing: 'without that file, the state is `none`.',
  },
  {
    name: 'a sabotage a dead attempt left in progress',
    where: (raw) => fold(section(raw, '## Steps').split('\n1. ')[0]).split('When a report that a dead attempt left')[1] ?? '',
    file: 'audit/sabotage-and-probes.md',
    missing: 'without that file, stop and tell the user which file the report records as sabotaged and which change to undo.',
  },
  {
    name: '--consolidate-hotfixes',
    where: (raw) => {
      const opening = fold(section(raw, '## Steps').split('\n1. ')[0]);
      return opening.slice(0, opening.indexOf('Nothing that runs'));
    },
    file: 'audit/consolidate-hotfixes.md',
    missing: 'Without the file, the kit is not installed: say so with the install hint and stop.',
    trigger: '--consolidate-hotfixes',
  },
  {
    name: '--reaudit',
    where: (raw) => {
      const opening = fold(section(raw, '## Steps').split('\n1. ')[0]);
      return opening.slice(opening.indexOf('With `--reaudit'), opening.indexOf('Nothing that runs'));
    },
    file: 'audit/reaudit.md',
    missing: 'Without the file, the kit is not installed: say so with the install hint and stop.',
    trigger: '--reaudit <round-commit>',
  },
  {
    name: 'sabotage and probes of a loop part or --probes',
    where: (raw) => stepIn(raw, 6),
    file: 'audit/sabotage-and-probes.md',
    missing: 'Without that file, record `Sabotage: not run (kit not installed)` with the install hint.',
  },
];

function pointerHolds(raw, edition, pointer) {
  const text = fold(pointer.where(raw));
  const path = `${AUDIT_EDITIONS[edition].kit}/${pointer.file}`;
  const reads = new RegExp(`read \`${escape(path)}\` whole`);
  if (!reads.test(text)) return `${edition}: ${pointer.name} does not say to read \`${path}\` whole`;
  if (!text.includes(pointer.missing)) return `${edition}: ${pointer.name} does not say what to do without the file`;
  if (pointer.trigger && !text.includes(`With \`${pointer.trigger}\``)) return `${edition}: ${pointer.name} lost its trigger`;
  return null;
}

test('each edition points at each kit file by its full path, to be read whole, with what to do when it is missing', () => {
  for (const edition of EDITION_NAMES) {
    const raw = auditSkill(edition);
    const kit = AUDIT_EDITIONS[edition].kit;
    for (const pointer of POINTERS) {
      assert.equal(pointerHolds(raw, edition, pointer), null);
      const path = `${kit}/${pointer.file}`;
      const notWhole = raw.replace(new RegExp(`${escape(`\`${path}\``)}\\s+whole`, 'g'), `\`${path}\``);
      assert.ok(pointerHolds(notWhole, edition, pointer), `${edition}: dropping "whole" from ${pointer.name} fails`);
      const shortPath = raw.split(`\`${path}\``).join(`\`${pointer.file}\``);
      assert.ok(pointerHolds(shortPath, edition, pointer), `${edition}: a path without the kit for ${pointer.name} fails`);
      const noFallback = raw.replace(loose(pointer.missing), '');
      assert.ok(pointerHolds(noFallback, edition, pointer), `${edition}: dropping the missing-file case of ${pointer.name} fails`);
    }
  }
});

// ------------------------------------------------------------ inside the kit files

const SKILL_VARIABLE = '${CLAUDE_SKILL_DIR}';
const KIT_DEFINED = "`<kit>` is the loop kit's folder, the parent of the folder that holds this file.";

// The problems of one kit file: the SKILL.md variable, `<kit>` used before it
// is defined, or a kit path that names a file the kit does not have.
function kitFileProblems(file, text) {
  const problems = [];
  if (text.includes(SKILL_VARIABLE)) problems.push(`${file} carries ${SKILL_VARIABLE}`);
  const firstUse = text.indexOf('<kit>/');
  if (firstUse !== -1) {
    const defined = fold(text).indexOf(KIT_DEFINED);
    if (defined === -1 || defined > fold(text.slice(0, firstUse)).length) problems.push(`${file} uses <kit> before defining it`);
  }
  for (const [, named] of text.matchAll(/<kit>\/([\w./-]*\w)/g)) {
    if (!existsSync(join(ROOT, KIT_SOURCE, named))) problems.push(`${file} names <kit>/${named}, which the kit does not have`);
  }
  return problems;
}

test('no kit file the audit reads carries the SKILL.md variable, and each kit path in one exists', () => {
  for (const [key, file] of Object.entries(AUDIT_REFERENCES)) {
    const text = referenceSource(key);
    assert.ok(text, `${file} is in the kit`);
    assert.deepEqual(kitFileProblems(file, text), []);
    assert.ok(kitFileProblems(file, `${text}\nRun \`node ${SKILL_VARIABLE}/../implement/loop/scripts/x.mjs\`.\n`).length,
      `${file}: the variable fails`);
    assert.ok(kitFileProblems(file, `${text}\nRun \`node <kit>/scripts/no-such-script.mjs\`.\n`).length,
      `${file}: a script the kit lacks fails`);
    if (text.includes('<kit>/')) {
      assert.ok(kitFileProblems(file, text.split(KIT_DEFINED).join('')).length, `${file}: <kit> undefined fails`);
    }
  }
});

// ------------------------------------------------------------ the standalone audit

const SKIPPED = 'Sabotage: skipped (standalone audit; --probes runs it)';

// What a standalone audit without `--probes` records, read in the SKILL.md:
// step 6 defines risk code, records the skip and the rules' mutants line;
// step 7 lists the probe cases as code with their three answers; the report
// template carries the skip line.
function standaloneHolds(raw) {
  const six = fold(stepIn(raw, 6));
  const seven = fold(stepIn(raw, 7));
  // The template is a fenced block whose first line is itself a `## ` heading.
  const template = raw.slice(raw.indexOf('\n## Output format'), raw.indexOf('\n## Verdict rules'));
  const problems = [];
  if (!/Risk code is money and totals, credentials and permissions, deleting or overwriting data, date and time boundaries/.test(six)) problems.push('step 6 lost the four categories of risk code');
  if (!six.includes(`A standalone audit without \`--probes\` records \`${SKIPPED}\` under \`### Sabotage\` and skips the stage.`)) problems.push('step 6 lost the skip line');
  if (!six.includes('Each line of `### Rules` then says `mutants: not run (<why>)`.')) problems.push('step 6 lost the mutants line');
  if (!/A standalone audit without `--probes`[^.]*writes no probe file: it lists under `### Probes` the probe cases it would write, as code, each with the contract it protects, the plausible regression that breaks it and why the implementer's tests miss it\./.test(seven)) problems.push('step 7 lost what a standalone audit lists');
  if (!template.includes(SKIPPED)) problems.push('the report template lost the skip line');
  return problems;
}

test('a standalone audit without --probes finds what it records in steps 6 and 7 in the SKILL.md itself', () => {
  for (const edition of EDITION_NAMES) {
    const raw = auditSkill(edition);
    assert.deepEqual(standaloneHolds(raw), [], edition);
    const sixOnly = stepIn(raw, 6);
    const brokenSkip = raw.replace(sixOnly, sixOnly.replace('and skips the stage', 'and runs the stage'));
    assert.ok(standaloneHolds(brokenSkip).length, `${edition}: running the stage fails`);
    const sevenOnly = stepIn(raw, 7);
    const brokenList = raw.replace(sevenOnly, sevenOnly.replace('writes no probe file', 'writes the probe file'));
    assert.ok(standaloneHolds(brokenList).length, `${edition}: writing the probe file fails`);
    const noThree = raw.replace(sevenOnly, sevenOnly.replace(/,\s+each with the contract it\s+protects[^.]*\./, '.'));
    assert.ok(standaloneHolds(noThree).length, `${edition}: a list without the three answers fails`);
  }
});

// ------------------------------------------------------------ what survives a compaction

// Where step 6 starts in the text: the verdict table and steps 1 to 5 end there.
function stepsOneToFiveEnd(raw) {
  const six = /\n6\. \*\*Sabotage/.exec(raw);
  return six ? six.index : raw.length;
}

test('the verdict table and steps 1 to 5 of the shared audit end before character 20,000', () => {
  const raw = auditSkill('shared');
  assert.ok(raw.indexOf('## Verdict table') < stepsOneToFiveEnd(raw), 'the verdict table comes before step 6');
  assert.ok(stepsOneToFiveEnd(raw) < COMPACTION_LIMIT, `steps 1 to 5 end at ${stepsOneToFiveEnd(raw)}`);
  const five = skillStep('shared', 5);
  const longer = raw.replace(five, `${five}${'x'.repeat(COMPACTION_LIMIT)}`);
  assert.equal(stepsOneToFiveEnd(longer) < COMPACTION_LIMIT, false, 'a longer step 5 fails');
});
