// The knowledge base guard of gen-spec, implement, quick and prompt-pack, in
// their three editions, points at the loop kit's `knowledge-base.md`.
//
// What every run needs stays in the workflow's `## Knowledge base` section:
// what the base is, its signal checked by its path, the workflow's own moment
// to settle the state, and the `present` state. When `.vibeflow/index.md` is not
// at the root, the section tells the model to read the kit file whole, by the
// edition's full kit path, and says what to do without that file: the state is
// `none`, and the reply says the kit is not installed, with what installs it on
// that host. The rest of the guard (`missing here`, `none`, the stop line, the
// copy command, the person's word) lives once, in the kit file, and no longer in
// the section.
//
// Each check runs on the real text and on broken copies of it, and every broken
// copy has to fail: that is the proof the check holds the rule.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  EDITION_NAMES,
  HOSTS_PATH,
  INSTALL_HINT,
  KIT_FILE,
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
} from './knowledge-base-text.mjs';

const WORKFLOWS = ['gen-spec', 'implement', 'quick', 'prompt-pack'];

const OPENING = 'The knowledge base is what the analyze workflow writes under `.vibeflow/`: `index.md`, `conventions.md`, `decisions.md` and `patterns/`. Its signal is `.vibeflow/index.md`, checked by its path, because search tools respect `.gitignore` and miss it.';
const PRESENT = '- `present`: `.vibeflow/index.md` exists at the root of this checkout.';
const SETTLES = 'which settles `none` or `missing here`.';
const missingFile = (edition) => `Without that file, the state is \`none\`: say that the loop kit is not installed and that ${INSTALL_HINT[edition]}.`;

// What only the kit file says: a section that still carries one of these holds
// the whole guard twice.
const KIT_ONLY = [
  '- `missing here`:',
  'git worktree list --porcelain',
  'Knowledge base missing in this worktree:',
  'mkdir -p .vibeflow && cp -RL',
  '- `none`: neither here nor in the main checkout',
];

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const loose = (sentence) => new RegExp(escape(sentence).replace(/ /g, '\\s+'));

// The problems of one edition's guard section; [] when it holds every rule.
function pointerProblems(raw, workflow, edition) {
  const own = guardSection(raw);
  if (!own) return ['no `## Knowledge base` section'];
  const text = flat(own);
  const kit = `${kitPath(workflow, edition)}/${KIT_FILE}`;
  const problems = [];
  if (!text.includes(OPENING)) problems.push('what the base is and its signal');
  if (!text.includes(`${WHEN[workflow]}, settle its state:`)) problems.push(`the moment: "${WHEN[workflow]}"`);
  if (!text.includes(PRESENT)) problems.push('the present state');
  const hosts = hostsPath(workflow, edition) ? ` ${hostsPath(workflow, edition)}` : '';
  if (!text.includes(`- Not there: read \`${kit}\` whole and follow it${hosts}, ${SETTLES}`)) {
    problems.push(`read \`${kit}\` whole when the base is not at the root`);
  }
  if (!text.includes(missingFile(edition))) problems.push('what to do without the kit file');
  for (const phrase of KIT_ONLY) if (text.includes(phrase)) problems.push(`the section still carries "${phrase}"`);
  return problems;
}

// Broken copies of an edition's text, each of which the check must reject.
function mutations(raw, workflow, edition) {
  const kit = `${kitPath(workflow, edition)}/${KIT_FILE}`;
  const other = EDITION_NAMES.find((name) => name !== edition);
  const own = guardSection(raw);
  const inSection = (from, to) => raw.replace(own, own.replace(from, to));
  const out = {
    'without "whole"': inSection(loose(`\`${kit}\` whole`), `\`${kit}\``),
    'the file without the kit path': raw.split(`\`${kit}\``).join(`\`${KIT_FILE}\``),
    "another edition's kit path": raw.split(`\`${kit}\``).join(`\`${kitPath(workflow, other)}/${KIT_FILE}\``),
    'no missing-file case': inSection(loose(missingFile(edition)), ''),
    'the missing file stops the run': inSection(loose('the state is `none`: say'), 'stop: say'),
    "another edition's install hint": inSection(loose(INSTALL_HINT[edition]), INSTALL_HINT[other]),
    'no moment': inSection(loose(`${WHEN[workflow]}, settle`), 'Settle'),
    'present decided by the folder': inSection(loose(PRESENT), '- `present`: `.vibeflow/` exists at the root of this checkout.'),
    'the signal not checked by its path': inSection(loose(', checked by its path, because search tools respect `.gitignore` and miss it'), ''),
    'the whole guard back in the section': inSection(PRESENT, `${PRESENT}\n${kitGuard().slice(kitGuard().indexOf('- `missing here`:'))}`),
  };
  if (hostsPath(workflow, edition)) out['no hosts path'] = inSection(loose(` ${hostsPath(workflow, edition)}`), '');
  return out;
}

test('the kit file of the guard is in the kit and names the four workflows that read it', () => {
  assert.ok(existsSync(join(ROOT, KIT_SOURCE, KIT_FILE)), `${KIT_FILE} is in the kit`);
  const opening = flat(kitGuard().split('\n\n').slice(0, 2).join(' '));
  for (const workflow of WORKFLOWS) assert.match(opening, new RegExp(`\\b${escape(workflow)}\\b`), `${KIT_FILE} names ${workflow}`);
});

test('gen-spec, implement, quick and prompt-pack point at the kit guard by its full path, to be read whole, with what to do without it', () => {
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

// The shared skills that reach the kit one level up say once where the kit is
// for the hosts that never substitute the variable.
test('the shared gen-spec, quick and prompt-pack say the hosts path once', () => {
  const count = (text) => flat(text).split(HOSTS_PATH).length - 1;
  for (const workflow of ['gen-spec', 'quick', 'prompt-pack']) {
    const raw = readRepo(editionPath(workflow, 'shared'));
    assert.equal(count(raw), 1, `${workflow}: the hosts path once`);
    assert.equal(count(`${raw}\n${HOSTS_PATH}\n`), 2, `${workflow}: a second one is counted`);
  }
});

// The Cursor and Copilot editions never name the shared variable.
const namesNoVariable = (own) => Boolean(own) && !own.includes('${CLAUDE_SKILL_DIR}');

test('the Cursor and Copilot guards name no skill variable', () => {
  for (const workflow of WORKFLOWS) {
    for (const edition of ['cursor', 'copilot']) {
      const own = guardSection(readRepo(editionPath(workflow, edition)));
      assert.ok(namesNoVariable(own), `${workflow} ${edition}: no variable`);
      const shared = own.split(kitPath(workflow, edition)).join(kitPath(workflow, 'shared'));
      assert.equal(namesNoVariable(shared), false, `${workflow} ${edition}: the shared kit path fails`);
    }
  }
});
