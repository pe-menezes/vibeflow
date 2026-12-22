// The knowledge base guard of gen-spec, implement, quick, prompt-pack and audit,
// in their three editions.
//
// The workflow's `## Knowledge base` section says, by itself, what the base is,
// its signal checked by its path, the workflow's own moment to settle the
// state, and the three states: `present`, `missing here` with its stop, the
// ban on using a file of the main checkout in its place and the literal first
// line, the same letter by letter as the kit file's, then that the rest of the
// reply, the copy command included, is in the kit file, and `none`. So the run
// stops in a worktree without the base even when the kit file cannot be read.
// When the base is not `present`, the section sends the model to the kit's
// `knowledge-base.md`, read whole by the edition's full path, and says what to
// do without that file: settle the state by the section's lines and say the
// kit is not installed, with what installs it on that host (the audit says it
// with its install hint); in the shared edition, a kit path that still shows
// the skill variable means, in Claude Code alone, a version older than 2.1.69.
// The shared audit says that, and where OpenCode, Codex and Hermes find the
// kit, in its paragraph on the loop kit, outside the section. The copy command,
// the worktree of a submodule and the person's word live once, in the kit file.
//
// Each check runs on the real text and on broken copies of it, and every broken
// copy has to fail: that is the proof the check holds the rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  EDITION_NAMES,
  GUARD_WORKFLOWS,
  HOSTS_PATH,
  INSTALL_HINT,
  KIT_FILE,
  KIT_PARAGRAPH_VARIABLE_HINT,
  KIT_PARAGRAPH_WORKFLOWS,
  KIT_SOURCE,
  ROOT,
  WHEN,
  editionPath,
  flat,
  guardSection,
  hostsPath,
  kitGuard,
  kitPath,
  readRepo,
  variableHint,
  VARIABLE_HINT,
} from './knowledge-base-text.mjs';

const WORKFLOWS = GUARD_WORKFLOWS;

// The workflows that receive the path of a spec, which the stop also forbids
// reading from the main checkout.
const TAKES_A_SPEC = ['implement', 'prompt-pack', 'audit'];

const OPENING = 'The knowledge base is what the analyze workflow writes under `.vibeflow/`: `index.md`, `conventions.md`, `decisions.md` and `patterns/`. Its signal is `.vibeflow/index.md`, checked by its path, because search tools respect `.gitignore` and miss it.';
const PRESENT = '- `present`: `.vibeflow/index.md` exists at the root of this checkout.';
const MISSING = '- `missing here`: it does not, and this checkout is a linked worktree whose main checkout, the path on the first `worktree` line of `git worktree list --porcelain`, has it.';
const NONE = '- `none`: neither here nor in the main checkout.';
// Right after the stop line: the reply goes on with what the kit file says, so
// the run reads it even after it has stopped.
const REST = 'The rest of the reply, the copy command included, is in the kit file named below.';
const NOT_EVEN_THE_SPEC = ', not even the spec';
const stop = (workflow) => `Stop: write nothing, use no file of the main checkout in its place${TAKES_A_SPEC.includes(workflow) ? NOT_EVEN_THE_SPEC : ''}, and start the reply with this line, nothing before it, in English in any output language:`;
const readKit = (kit, hosts) => `When it is not \`present\`, read \`${kit}\` whole${hosts} before you settle it: it holds the worktree of a submodule, a host without a shell, the command that brings the base here and what the person's word changes.`;
// The audit says what installs the kit once, in its paragraph on the loop kit,
// and its section leans on that install hint.
const AUDIT_MISSING_FILE = 'Without that file, settle it by the lines above, and say that the kit is not installed, with the install hint.';
const missingFile = (workflow, edition) => (KIT_PARAGRAPH_WORKFLOWS.includes(workflow)
  ? AUDIT_MISSING_FILE
  : `Without that file, settle it by the lines above, and say that the loop kit is not installed and that ${INSTALL_HINT[edition]}.`);

// What only the paragraph on the loop kit says, in the workflows that keep it
// there: a section that carries one of these says it a second time.
const KIT_PARAGRAPH_ONLY = ['in OpenCode, Codex and Hermes', 'means a version older than 2.1.69'];

// The stop line as the kit file writes it.
function kitLine(kit) {
  const match = flat(kit).match(/The reply's first line is `([^`]+)`/);
  assert.ok(match, `${KIT_FILE}: the first line of the stop`);
  return match[1];
}

// What only the kit file says: a section that carries one of these holds that
// part of the guard twice.
const KIT_ONLY = [
  'mkdir -p .vibeflow && cp -RL',
  'core.worktree',
  'gitdir:',
  'goes on without the base only when the person says so',
  'with that word, it runs as in the `none` state',
];

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const loose = (sentence) => new RegExp(escape(sentence).replace(/ /g, '\\s+'));

// The problems of one edition's guard section; [] when it holds every rule.
function pointerProblems(raw, workflow, edition, kit = kitGuard()) {
  const own = guardSection(raw);
  if (!own) return ['no `## Knowledge base` section'];
  const text = flat(own);
  const path = `${kitPath(workflow, edition)}/${KIT_FILE}`;
  const hosts = hostsPath(workflow, edition) ? ` ${hostsPath(workflow, edition)}` : '';
  const line = kitLine(kit);
  const problems = [];
  const at = (sentence, what) => {
    const index = text.indexOf(sentence);
    if (index === -1) problems.push(what);
    return index;
  };
  at(OPENING, 'what the base is and its signal');
  const order = [
    at(`${WHEN[workflow]}, settle its state:`, `the moment: "${WHEN[workflow]}"`),
    at(PRESENT, 'the present state'),
    at(MISSING, 'the missing here state'),
    at(stop(workflow), 'the stop of missing here, with no file of the main checkout in its place'),
    at(`\`${line}\``, "the stop line, the same as the kit file's"),
    at(`\`${line}\` ${REST}`, 'the rest of the reply in the kit file, right after the stop line'),
    at(NONE, 'the none state'),
    at(readKit(path, hosts), `read \`${path}\` whole before settling a state other than present`),
    at(missingFile(workflow, edition), 'what to do without the kit file'),
  ];
  if (!order.includes(-1) && order.some((index, i) => i > 0 && index < order[i - 1])) problems.push('the guard out of order');
  if (!own.split('\n').some((l) => l.trim() === `\`${line}\``)) problems.push('the stop line on a line of its own');
  if (!TAKES_A_SPEC.includes(workflow) && text.includes(NOT_EVEN_THE_SPEC)) problems.push('a spec this workflow does not receive');
  const variable = variableHint(edition, workflow);
  if (variable && !text.includes(`${INSTALL_HINT[edition]}. ${variable}`)) problems.push('what a kit path that still shows the skill variable means');
  if (KIT_PARAGRAPH_WORKFLOWS.includes(workflow)) {
    for (const phrase of KIT_PARAGRAPH_ONLY) if (text.includes(phrase)) problems.push(`the section carries "${phrase}", which the paragraph on the loop kit says`);
  }
  for (const phrase of KIT_ONLY) if (text.includes(phrase)) problems.push(`the section carries "${phrase}"`);
  return problems;
}

// Broken copies of an edition's text, each of which the check must reject.
function mutations(raw, workflow, edition) {
  const kit = `${kitPath(workflow, edition)}/${KIT_FILE}`;
  const other = EDITION_NAMES.find((name) => name !== edition);
  const own = guardSection(raw);
  const inSection = (from, to) => raw.replace(own, own.replace(from, to));
  const kitText = kitGuard();
  const line = kitLine(kitText);
  const copyFence = kitText.slice(kitText.indexOf('```'), kitText.lastIndexOf('```') + 3);
  const submodule = flat(kitText).match(/When that first path is a git folder.*?resolved from that path\./)[0];
  const consent = flat(kitText).match(/The reply ends saying[^.]*\./)[0];
  const out = {
    'without "whole"': inSection(loose(`\`${kit}\` whole`), `\`${kit}\``),
    'the file without the kit path': raw.split(`\`${kit}\``).join(`\`${KIT_FILE}\``),
    "another edition's kit path": raw.split(`\`${kit}\``).join(`\`${kitPath(workflow, other)}/${KIT_FILE}\``),
    'no missing-file case': inSection(loose(missingFile(workflow, edition)), ''),
    'the missing file takes the state as none': inSection(loose('settle it by the lines above, and say'), 'the state is `none`: say'),
    'no moment': inSection(loose(`${WHEN[workflow]}, settle`), 'Settle'),
    'present decided by the folder': inSection(loose(PRESENT), '- `present`: `.vibeflow/` exists at the root of this checkout.'),
    'the signal not checked by its path': inSection(loose(', checked by its path, because search tools respect `.gitignore` and miss it'), ''),
    'no missing here state': inSection(loose(MISSING), ''),
    'no none state': inSection(loose(NONE), ''),
    'no rest of the reply': inSection(loose(` ${REST}`), ''),
    'the rest of the reply after the none state': inSection(loose(` ${REST}`), '').replace(NONE, `${NONE} ${REST}`),
    'missing here goes on': inSection(loose('Stop: write nothing,'), 'Warn and go on, writing nothing,'),
    'missing here reads the main checkout': inSection(loose('use no file of the main checkout in its place'), 'read the base from the main checkout in its place'),
    'the stop line after other text': inSection(loose(', nothing before it,'), ','),
    'the stop line translated': inSection(loose(', in English in any output language'), ''),
    'the stop line a letter off': inSection('Knowledge base missing in this worktree:', 'Knowledge base missing from this worktree:'),
    'the stop line inside the sentence': inSection(new RegExp(`language:\\s+\`${escape(line)}\``), `language: \`${line}\``),
    'the kit read only when missing here': inSection(loose('When it is not `present`, read'), 'When it is `missing here`, read'),
    'the kit read after the state is settled': inSection(loose('before you settle it:'), 'after you settle it:'),
    'the copy command back in the section': inSection(NONE, `${NONE}\n\n${copyFence}`),
    'the submodule rule back in the section': inSection(NONE, `${NONE} ${submodule}`),
    "the person's word back in the section": inSection(NONE, `${NONE} ${consent}`),
    'the whole guard back in the section': inSection(PRESENT, `${PRESENT}\n${kitText.slice(kitText.indexOf('- `missing here`:'))}`),
  };
  if (KIT_PARAGRAPH_WORKFLOWS.includes(workflow)) {
    out['the missing file without the install hint'] = inSection(loose('not installed, with the install hint.'), 'not installed.');
    out['the missing file names the plugin'] = inSection(loose('say that the kit is not installed, with the install hint.'), 'say that updating the Vibeflow plugin installs the kit.');
    out['the missing file without saying the kit is not installed'] = inSection(loose('say that the kit is not installed, with the install hint.'), 'say so with the install hint.');
    out['the hosts path in the section'] = inSection(loose(`\`${kit}\` whole`), `\`${kit}\` whole ${HOSTS_PATH}`);
    out['the variable hint in the section'] = inSection(loose(AUDIT_MISSING_FILE), `${AUDIT_MISSING_FILE} ${VARIABLE_HINT}`);
  } else {
    out["another edition's install hint"] = inSection(loose(INSTALL_HINT[edition]), INSTALL_HINT[other]);
  }
  if (TAKES_A_SPEC.includes(workflow)) out['the spec read from the main checkout'] = inSection(loose(NOT_EVEN_THE_SPEC), '');
  else out['a spec it does not receive'] = inSection(loose('in its place, and start'), `in its place${NOT_EVEN_THE_SPEC}, and start`);
  if (hostsPath(workflow, edition)) out['no hosts path'] = inSection(loose(` ${hostsPath(workflow, edition)}`), '');
  if (variableHint(edition, workflow)) {
    out['no variable hint'] = inSection(loose(` ${variableHint(edition, workflow)}`), '');
    out['the variable hint names the plugin'] = inSection(loose('updating Claude Code fixes it, not the plugin'), 'updating the plugin fixes it');
    out['the variable hint for every host'] = inSection(loose('In Claude Code, a path that still shows'), 'A path that still shows');
  }
  return out;
}

test('the kit file of the guard is in the kit and names the five workflows that read it', () => {
  assert.ok(existsSync(join(ROOT, KIT_SOURCE, KIT_FILE)), `${KIT_FILE} is in the kit`);
  const opening = flat(kitGuard().split('\n\n').slice(0, 2).join(' '));
  for (const workflow of WORKFLOWS) assert.match(opening, new RegExp(`\\b${escape(workflow)}\\b`), `${KIT_FILE} names ${workflow}`);
});

test('gen-spec, implement, quick, prompt-pack and audit settle the three states in their section, stop on missing here, and read the kit guard whole by its full path', () => {
  for (const workflow of WORKFLOWS) {
    for (const edition of EDITION_NAMES) {
      const raw = readRepo(editionPath(workflow, edition));
      assert.deepEqual(pointerProblems(raw, workflow, edition), [], `${workflow} ${edition}`);
      for (const [name, broken] of Object.entries(mutations(raw, workflow, edition))) {
        assert.notEqual(broken, raw, `${workflow} ${edition}: the mutation "${name}" changes the text`);
        assert.ok(pointerProblems(broken, workflow, edition).length, `${workflow} ${edition}: "${name}" fails`);
      }
    }
  }
});

// The stop line of the section and of the kit file are one line: a kit file
// whose line changes leaves every section out of step with it.
test('the stop line of each section is the kit file line, letter by letter', () => {
  const changed = kitGuard().replace('Knowledge base missing in this worktree:', 'Knowledge base is missing in this worktree:');
  assert.notEqual(changed, kitGuard(), 'the kit mutation changes the text');
  for (const workflow of WORKFLOWS) {
    for (const edition of EDITION_NAMES) {
      const raw = readRepo(editionPath(workflow, edition));
      assert.deepEqual(pointerProblems(raw, workflow, edition), [], `${workflow} ${edition}: the real kit line`);
      assert.ok(pointerProblems(raw, workflow, edition, changed).includes("the stop line, the same as the kit file's"), `${workflow} ${edition}: a changed kit line fails`);
    }
  }
});

// The shared skills that reach the kit one level up say once where the kit is
// for the hosts that never substitute the variable.
test('the shared gen-spec, quick, prompt-pack and audit say the hosts path once', () => {
  const count = (text) => flat(text).split(HOSTS_PATH).length - 1;
  for (const workflow of ['gen-spec', 'quick', 'prompt-pack', 'audit']) {
    const raw = readRepo(editionPath(workflow, 'shared'));
    assert.equal(count(raw), 1, `${workflow}: the hosts path once`);
    assert.equal(count(`${raw}\n${HOSTS_PATH}\n`), 2, `${workflow}: a second one is counted`);
  }
});

// The Cursor and Copilot editions never name the shared variable, not even in
// the hint about it.
const namesNoVariable = (own) => Boolean(own) && !own.includes('${CLAUDE_SKILL_DIR}');

test('the Cursor and Copilot guards name no skill variable', () => {
  for (const workflow of WORKFLOWS) {
    for (const edition of ['cursor', 'copilot']) {
      const own = guardSection(readRepo(editionPath(workflow, edition)));
      assert.ok(namesNoVariable(own), `${workflow} ${edition}: no variable`);
      const shared = own.split(kitPath(workflow, edition)).join(kitPath(workflow, 'shared'));
      assert.equal(namesNoVariable(shared), false, `${workflow} ${edition}: the shared kit path fails`);
      const hinted = `${own}\n${VARIABLE_HINT}\n`;
      assert.notEqual(hinted, own, `${workflow} ${edition}: the variable hint lands`);
      assert.equal(namesNoVariable(hinted), false, `${workflow} ${edition}: the shared variable hint fails`);
    }
  }
});

// The shared audit's paragraph on the loop kit: the kit path, then where
// OpenCode, Codex and Hermes find it, and, last, what a path that still shows
// the skill variable means for the install hint.
function kitParagraph(raw) {
  const start = raw.indexOf('The loop kit lives at ');
  if (start === -1) return '';
  const end = raw.indexOf('\n\n', start);
  return flat(raw.slice(start, end === -1 ? raw.length : end)).trim();
}

// The problems of the shared audit's paragraph on the loop kit; [] when it holds both rules.
function kitParagraphProblems(raw) {
  const text = kitParagraph(raw);
  if (!text) return ['no paragraph on the loop kit'];
  const problems = [];
  if (!text.startsWith(`The loop kit lives at \`${kitPath('audit', 'shared')}/\` ${HOSTS_PATH}.`)) problems.push('the hosts path right after the kit path');
  if (!text.endsWith(` ${KIT_PARAGRAPH_VARIABLE_HINT}`)) problems.push('the variable hint closes the paragraph');
  if (flat(raw).split(KIT_PARAGRAPH_VARIABLE_HINT).length !== 2) problems.push('the variable hint said once');
  return problems;
}

// In Claude Code before 2.1.69 the kit path keeps the skill variable, the kit
// file is there, and every "with the install hint" of the audit has to name
// Claude Code, not the plugin, as the fix.
test('the shared audit says in its paragraph on the loop kit that a path with the skill variable is fixed by updating Claude Code', () => {
  const raw = readRepo(editionPath('audit', 'shared'));
  assert.deepEqual(kitParagraphProblems(raw), [], 'audit shared');
  const broken = {
    'no variable hint': raw.replace(loose(` ${KIT_PARAGRAPH_VARIABLE_HINT}`), ''),
    'the hint is to update the plugin': raw.replace(loose('the install hint is to update Claude Code, not the plugin.'), 'the install hint is to update the plugin.'),
    'the hint for every host': raw.replace(loose('In Claude Code, a path that still shows'), 'A path that still shows'),
    'no hosts path': raw.replace(loose(` ${HOSTS_PATH}`), ''),
  };
  for (const [name, text] of Object.entries(broken)) {
    assert.notEqual(text, raw, `the mutation "${name}" changes the text`);
    assert.ok(kitParagraphProblems(text).length, `"${name}" fails`);
  }
});
