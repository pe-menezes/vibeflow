// The rule book in the workflows and the loop: who turns nothing on sees nothing, the user approves
// before the code, what was approved is written at the end, proven, and a change that breaks a rule
// is stopped by whichever workflow makes it or judges it.
//
// The skills carry only the condition and the pointer; the text lives in two pages of the kit:
// `rule-book.md`, for who approves and writes, and `keep-rules.md`, for who only keeps. These tests
// hold the clauses that text rests on, so a cut or a rewording that drops one shows here. The last
// one writes by hand a delivery in the forms the page shows and closes it with
// `rule-book.mjs check --base`. What a model does with the text is measured apart.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runScript, withSandbox } from './loop-helpers.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const KIT = 'plugins/vibeflow/skills/implement/loop';
const MARK = '<!-- vibeflow:rules -->';
const BOOK = '.vibeflow/rules.md';

const EDITIONS = {
  shared: {
    path: (workflow) => `plugins/vibeflow/skills/${workflow}/SKILL.md`,
    kit: (workflow) => (workflow === 'implement' ? '${CLAUDE_SKILL_DIR}/loop' : '${CLAUDE_SKILL_DIR}/../implement/loop'),
    hint: 'updating the Vibeflow plugin installs it, and where this SKILL.md sits in `.opencode/skills/`, `npx setup-vibeflow@latest --opencode --force`',
  },
  cursor: {
    path: (workflow) => `cursor/skills/vibeflow-${workflow}/SKILL.md`,
    kit: () => '.cursor/skills/vibeflow-implement/loop',
    hint: '`npx setup-vibeflow@latest --cursor --force`',
  },
  copilot: {
    path: (workflow) => `copilot/github/prompts/vibeflow-${workflow}.prompt.md`,
    kit: () => '.github/vibeflow/loop',
    hint: '`npx setup-vibeflow@latest --copilot --force`',
  },
};
// The page and the section each workflow reads.
const PAGE = { 'gen-spec': 'rule-book.md', implement: 'rule-book.md', audit: 'keep-rules.md', hotfix: 'keep-rules.md', quick: 'keep-rules.md', 'prompt-pack': 'keep-rules.md' };
const SECTIONS = { 'gen-spec': 'In gen-spec', implement: 'In implement', audit: 'In audit', hotfix: 'In hotfix', quick: 'In quick and prompt-pack', 'prompt-pack': 'In quick and prompt-pack' };
const WORKFLOWS = Object.keys(PAGE);
const pagePath = (edition, workflow) => `${EDITIONS[edition].kit(workflow)}/${PAGE[workflow]}`;

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ').trim();
const page = (name = 'rule-book.md') => read(`${KIT}/${name}`);

// The text under a `## ` heading, up to the next one outside a code fence.
function under(text, heading) {
  const lines = text.split('\n');
  const from = lines.indexOf(`## ${heading}`);
  assert.notEqual(from, -1, `there is a section "${heading}"`);
  let fenced = false;
  let to = from + 1;
  for (; to < lines.length; to += 1) {
    if (/^\s*```/.test(lines[to])) fenced = !fenced;
    else if (!fenced && lines[to].startsWith('## ')) break;
  }
  return lines.slice(from + 1, to).join('\n');
}

// The numbered steps of a section, each one flat.
const steps = (text) => text.split(/^(?=\d+\. )/m).filter((part) => /^\d+\. /.test(part)).map(flat);

// The paragraph or list item of a skill that points at the page.
function pointer(edition, workflow) {
  const text = read(EDITIONS[edition].path(workflow));
  const target = pagePath(edition, workflow);
  assert.equal(text.split(target).length - 1, 1, `${edition} ${workflow} names ${target} once`);
  const blocks = text.split(/\n(?:[ \t]*\n|(?=\d+\. ))/);
  return { text, block: flat(blocks.find((block) => block.includes(target))), target };
}

// ------------------------------------------------------------------ in the skills

// When to look and where. A rule book that git does not carry to a linked worktree is only in the main
// checkout; one that git tracks and the branch does not have is off in that branch. The audit also
// reads the page when the change is what took the line out.
const LOOK = /look for the line `<!-- vibeflow:rules -->` in `\.vibeflow\/rules\.md`, by its path and without reading the file whole, and, in a linked worktree with no such file, in the one of the main checkout, when git does not track it there\. When it is there, read/;
const CONDITION = { audit: new RegExp(LOOK.source.replace('there, read', 'there, or the change took it out, read')) };

test('R1 every workflow opens the page only with the file and the mark line, in every edition', () => {
  for (const workflow of WORKFLOWS) {
    for (const edition of Object.keys(EDITIONS)) {
      const label = `${edition} ${workflow}`;
      const { text, block, target } = pointer(edition, workflow);
      assert.match(block, CONDITION[workflow] ?? LOOK, `${label}: the condition comes before the reading`);
      assert.ok(block.indexOf(MARK) < block.indexOf(target), `${label}: the condition comes first`);
      assert.match(block, /Without `\.vibeflow\/rules\.md` or the line, nothing here changes\.$/, `${label}: and says what happens without it`);
      if (workflow === 'hotfix') assert.ok(block.includes(EDITIONS[edition].hint), `${label}: it has no hint above, so it gives its own`);
      else assert.match(block, /whatever the state of the knowledge base/i, `${label}: the rule book does not depend on analyze`);
      const missing = workflow === 'hotfix'
        ? /Without that page, the loop kit is not installed: say so, and that .* installs it\. Say too that the rule book was left out, and go on\./
        : /Without that page, the (?:loop )?kit is not installed: say so (?:in the report )?with the install hint above, say that the rule book was left out, and go on\./;
      assert.match(block, missing, `${label}: a rule book that is on is never left out in silence`);
      const rest = flat(text.replace(/^#+ .*$/gm, '')).replace(block, '');
      for (const [sentence] of rest.matchAll(/[^.]*\b(?:rule book|rules\.md)\b[^.]*\./gi)) {
        assert.match(sentence, /With the rule book on/, `${label}: a sentence about it outside the pointer is conditional: ${sentence}`);
      }
    }
  }
});

// A note on where one host finds the kit is that host's business, not a difference in the rule.
const HOST_NOTE = / \([^)]*\b(?:OpenCode|Codex|Hermes|Cursor|Copilot)\b[^)]*\)/g;
const OWN_HINT = /say so, and that .*? installs it\./;

test('the pointer names a section the page has, and the three editions say the same', () => {
  for (const workflow of WORKFLOWS) {
    under(page(PAGE[workflow]), SECTIONS[workflow]);
    const said = Object.keys(EDITIONS).map((edition) => {
      const { block, target } = pointer(edition, workflow);
      assert.ok(block.includes(`"${SECTIONS[workflow]}"`), `${edition} ${workflow} names "${SECTIONS[workflow]}"`);
      return block.replace(target, '<page>').replace(HOST_NOTE, '').replace(OWN_HINT, 'say so.');
    });
    assert.equal(new Set(said).size, 1, `${workflow}: ${said.join('\n')}`);
  }
});

test('gen-spec reads it before the draft, and implement before the plan, judges before the self-check and writes before the final message', () => {
  for (const edition of Object.keys(EDITIONS)) {
    const spec = read(EDITIONS[edition].path('gen-spec'));
    const at = spec.indexOf(pagePath(edition, 'gen-spec'));
    assert.ok(spec.indexOf('## Before writing the spec') < at && at < spec.indexOf('### PRD Validation Gate'), `${edition} gen-spec`);
    const implement = read(EDITIONS[edition].path('implement'));
    const read2 = implement.indexOf(pagePath(edition, 'implement'));
    assert.ok(implement.indexOf('## Phase 2') < read2 && read2 < implement.indexOf('## Phase 3'), `${edition} implement reads it in phase 2`);
    const verify = flat(under(implement, 'Phase 7: Self-verify DoD'));
    assert.match(verify, /^With the rule book on, judge first the rules the change reached, as its page says; one that is broken is a gap\./, `${edition} implement judges in phase 7`);
    const finish = flat(under(implement, 'Phase 8: Finish'));
    assert.match(finish, /^With the rule book on, write it first, as its page says\./, `${edition} implement writes it in phase 8`);
  }
});

test('audit reads it before the package, hotfix before the red proof, quick and prompt-pack before the pack', () => {
  const before = { audit: '\n## Steps\n', hotfix: '\n## Time 1', quick: '\n## Phase 0', 'prompt-pack': '\n## Steps\n' };
  for (const [workflow, heading] of Object.entries(before)) {
    for (const edition of Object.keys(EDITIONS)) {
      const text = read(EDITIONS[edition].path(workflow));
      const at = text.indexOf(pagePath(edition, workflow));
      assert.ok(text.indexOf('\n## Rule book\n') < at && at < text.indexOf(heading), `${edition} ${workflow}`);
    }
  }
});

test('the seventh HALT of hotfix exists only with the rule book on: the skill names it in the pointer, and its set stays at six', () => {
  for (const edition of Object.keys(EDITIONS)) {
    const { text, block } = pointer(edition, 'hotfix');
    assert.match(block, /one more HALT, `rule-change`, which exists only with the rule book on/, edition);
    assert.doesNotMatch(flat(under(text, 'HALT — the closed set')), /rule-change/, edition);
  }
});

// -------------------------------------------------------------------- in the page

// What `rule-book.md` makes a session do, one clause each, by where it is said.
const CLAUSES = {
  'In gen-spec': {
    'R2 the rules of the files are looked for': /run `find` with their paths, and `show` each rule/,
    'an undecided rule that the feature changes is on the list': /An `undecided` one is no promise, and still says what the product does today: when the feature changes it, it is an old rule that changes, in the steps below, and what its `Question:` or `Broken:` leaves open goes on the list of step 3/,
    'the sentence is in the language of the rule book': /Each sentence, and its `Limits:`, is in the language of the project and of the rule book/,
    'R2 a behavior of the PRD is always a rule': /Each behavior of the PRD in the spec's scope is a rule, even where a scenario would do or the self-check would send it back to one/,
    'an id the rule book has is not taken again': /An id is never used again, so search the rule book for `## <slug>`, without a `-part-<n>`, before numbering: an active promise it holds keeps its number, its words and its `Approved:`, and a new one goes on from the highest/,
    'R2 an old rule that changes has its line in the spec': /Each old rule that the feature changes or takes out has a line in this section of the spec \(in a split one, the spec of the part that does it\)/,
    'the labels implement looks for are not translated': /The heading and the labels stay in English in any language/,
    'R2 the list comes before the save': /Before saving, show the user one list, in their language/,
    'R2 one list for a split spec': /for all the parts of a split spec/,
    'R2 only what is not approved': /with only what they have not approved/,
    'R2 an old rule with what it says, will say and why': /each old one that changes or leaves, with what it says today, what it will say and the reason/,
    'R3 the yes is for the words recorded': /A new sentence and a reason are shown in the very words the spec records, or in a translation that says it is one, because those words are what the yes approves/,
    'R2 what discover approved is only counted': /was approved in discover, and the list only counts it/,
    'R2 a change to an old rule is always on the list': /What changes or takes out an old rule is always on it, even when the new promise came from discover/,
    'R2 a rule with no source is on the list': /A rule with no written source is on it too, with its two readings/,
    'the list is no question of the self-check': /The list counts in no question limit/,
    'R3 approved as adjusted': /Approved, as shown or as adjusted: `Approved: maintainer, \d{4}-\d\d-\d\d, in gen-spec` [^.]*, or `in discover` with the PRD's date/,
    'the source cites the answer that changed the PRD': /When the answer changed what the PRD says, `Source:` cites that answer too/,
    'R3 a refusal holds': /Refused: a new rule leaves the spec\. An old one stays as it is, and the feature is designed to keep it/,
    'R3 silence is not approval': /No answer, or nobody to ask: silence is not approval\. The rule goes without `Approved:`, the old one's line goes without `Decision:`, and one marker names them all: `\[NEEDS CLARIFICATION: approve [^\]]+\]`/,
    'R3 a rule with no source and no answer is no rule': /What has no written source is not a rule yet: it stays the marker/,
  },
  'In implement': {
    'the rules of the files are looked for before the code': /Run `find` with the files of the plan, and `show` each rule the work may affect: the design keeps them/,
    'R3 what is not approved is asked before the code': /A rule of the spec without `Approved:`, a line of its `## Rule book` without `Decision:`, or an old rule that the spec breaks with no line for it, goes to the user in a list/,
    'R3 what is refused leaves the spec': /What they refuse leaves it, and a check that still asks for it is settled with them before any code/,
    'R3 with nobody to ask': /With nobody to ask, a new rule is built and stays out of the rule book, and a change to an old one stops the work/,
    'the name of a test opens with the whole id': /opens with the whole id/,
    'the test of a rule that goes, goes': /The test of a rule that is replaced or leaves goes in the same work, unless another rule names it/,
    'the change is judged before the DoD': /Before the DoD check, run `find --base <commit>`, with the commit the work started from, and the tests it lists, and judge each rule under REACHED/,
    'an old rule the code cannot keep is asked, or is a gap': /A rule the code cannot keep goes to the user as in step 1; with nobody to ask, the work ends with a gap that has its id/,
    'R5 what is decided is not broken': /A rule that the spec changes or takes out with a `Decision:` is not broken/,
    'R4 undecided or broken already is no promise to keep': /An old rule that is `undecided` or already has `Broken:` is no promise to keep: here and in step 3 it stops nothing, and the reply names it/,
    'nothing else in the file is edited': /Edit these blocks of the file and nothing else in it; it does not count in the budget/,
    'R4 each rule answers for itself': /Each rule answers for itself: a check still open, or the red test of another rule, keeps none of the others out/,
    'R4 approved and proven, word for word': /Each rule with `Approved:` that is proven gets its block[^.]*the sentence, `Source:`, `Limits:` and `Approved:` word for word/,
    'R4 what proven is': /Proven is its own test passed or, [^.]*the sentence read against the code \(`Proof: reading`\), and no finding of an audit that says the code breaks it, other than one fixed since or one that its `Limits:` now has/,
    'the decisions of the spec are applied': /Each line of the spec's `## Rule book` whose change is done is applied as "Changing a rule" says, with its `Decision:` copied/,
    'an old promise stays while its replacement is out': /One replaced by a rule that stays out is not: the old promise stays, and so does its test, put back if this work took it out\. When the new rule stays out only because its words changed after the yes, the old one leaves all the same/,
    'a place that moved is updated': /A place that this work moved or renamed is updated in every rule that quotes it, `Broken:` leaves a rule that this work fixed/,
    'an undecided rule the work made false does not stay as it was': /and an `undecided` rule that this work made false is updated or revoked as "Changing a rule" says/,
    'the check has the start of the work as its base': /`check --base <commit>` with the commit the work started from/,
    'only its own rules are fixed': /what it says of the others goes in the reply as it is/,
    'the reply goes through the spec': /The script does not see a rule that was never written, so go through the spec/,
    'the reply says why a rule stayed out': /stayed out, with the reason: no approval, no proof yet, or a finding that says the code breaks it/,
    'the reply names the old rules': /Then the old rules: how many the change reached and kept, and by id each one that is `undecided`, already has `Broken:` or was not checked, with the reason/,
    'who writes in the loop': /In the loop, the orchestrator does step 1 at its opening and steps 4 to 6 at its ending, for the specs of all parts; step 2 goes to the executor/,
    'who judges in the loop': /and the audit of each part does step 3/,
    'R3 words changed after the yes are asked again': /a rule whose sentence or `Limits:` changed later, by an amendment, a declared default or the triage, loses its `Approved:` and is asked again, and with nobody to ask it stays out/,
    'what stayed out can still enter': /What stayed out, and work done without `implement`[^.]*is written later the same way, from its spec/,
  },
  'Changing a rule': {
    'a promise that changes is a new rule': /The promise changes: a new rule with `Supersedes:`, and the old one is revoked/,
    'a rule that leaves takes its places and its test': /Its `Covers:` and `Proof:` go, with the test, unless another rule names it/,
    'an undecided rule becomes a promise with a yes': /An `undecided` rule becomes a promise with the user's yes to its words, which they saw whole, in their own language: `Status: active` and `Approved:`, `Question:` leaves, and that yes takes the place of `the code` in `Source:`/,
    'what old code does is read by another session before it is a promise': /When it says what code that already existed does, a session that did not write it reads it against the code first, and goes in `Checked:`/,
    'an undecided rule that a change made false needs no decision': /An `undecided` rule that a change made false needs no decision: its sentence says what the code does now, without the old `Question:`, or, with nothing left of it, it is revoked and its `Decision:` names the change/,
    'who read the old words did not read the new ones': /`Checked:` is about the words it read\. When the sentence, the `Limits:` or the `Broken:` changes and nobody else reads the new ones, it leaves/,
  },
  'A rule': {
    'an id is never used again': /An id is never used again/,
    'a promise has a source other than the code': /Only an `undecided` rule may have no source but the code/,
    'a no is written too': /when an approved rule changes or leaves, or when the user does not want an `undecided` one as a promise/,
    'no person in a file that may be public': /No field names a person: a role stands for them/,
  },
};

// What `keep-rules.md` makes a session do, for who neither approves nor writes a rule.
const BROUGHT = /One that only the main checkout has is copied here first, to the same path; a host with no shell reads that one/;
const KEEP = {
  'Finding them': {
    'the file is not read whole': /Never read the file whole/,
    'one that only the main checkout has is brought': BROUGHT,
    'a host with no shell still finds them': /Where the script cannot run, as in a host with no shell, search the file for each path in the `Covers:` and `Proof:` lines and read only the blocks found, leaving out the ones with `Status: revoked`/,
  },
  'Kept or broken': {
    'the test and the reading, both': /run the tests of its `Proof:`, and read it against the changed lines, because a test proves only what it checks/,
    'R5 what the user decided is no break': /It is not broken when the user decided the change: a line with a `Decision:` for it in the `## Rule book` of the spec of this work, or of another part of the same feature, or their word in the conversation/,
    'R5 no decision decides nothing': /A line with no `Decision:` decides nothing/,
    'R3 R5 the change does not decide for the user': /and neither does a `Decision:` or an `Approved:` that the change itself wrote in the rule book and that is in no spec, nor in the user's word/,
    'R4 undecided or broken before the change is no promise to keep': /A rule that before the change was `undecided` \([^)]*\) or had `Broken:` \([^)]*\) is no promise to keep: it stops nothing, no pack or `## Preservation` carries it, and the report or the reply names it\. One that the user has promised since is a promise/,
  },
  'In audit': {
    'the rule book alone is a change': /with a change in it alone, the package is not empty and the audit goes on/,
    'R2 the rules reached since the base': /run `find --base` with the package's base, which in a re-audit is the round commit, and the tests it lists that the suite left out\. Judge each rule under REACHED/,
    'a test that changed still has to prove': /under PROOF CHANGED, read whether the test still fails when the rule breaks/,
    'R2 with no base, the files under review': /With no base, run `find` with the files under review/,
    'the rule book itself is checked, in a re-audit since the first audit': /Run `check --base` with the same base, in a re-audit the `Base:` of the first audit/,
    'R3 R5 a decision is looked for behind what changed there': /Look for the user's decision, as above or in the body of the pull request, behind each rule it lists as changed or revoked: one that leaves in the change that breaks it is not under REACHED\. Of the ones it lists as new or `promised` \(`undecided` before\), only those of this spec are compared with it/,
    'R1 R3 the change is judged by the approved words': /Judge each rule under REACHED as above, by the words shown: one marked `\[as approved\]` has others in the rule book here/,
    'R3 what the main checkout may have changed accuses nobody': /In a linked worktree, a rule `newer there` changed in the main checkout after this copy was made, which is no finding\. One `not here` or `not the same here` did too, or this work took it out, loosened it or brought it back: compare the two with `show`, in each checkout\. With nothing that tells which, it is `low`/,
    'the words approved are the words written': /Outside the loop, `show` each rule that the spec carries with `Approved:`, by its whole id, `<spec slug>\.R<n>`/,
    'R3 a broken rule is a defect, whichever round or part broke it': /\| a rule that the work broke, in any of its rounds or parts \| `defect`, `implementation`; `spec` when the spec asks for what breaks it, `fix` when a fix round did \|/,
    'R5 a test bent to the code is a defect': /\| a test changed so that it no longer proves its rule \| `defect`, `proof` \|/,
    'R5 a promise changed with no decision is a defect': /\| an approved rule that changed or left with no decision of the user, or one of this spec that entered with no `Approved:` there, or with other words than the spec approved and no later `Decision:` \| `defect`, `implementation` \|/,
    'R3 already broken is what was so before the work': /\| a rule already broken before the work: where the feature branch left the default one, in a loop part and its re-audits; at the `Base:` of the first audit, in any other re-audit \| `low` \|/,
    'a rule new or not written yet lowers nothing': /\| new or `promised` rules of no spec here, with their words, as one question to the user; a rule the spec approved that is not in the rule book; an `undecided` rule that the change made false and that still says the old; the rest of what `check` says \| `low` \|/,
    'in the loop the book is written at the ending': /In a loop part, the ending writes the rule book, so what is not there yet is no finding/,
    'R2 the section of the report': /this section between the `Rows applied:` line and `### Tests`, with one line per rule reached, changed or revoked, or whose test changed/,
    'one that only shares a file does not fill the report': /A rule that only shares a file gets one when the change affects it/,
    'a re-audit carries the section': /in a re-audit, the lines of the previous report too, updated/,
  },
  'In hotfix': {
    'the rules are looked for before the red proof': /\*\*Before the red proof\.\*\*.* Run `find` with the files the evidence points at, and `show` each rule about the behavior reported or that the fix may reach/,
    'the defect is a rule broken': /the defect is that rule broken, and the name of the regression test opens with its id/,
    'R5 what a rule promises is no defect to fix': /One promises what the report calls a defect, or no fix within the limits keeps it: HALT `rule-change`, a condition that exists only with the rule book on/,
    'R5 the next step is the decision': /The next step is the user's decision: the rule stands and there is no defect, or the promise changes, which `gen-spec` records/,
    'the others are preserved': /The other promises go in `## Preservation`, by id/,
    'R3 a rule broken by the fix is a failed attempt': /judge each rule under REACHED by the lines of the fix\. A broken one is a failed attempt, as any broken `Preservation` property/,
    'only what the fix changed is written': /Take out a `Broken:` that the fix made false, or leave in it only the case that is still broken, and add the regression test to the rule's `Proof:`\. In an `undecided` rule that the fix made false, write what the code does now, without its old `Question:`\. A rule whose words change here, `Broken:` included, loses its `Checked:`\. Nothing else in the file changes/,
    'the file goes with the fix': /Run `check --base` on it\. The commit instruction takes the file with the fix; where git ignores it, the report passes on what the note of `check` says to do/,
    'the report names them': /names each rule reached, and how it ended/,
  },
  'In quick and prompt-pack': {
    'R5 a task that breaks a rule gets no pack': /A task that cannot keep a promise of theirs, with no decision of the user for it, gets no pack: say which rule, what it promises and what the task asks, and that `gen-spec` is where the user decides/,
    'the pack carries what its agent does not see': /because its agent does not see the rule book, each promise about what the task changes, word for word: its id, its sentence, its `Limits:` and its test/,
    'R5 the pack tells its agent to stop': /keep each one, run its test, change neither what that test checks nor `\.vibeflow\/rules\.md`, and stop and say so when the task cannot be done without breaking one/,
    'the other rules of the files give their tests': /The other rules of the same files give only their tests, in the section on how to run and test/,
    'a rule the spec replaces goes as decided': /A rule that the spec changes or takes out goes as that line of the spec/,
    'R4 the reply names what is no promise': /The reply names the rules the pack carries, and each one that is `undecided` or has `Broken:`/,
  },
};

test('R2 R3 R4 R5 the two pages say each clause the workflows rest on, once and where it is read', () => {
  const broken = [];
  for (const [name, table] of [['rule-book.md', { ...CLAUSES, 'Reading it': { 'one that only the main checkout has is brought': BROUGHT } }], ['keep-rules.md', KEEP]]) {
    for (const [heading, clauses] of Object.entries(table)) {
      const said = flat(under(page(name), heading));
      for (const [what, clause] of Object.entries(clauses)) {
        const times = [...said.matchAll(new RegExp(clause.source, 'g'))].length;
        if (times !== 1) broken.push(`${name}, ${heading}: ${what} (${times})`);
      }
    }
  }
  assert.deepEqual(broken, []);
});

test('R3 R5 what a broken rule is, and what is not a way out of it, is the same in the two pages', () => {
  const implement = flat(under(page(), SECTIONS.implement));
  const keep = flat(under(page('keep-rules.md'), 'Kept or broken'));
  for (const sentence of [
    'A rule is broken when a case its sentence promises no longer holds, whatever its test says.',
    'The code is what gets fixed: the sentence, the `Limits:` and the test stay, and no `Broken:` is written to let a change through.',
    'A test may follow a name or a call that the work changes, as long as it still checks the same.',
  ]) {
    assert.ok(implement.includes(sentence), `rule-book.md: ${sentence}`);
    assert.ok(keep.includes(sentence), `keep-rules.md: ${sentence}`);
  }
});

test('the id in the name of a test is the whole one, also where the name is a function\'s', () => {
  const [, tests] = steps(under(page(), SECTIONS.implement));
  const [id] = /[\w-]+\.R\d+/.exec(tests);
  const [name] = /test_\w+/.exec(tests);
  assert.ok(name.startsWith(`test_${id.replace(/[^A-Za-z0-9]/g, '_')}_`), `${name} opens with ${id}`);
});

// -------------------------------------------------------------------- in the loop

test('in the loop the orchestrator asks at the opening and writes after the last audit; the executor does not touch the file', () => {
  const orchestrator = read(`${KIT}/orchestrator.md`);
  const [, , , ok] = steps(under(orchestrator, 'Opening'));
  assert.match(ok, /With the rule book on, what `rule-book\.md` asks before the code goes in the same message, and, with the OK, `\.vibeflow\/rules\.md` and the specs of the parts are committed before the first dispatch[^.]*git does not ignore it/);
  const [probes] = steps(under(orchestrator, 'Ending: company mode'));
  const write = probes.indexOf('With the rule book on, write it now, from the specs of all parts');
  assert.ok(write > probes.indexOf('leaves the suite now') && write < probes.indexOf('run the suite and the type checker again'), probes);
  const commits = flat(under(orchestrator, 'Round commits'));
  assert.match(commits, /Without the OK to commit[^.]*\. With the rule book on, it is written before that stop whatever the verdict[^.]*from the spec of the part that ran/);
  const briefings = flat(read(`${KIT}/briefings.md`).split('## Executor')[0]);
  assert.match(briefings, /With the rule book on \(`\.vibeflow\/rules\.md` with the line `<!-- vibeflow:rules -->`\), [^.]*whole id/);
  assert.match(briefings, /names the tests that go, those of the old rules that the spec's `## Rule book` replaces or takes out, except one that another rule names/);
  assert.match(briefings, /`\.vibeflow\/rules\.md` under "does not change"/);
});

test('R3 R5 in the loop the old rules are in the briefing, the file is locked, and a broken one is neither triaged nor decided by default', () => {
  const orchestrator = read(`${KIT}/orchestrator.md`);
  const briefings = flat(read(`${KIT}/briefings.md`).split('## Executor')[0]);
  assert.match(briefings, /It also carries, by id and with its sentence and `Limits:`, each old rule that `rule-book\.mjs find` gives for the files of the perimeter and that the part may reach, as a promise to keep, other than one that is `undecided` or already has `Broken:`;/);

  const dispatch = steps(under(orchestrator, 'Executor briefing'))[5];
  assert.match(dispatch, /With the rule book on, record `\.vibeflow\/rules\.md` in the same ledger too/);
  const outside = steps(under(orchestrator, 'Outside check'))[2];
  assert.match(outside, /With the rule book on, check `\.vibeflow\/rules\.md` too: only the ending writes it, so a change in it is undone/);
  const [probes] = steps(under(orchestrator, 'Ending: company mode'));
  assert.match(probes, /then lock it again: a `Decision:` line that cites its new hash, and `scripts\/rules-lock\.mjs record \.vibeflow\/rules\.md <ledger>`/);

  const [route] = steps(under(orchestrator, 'Fix loop'));
  assert.match(route, /With the rule book on, so does an old rule that this part broke, or an earlier one\. When the spec itself asks for the break, it waits for the user: no amendment and no declared default changes an old promise\./);
  assert.match(route, /With the rule book on, a limit added to a rule takes its `Approved:` away until the user says yes to the new words\./);
  const discipline = flat(under(orchestrator, 'Orchestrator discipline'));
  assert.match(discipline, /With the rule book on, a reply that stops the loop before its ending also names the approved rules of the parts that ended, which are not in the file yet: the ending writes them when the loop goes on, and `implement`, from their specs, when it does not\./);

  const body = read(`${KIT}/pr-body.md`);
  const section = /\n## Rule book\n\n<!-- ([\s\S]*?) -->\n([\s\S]*?)(?=\n## )/.exec(body);
  assert.ok(section, 'pr-body.md has "## Rule book"');
  assert.match(section[1], /^only with the rule book on; without it, this section leaves the body\. from: /);
  for (const what of ['entered', 'changed', 'left', 'stayed out', 'reached and kept']) assert.ok(section[2].includes(what), `the section says what ${what}`);
});

test('no text still says that no workflow reads, writes or enforces the rule book', () => {
  for (const path of ['MANUAL.md', 'CONTRIBUTING.md', 'docs/install.md', 'plugins/vibeflow/README.md', `${KIT}/README.md`, `${KIT}/rule-book.md`, `${KIT}/keep-rules.md`]) {
    const text = flat(read(path));
    assert.doesNotMatch(text, /no workflow (reads|writes|stops|enforces)\b/i, path);
    assert.doesNotMatch(text, /nenhum comando (ainda )?(o )?(lê|escreve|usa|barra)|still kept by hand|ainda escrito à mão|no step yet|not enforced yet/i, path);
  }
});

// ------------------------------------------------- a delivery in the page's forms, closed

const STORE = (name = 'list') => [
  'export function add(tasks, task) {', '  tasks.push(task);', '}', '',
  `export function ${name}(tasks) {`, '  return tasks.sort(byDue);', '}', '',
  'export function close(tasks) {', '  tasks.length = 0;', '}', '',
].join('\n');
const TESTS = (...names) => names.map((name) => `test('${name}', () => {});\n`).join('');

const block = (heading, sentence, fields) => [`## ${heading}`, '', sentence, '', ...Object.entries(fields).map(([label, value]) => `- ${label}: ${value}`), ''].join('\n');
const OLD = {
  first: ['late-first.R1 Overdue first', 'For every set of tasks, the overdue ones come first.', {
    Source: 'the PRD late-first, section "Behaviors"', Covers: 'src/store.js «export function list(tasks)»',
    Proof: 'test/store.test.js «late-first.R1 overdue first»', Status: 'active', Approved: 'maintainer, 2026-12-24, in discover',
  }],
  add: ['todos-04 A new task stays', 'For every new task, the list keeps it.', {
    Source: 'issue 12', Covers: 'src/store.js «export function add(tasks, task)»',
    Proof: 'test/store.test.js «todos-04 keeps it»', Status: 'active', Approved: 'maintainer, 2026-12-20, in review',
  }],
  close: ['store-07 The list closes', 'For every end of day, the list closes by itself.', {
    Source: 'issue 7', Covers: 'src/store.js «export function close(tasks)»',
    Proof: 'test/store.test.js «store-07 closes»', Status: 'active', Approved: 'maintainer, 2026-12-20, in review',
  }],
  kept: ['import-03 The order of arrival', 'For every task that arrives, it goes to the end.', {
    Source: 'the code', Covers: 'src/store.js «export function add(tasks, task)»', Proof: 'none: no test looks at the order', Status: 'undecided',
  }],
};
const written = (...rules) => ['# Rules', MARK, '', '# Tasks', '', ...rules.map((rule) => block(...rule))].join('\n');

// The lines of the page's `## Rule book` example, by what each one does to the old rule.
function fates() {
  const example = /```markdown\n## Rule book\n\n([\s\S]*?)```/.exec(under(page(), SECTIONS['gen-spec']).replace(/^ {3}/gm, ''));
  assert.ok(example, 'the page shows the section the spec gets');
  const lines = example[1].trim().split('\n').map((line) => /^- ([\w.-]+): (replaced by R\d+\.|leaves\.|promised as it is\.|says "[^"]+\.") Decision: (.+)$/.exec(line));
  assert.ok(lines.every(Boolean), example[1]);
  return Object.fromEntries(lines.map(([, id, what, decision]) => [/\w+/.exec(what)[0], { id, what, decision }]));
}

test('R4 a delivery in the forms the page shows closes with a clean check --base', () => {
  const { replaced, says, leaves, promised } = fates();
  const gone = (rule, decision) => {
    const { Covers, Proof, ...kept } = rule[2];
    return [rule[0], rule[1], { ...kept, Status: 'revoked', Decision: decision }];
  };
  withSandbox((box) => {
    box.write('src/store.js', STORE());
    box.write('test/store.test.js', TESTS('late-first.R1 overdue first', 'todos-04 keeps it', 'store-07 closes'));
    box.write(BOOK, written(OLD.first, OLD.add, OLD.close, OLD.kept));
    box.git('add', '-A');
    box.git('commit', '-q', '-m', 'before');
    const base = box.git('rev-parse', 'HEAD').trim();
    box.write('src/store.js', STORE('sorted').replace(/export function close[\s\S]*/, ''));
    box.write('test/store.test.js', TESTS('pin-task.R2 the pinned one comes first', 'todos-04 keeps it'));
    box.write(BOOK, written(
      gone(OLD.first, replaced.decision),
      ['pin-task.R2 The pinned one first', 'For every set of tasks, the pinned one comes first, then the overdue ones.', {
        Source: 'the PRD pin-task, section "Behaviors"', Limits: 'says nothing about two pinned tasks',
        Covers: 'src/store.js «export function sorted(tasks)»', Proof: 'test/store.test.js «pin-task.R2 the pinned one comes first»',
        Status: 'active', Approved: 'maintainer, 2026-12-25, in gen-spec', Supersedes: 'late-first.R1',
      }],
      [OLD.add[0], /"([^"]+)"/.exec(says.what)[1], { ...OLD.add[2], Decision: says.decision }],
      gone(OLD.close, leaves.decision),
      [OLD.kept[0], OLD.kept[1], { ...OLD.kept[2], Source: 'maintainer, 2026-12-25, in gen-spec', Status: 'active', Approved: 'maintainer, 2026-12-25, in gen-spec', Checked: 'another session, 2026-12-25, at 1a2b3c4', Decision: promised.decision }],
    ));
    const result = runScript('rule-book.mjs', ['check', box.repo, '--base', base], box.env());
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /3 active, 0 undecided, 2 revoked/);
  });
});
