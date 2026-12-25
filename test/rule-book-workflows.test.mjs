// The rule book in gen-spec, implement and the loop: who turns nothing on sees nothing, the user
// approves before the code, and what was approved is written at the end, proven.
//
// The skills carry only the condition and the pointer; the text lives once, in the kit's
// `rule-book.md`. These tests hold the clauses that text rests on, so a cut or a rewording that
// drops one shows here. The last one writes by hand a delivery in the forms the page shows and
// closes it with `rule-book.mjs check --base`. What a model does with the text is measured apart.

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
    page: { 'gen-spec': '${CLAUDE_SKILL_DIR}/../implement/loop/rule-book.md', implement: '${CLAUDE_SKILL_DIR}/loop/rule-book.md' },
  },
  cursor: {
    path: (workflow) => `cursor/skills/vibeflow-${workflow}/SKILL.md`,
    page: { 'gen-spec': '.cursor/skills/vibeflow-implement/loop/rule-book.md', implement: '.cursor/skills/vibeflow-implement/loop/rule-book.md' },
  },
  copilot: {
    path: (workflow) => `copilot/github/prompts/vibeflow-${workflow}.prompt.md`,
    page: { 'gen-spec': '.github/vibeflow/loop/rule-book.md', implement: '.github/vibeflow/loop/rule-book.md' },
  },
};
const SECTIONS = { 'gen-spec': 'In gen-spec', implement: 'In implement' };

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const flat = (text) => text.replace(/\s+/g, ' ').trim();
const page = () => read(`${KIT}/rule-book.md`);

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
  const target = EDITIONS[edition].page[workflow];
  assert.equal(text.split(target).length - 1, 1, `${edition} ${workflow} names ${target} once`);
  const blocks = text.split(/\n(?:[ \t]*\n|(?=\d+\. ))/);
  return { text, block: flat(blocks.find((block) => block.includes(target))), target };
}

// ------------------------------------------------------------------ in the skills

test('R1 gen-spec and implement open the page only with the file and the mark line, in every edition', () => {
  for (const workflow of ['gen-spec', 'implement']) {
    for (const edition of Object.keys(EDITIONS)) {
      const label = `${edition} ${workflow}`;
      const { text, block, target } = pointer(edition, workflow);
      assert.match(block, /look for the line `<!-- vibeflow:rules -->` in `\.vibeflow\/rules\.md`, by its path and without reading the file whole\. When it is there, read/, `${label}: the condition comes before the reading`);
      assert.ok(block.indexOf(MARK) < block.indexOf(target), `${label}: the condition comes first`);
      assert.match(block, /Without `\.vibeflow\/rules\.md` or the line, nothing here changes\.$/, `${label}: and says what happens without it`);
      assert.match(block, /whatever the state of the knowledge base/i, `${label}: the rule book does not depend on analyze`);
      assert.match(block, /Without that page, the loop kit is not installed: say so with the install hint above, say that the rule book was left out/, `${label}: a rule book that is on is never left out in silence`);
      const rest = flat(text).replace(block, '');
      for (const [sentence] of rest.matchAll(/[^.]*\b(?:rule book|rules\.md)\b[^.]*\./gi)) {
        assert.match(sentence, /With the rule book on/, `${label}: a sentence about it outside the pointer is conditional: ${sentence}`);
      }
    }
  }
});

// A note on where one host finds the kit is that host's business, not a difference in the rule.
const HOST_NOTE = / \([^)]*\b(?:OpenCode|Codex|Hermes|Cursor|Copilot)\b[^)]*\)/g;

test('the pointer names a section the page has, and the three editions say the same', () => {
  for (const [workflow, heading] of Object.entries(SECTIONS)) {
    under(page(), heading);
    const said = Object.keys(EDITIONS).map((edition) => {
      const { block, target } = pointer(edition, workflow);
      assert.ok(block.includes(`"${heading}"`), `${edition} ${workflow} names "${heading}"`);
      return block.replace(target, '<page>').replace(HOST_NOTE, '');
    });
    assert.equal(new Set(said).size, 1, `${workflow}: ${said.join('\n')}`);
  }
});

test('gen-spec reads it before the draft, and implement before the plan, and writes it before the final message', () => {
  for (const edition of Object.keys(EDITIONS)) {
    const spec = read(EDITIONS[edition].path('gen-spec'));
    const at = spec.indexOf(EDITIONS[edition].page['gen-spec']);
    assert.ok(spec.indexOf('## Before writing the spec') < at && at < spec.indexOf('### PRD Validation Gate'), `${edition} gen-spec`);
    const implement = read(EDITIONS[edition].path('implement'));
    const read2 = implement.indexOf(EDITIONS[edition].page.implement);
    assert.ok(implement.indexOf('## Phase 2') < read2 && read2 < implement.indexOf('## Phase 3'), `${edition} implement reads it in phase 2`);
    const finish = flat(under(implement, 'Phase 8: Finish'));
    assert.match(finish, /^With the rule book on, write it first, as its page says\./, `${edition} implement writes it in phase 8`);
  }
});

// -------------------------------------------------------------------- in the page

// What the page makes a session do, one clause each, by where it is said.
const CLAUSES = {
  'In gen-spec': {
    'R2 the rules of the files are looked for': /run `find` with their paths, and `show` each rule/,
    'the sentence is in the language of the rule book': /Each sentence, and its `Limits:`, is in the language of the project and of the rule book/,
    'R2 a behavior of the PRD is always a rule': /Each behavior of the PRD in the spec's scope is a rule, even where a scenario would do or the self-check would send it back to one/,
    'an id the rule book has is not taken again': /An id is never used again, so search the rule book for `## <slug>`, without a `-part-<n>`, before numbering: an active promise it holds keeps its number, its words and its `Approved:`, and a new one goes on from the highest/,
    'R2 an old rule that changes has its line in the spec': /Each old rule that the feature changes or takes out has a line in this section of the spec \(in a split one, the spec of the part that does it\)/,
    'the labels implement looks for are not translated': /The heading and the labels stay in English in any language/,
    'R2 the list comes before the save': /Before saving, show the user one list, in their language/,
    'R2 one list for a split spec': /for all the parts of a split spec/,
    'R2 only what is not approved': /with only what they have not approved/,
    'R2 an old rule with what it says, will say and why': /each old one that changes or leaves, with what it says today, what it will say and the reason/,
    'R3 the yes is for the words recorded': /A new sentence and a reason are shown in the very words the spec records, because those words are what the yes approves/,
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
    'R3 what is not approved is asked before the code': /without `Approved:`, or a line of its `## Rule book` without `Decision:`, goes to the user in a list/,
    'R3 what is refused leaves the spec': /What they refuse leaves it, and a check that still asks for it is settled with them before any code/,
    'R3 with nobody to ask': /With nobody to ask, a new rule is built and stays out of the rule book, and a change to an old one stops the work/,
    'the name of a test opens with the whole id': /opens with the whole id/,
    'the test of a rule that goes, goes': /The test of a rule that is replaced or leaves goes in the same work, unless another rule names it/,
    'nothing else in the file is edited': /Edit these blocks of the file and nothing else in it; it does not count in the budget/,
    'R4 each rule answers for itself': /Each rule answers for itself: a check still open, or the red test of another rule, keeps none of the others out/,
    'R4 approved and proven, word for word': /Each rule with `Approved:` that is proven gets its block[^.]*the sentence, `Source:`, `Limits:` and `Approved:` word for word/,
    'R4 what proven is': /Proven is its own test passed or, [^.]*the sentence read against the code \(`Proof: reading`\), and no finding of an audit that says the code breaks it, other than one fixed since or accepted as `limit`/,
    'the decisions of the spec are applied': /Each line of the spec's `## Rule book` whose change is done is applied as "Changing a rule" says, with its `Decision:` copied/,
    'an old promise stays while its replacement is out': /One replaced by a rule that stays out is not: the old promise stays, and so does its test, put back if this work took it out/,
    'a place that moved is updated': /A place that this work moved or renamed is updated in every rule that quotes it, and `Broken:` leaves a rule that this work fixed/,
    'the check has the start of the work as its base': /`check --base <commit>` with the commit the work started from/,
    'only its own rules are fixed': /what it says of the others goes in the reply as it is/,
    'the reply goes through the spec': /The script does not see a rule that was never written, so go through the spec/,
    'the reply says why a rule stayed out': /stayed out, with the reason: no approval, no proof yet, or a finding that says the code breaks it/,
    'who writes in the loop': /In the loop, the orchestrator does step 1 at its opening and steps 3 to 5 at its ending, for the specs of all parts, and step 2 goes to the executor/,
    'R3 words changed after the yes are asked again': /a rule whose sentence or `Limits:` changed later, by an amendment or a declared default, loses its `Approved:` and is asked again, and with nobody to ask it stays out/,
    'a limit changed by the triage has a decision': /Only a `Limits:` that the triage changed keeps it, with a `Decision:` that has the date/,
    'what stayed out can still enter': /What stayed out, and work done without `implement`[^.]*is written later the same way, from its spec/,
  },
  'Changing a rule': {
    'a promise that changes is a new rule': /The promise changes: a new rule with `Supersedes:`, and the old one is revoked/,
    'a rule that leaves takes its places and its test': /Its `Covers:` and `Proof:` go, with the test, unless another rule names it/,
  },
  'A rule': {
    'an id is never used again': /An id is never used again/,
    'no person in a file that may be public': /No field names a person: a role stands for them/,
  },
};

test('R2 R3 R4 the page says each clause the two workflows rest on, once and where it is read', () => {
  const broken = [];
  for (const [heading, clauses] of Object.entries(CLAUSES)) {
    const said = flat(under(page(), heading));
    for (const [name, clause] of Object.entries(clauses)) {
      const times = [...said.matchAll(new RegExp(clause.source, 'g'))].length;
      if (times !== 1) broken.push(`${heading}: ${name} (${times})`);
    }
  }
  assert.deepEqual(broken, []);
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
  assert.ok(write > probes.indexOf('leaves the suite.') && write < probes.indexOf('Run the suite and the type checker again'), probes);
  const commits = flat(under(orchestrator, 'Round commits'));
  assert.match(commits, /Without the OK to commit[^.]*\. With the rule book on, it is written before that stop whatever the verdict[^.]*from the spec of the part that ran/);
  const briefings = flat(read(`${KIT}/briefings.md`).split('## Executor')[0]);
  assert.match(briefings, /With the rule book on \(`\.vibeflow\/rules\.md` with the line `<!-- vibeflow:rules -->`\), [^.]*whole id/);
  assert.match(briefings, /names the tests that go, those of the old rules that the spec's `## Rule book` replaces or takes out, except one that another rule names/);
  assert.match(briefings, /`\.vibeflow\/rules\.md` under "does not change"/);
});

test('no text still says that no workflow reads or writes the rule book', () => {
  for (const path of ['MANUAL.md', 'CONTRIBUTING.md', 'docs/install.md', 'plugins/vibeflow/README.md', `${KIT}/README.md`, `${KIT}/rule-book.md`]) {
    const text = flat(read(path));
    assert.doesNotMatch(text, /no workflow (reads|writes)\b/i, path);
    assert.doesNotMatch(text, /nenhum comando (ainda )?(o )?(lê|escreve|usa)|still kept by hand|ainda escrito à mão|no step yet/i, path);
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
};
const written = (...rules) => ['# Rules', MARK, '', '# Tasks', '', ...rules.map((rule) => block(...rule))].join('\n');

// The three lines of the page's `## Rule book` example, by what each one does to the old rule.
function fates() {
  const example = /```markdown\n## Rule book\n\n([\s\S]*?)```/.exec(under(page(), SECTIONS['gen-spec']).replace(/^ {3}/gm, ''));
  assert.ok(example, 'the page shows the section the spec gets');
  const lines = example[1].trim().split('\n').map((line) => /^- ([\w.-]+): (replaced by R\d+\.|leaves\.|says "[^"]+\.") Decision: (.+)$/.exec(line));
  assert.ok(lines.every(Boolean), example[1]);
  return Object.fromEntries(lines.map(([, id, what, decision]) => [/\w+/.exec(what)[0], { id, what, decision }]));
}

test('R4 a delivery in the forms the page shows closes with a clean check --base', () => {
  const { replaced, says, leaves } = fates();
  const gone = (rule, decision) => {
    const { Covers, Proof, ...kept } = rule[2];
    return [rule[0], rule[1], { ...kept, Status: 'revoked', Decision: decision }];
  };
  withSandbox((box) => {
    box.write('src/store.js', STORE());
    box.write('test/store.test.js', TESTS('late-first.R1 overdue first', 'todos-04 keeps it', 'store-07 closes'));
    box.write(BOOK, written(OLD.first, OLD.add, OLD.close));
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
    ));
    const result = runScript('rule-book.mjs', ['check', box.repo, '--base', base], box.env());
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /2 active, 0 undecided, 2 revoked/);
  });
});
