// `analyze --rules [<area>]`, which writes what an area of the product already does into the rule
// book: what its page makes a session do, one clause each, and what the skill of the three editions
// keeps outside the mode. Whether a model follows the text is measured with sessions, not here.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { EDITIONS, rulesMode, skill } from './analyze-teach-text.mjs';
import { LOOP_DIR, runScript, withSandbox } from './loop-helpers.mjs';

const MARK = '<!-- vibeflow:rules -->';
const flat = (text) => text.replace(/\s+/g, ' ');
const kit = (name) => readFileSync(join(LOOP_DIR, name), 'utf8');

// The text of a "## Step" of the page, up to the next one.
function step(title) {
  const text = rulesMode();
  const from = text.indexOf(`\n## ${title}\n`);
  assert.notEqual(from, -1, `the page has "## ${title}"`);
  const end = text.indexOf('\n## ', from + 1);
  return flat(text.slice(from, end === -1 ? undefined : end));
}

const CLAUSES = {
  'Step 1: The rule book': {
    'a book that is on is written to': /It is on, with the line `<!-- vibeflow:rules -->`: go on/,
    'one that only the main checkout has is brought': /In a linked worktree, one that only the main checkout has is copied here first/,
    'none is created, where the script looks for it, and the reply says what that turns on': /There is none: Step 4 creates it, at the root of the repository, .* From then on every workflow reads it, and the reply says so/,
    'one that is off is not turned on by itself': /It is there without the line: .* Say that the line turns it on for every workflow, and stop/,
  },
  'Step 2: The area, counted before it is read': {
    'the script counts': /rule-book\.mjs size <project root> <place>\.\.\.` counts the lines written by hand/,
    'R2 what one run maps': /One run maps up to 2,000 lines/,
    'the limit holds with no script': /Where the script cannot run, estimate the lines and keep the limit/,
    'with no area no code is opened': /\*\*With no area\*\*, count the paths of the Structural Units of `index\.md` and answer without opening any code/,
    'with no area, what it says': /each area with its lines, how many runs it takes and the rules it has; where to start and why; the command to type; and what already waits for the user/,
    'a large project is not mapped whole': /A large project is not mapped whole, not even little by little/,
    'an area may be a subject': /a subject in words: `--rules "[^"]+"`/,
    'R2 the places of an area are found with none of them opened': /Find those places by their names, by search and in `index\.md`, and open none before the count: for a subject, where it starts \([^)]*\) and what decides something in it; for a path, the few places outside it that decide what it does/,
    'a block is counted by the line a search hits': /Of a file that is only partly about it, count the blocks: the line that a search hits is enough to name one/,
    'R2 over the limit it stops, with no look at the code': /\*\*Over 2,000 lines\*\*, stop with none of its code opened, not even to choose: show the parts that `size` lists, or subjects that fit by the names and the documents/,
    'within it, it goes on with no question': /\*\*Within it\*\*, say in one line which files, how many lines and that the run is long, and go on without asking/,
  },
  'Step 3: Read': {
    'the reading around the area has a ceiling': /Around it, at most twice its lines, and then write with what you have/,
    'a test is found by its name': /A test by its name: list the names in the test files that mention the area, and open only the one you are going to quote/,
    'a promise that has a rule gets no other': /A promise that has a rule gets no second one, and only the reading of Step 5 gives other words to one that waits for the user/,
    'a promise the code already breaks is told, and not written over': /One in force that the code does not keep stays as it is too: it opens what waits for them, and hotfix, with its id, is the way out/,
    'a defect that is gone leaves the rule': /A `Broken:` whose defect is gone from the code leaves its rule/,
  },
  'Step 4: Write the rules': {
    'what a rule is about': /One rule per promise: what a person who uses or runs the product would notice if it stopped being true/,
    'the rule is in the language of the project': /in words that the code can show to be true or false, and in the project's language, even when the conversation is in another/,
    'a limit does not hide a decision': /`Limits:` has what a reader would take for granted and the code does not do\. One that would surprise who uses the product is a `Question:`, and not a limit/,
    'a rule is short enough to be approved': /One or two sentences are enough: what asks for more is another rule, or a limit of this one/,
    'ids go on from the highest': /The id is a short name of the area and a number, `invoices\.R1`, going on from the highest there/,
    'R3 every rule enters undecided, with no approval': /`Status: undecided`, whatever the source, and no `Approved:`/,
    'a document the code does not follow': /\*\*A document promises one thing and the code does another\*\*: the sentence is the document's, and `Broken:` says what the code does, with its `path:line`/,
    'what nothing written settles': /\*\*Nothing written settles it\*\*.*: the sentence is what the code does, and `Question:` has the readings, each with where it comes from/,
    'a comment and a test are no source of their own': /A comment and a test are the code: `the code`/,
    'both sides are read': /Only what you read on both sides is a `Broken:` or a `Question:`/,
    'a run cut halfway leaves what it wrote': /Write each subject as soon as it is ready, so that a run cut halfway leaves what it wrote and the next one goes on from there/,
    'the file is checked': /Then run `check` and fix what it says of these rules/,
  },
  'Step 5: What goes to the user': {
    'every open rule, and every promise the code breaks unseen, the most serious first': /\*\*What waits for them\*\*: every `undecided` rule with `Broken:` or `Question:`, and every one in force that the code does not keep and that has no `Broken:` that says it, the most serious first/,
    'few to promise, the ones that cost most': /\*\*What to promise now\*\*: up to ten of the other `undecided` ones, the ones whose break costs most and cannot be undone/,
    'what was refused does not come back, in either list': /An `undecided` rule with a `Decision:` already got a no, and is in neither list/,
    'R4 another session reads them before the user does': /Before the user sees them, a session that did not write them reads against the code what each one says of it, in its sentence, its `Limits:` or its `Broken:`, because a yes to those words makes them a promise/,
    'R4 a reading of code that changed since is not one': /One with a `Checked:` was read already, unless `find --base`, with the commit named there, has it under `REACHED`/,
    'only what goes to the user is read again': /The rest wait unread, because reading them all costs as much as writing them did/,
    'who checks changes nothing': /Change no file and run nothing of the project/,
    'the correction is checked too': /Read each line it quotes, and take the words that the code confirms\./,
    'a case that was forgotten does not make the sentence longer': /A case it found goes in `Limits:` or in `Question:`, as in Step 4, when the promise holds without it, so that the sentence stays short enough to be read and approved/,
    'what the two do not agree on is not offered': /A sentence the two of you do not agree on is not offered/,
    'R4 who was read says so': /A rule read this way gets `Checked: another session, <date>, at <commit>`/,
    'R4 with no other session it is said': /With no subagent, read them once more yourself, leave `Checked:` out and say that no other session read them/,
  },
  'Step 6: The reply': {
    'in the words of who uses the product': /In the user's language and in the words of who uses the product, with no code, in this order/,
    'R3 a translation is said to be one': /When the rule book is in another language, say that these sentences translate the ones written there, and that a yes covers what they mean/,
    'what waits for the user comes first': /\*\*What waits for them\*\*, numbered: what happens today, what a document says or a person would expect, and each way to settle it, the recommended one first, in the words the rule would have and with what it does not promise\. The five most serious in full, the others by id and title/,
    'the yes is for the words shown': /\*\*What to promise now\*\*: each rule with its id, its whole sentence and what it does not promise/,
    'what was left out is said, and what only waits for its fix': /What the area does that got no rule, what was not read, and by id the promises with a `Broken:`, which wait for their fix and not for an answer, and the ones whose `Broken:` left in this run, which stop a change again/,
  },
  'Step 7: The answers': {
    'R3 an answer reaches its own rule alone': /Each answer changes its rule and nothing else/,
    'silence is not approval': /Silence is not approval/,
    'R3 no rule enters into force with words nobody showed': /a yes covers only words that were shown: an answer about a rule given by id and title, or one that asks for other words, first gets the words and what they do not promise, and waits for the yes to them/,
    'a defect is promised, broken until another workflow fixes it': /\*\*It is a defect\*\*: the sentence says what they want, `Question:` leaves, and `Broken:` has what the code does until it is fixed, by hotfix with the rule's id, or by gen-spec when it is more than a fix/,
    'the code is right': /\*\*The code is right\*\*: the sentence says what the code does, and `Broken:` or `Question:` leaves\. So does, from `Source:`, the document that says otherwise: name it in the reply/,
    'a yes to what was offered': /\*\*A yes to one of what to promise\*\*: its words stay/,
    'a no stays written': /\*\*A no to a promise\*\*: it stays `undecided`, with the date and the reason in `Decision:`, and is not offered again/,
    'no answer changes nothing': /\*\*No answer\*\*: it stays as it is, and comes back in the next run/,
    'a promise in force changes only with a decision that is written': /\*\*A promise already in force\*\* changes as `rule-book\.md` says\. It is a defect: its words stay, `Broken:` comes in, and `Decision:` has the date and who said so\. The code is right: a new rule, a promise like the first three, says what the code does and has `Supersedes:`, and the old one is revoked, with its `Decision:`\. Its test stays, because no code changes here: `check` names it, and so does the reply/,
    'what a yes writes': /The first three are promises now: `Status: active`, `Approved: maintainer, <date>, in analyze`, and the same in `Source:`, after the document that says it or in the place of `the code`/,
    'R4 who read the old words did not read the new ones': /What was changed after the reading loses its `Checked:`/,
    'the answers end in a check, and in what nobody else read': /Then run `check`, with `--base HEAD` when git has the rule book, and say what each answer did, which of the new promises no other session read, and what still waits/,
  },
};

test('the page of the mode says each clause it rests on, once and in its step', () => {
  const broken = [];
  for (const [title, clauses] of Object.entries(CLAUSES)) {
    const said = step(title);
    for (const [what, clause] of Object.entries(clauses)) {
      const times = [...said.matchAll(new RegExp(clause.source, 'g'))].length;
      if (times !== 1) broken.push(`${title}: ${what} (${times})`);
    }
  }
  assert.deepEqual(broken, []);
});

test('R2 the area is counted before any step that reads, and the stop comes before them', () => {
  const text = rulesMode();
  const at = (what) => {
    const index = text.indexOf(what);
    assert.notEqual(index, -1, what);
    return index;
  };
  assert.ok(at('**Over 2,000 lines**, stop with none of its code opened') < at('\n## Step 3: Read\n'));
  assert.ok(at('No code\nchanges in this mode, and nothing of the project runs.') < at('\n## Step 1'));
});

test('what the page sends the session to read is there, and its fields are the ones of the format', () => {
  const book = kit('rule-book.md');
  const [, named] = /the sections ((?:"[^"]+"(?:, | and )?)+)/.exec(flat(rulesMode()));
  const sections = [...named.matchAll(/"([^"]+)"/g)].map(([, name]) => name);
  assert.ok(sections.length >= 3, named);
  for (const name of sections) assert.ok(book.includes(`\n## ${name}\n`), `rule-book.md has "## ${name}"`);
  const known = new Set([...book.matchAll(/^\| `(\w+:)`/gm)].map(([, field]) => field));
  for (const [, field] of rulesMode().matchAll(/`([A-Z]\w+:)[^`]*`/g)) assert.ok(known.has(field), `rule-book.md describes ${field}`);
});

test('every edition says in its description that the mode is there', () => {
  for (const edition of Object.keys(EDITIONS.analyze)) {
    const [, front] = /^---\n([\s\S]*?)\n---\n/.exec(skill('analyze', edition));
    assert.match(flat(front), /description: .*With --rules, writes what one area of the product already does into the rule book\./, edition);
  }
});

test('R1 every other mode leaves the rule book as it is, in every edition', () => {
  for (const edition of Object.keys(EDITIONS.analyze)) {
    const text = flat(skill('analyze', edition));
    assert.match(text, /### rules\.md The rule book, when there is one: what the user approved\. Only `--rules` writes in it, and every other mode, `--fresh` included, leaves it byte for byte\./, edition);
    assert.match(text, /`--interactive` composes with every mode but `--rules`, which asks its own questions/, edition);
    // What says how much --fresh rebuilds, the usage and the rule for what others wrote.
    const all = text.split(/(?<=\.) /).filter((sentence) => sentence.includes('--fresh') && /rebuilds? everything|complete rebuild/i.test(sentence));
    assert.equal(all.length, 2, `${edition}: ${all.join('\n')}`);
    for (const sentence of all) assert.match(sentence, /(?: and| but) the rule book\.$/, edition);
    assert.match(text, /- `--rules \[<area>\]` → rules mode; phases 1–5 don't run\. Without an existing `\.vibeflow\/index\.md`, stop/, edition);
  }
});

test('a rule book in the forms the page asks for closes with a clean check, and says what waits for the user', () => {
  const rule = (id, fields) => [`## ${id} A title`, '', 'For every invoice, the total is the sum of its lines.', '', ...Object.entries(fields).map(([label, value]) => `- ${label}: ${value}`), ''].join('\n');
  const Covers = 'src/invoice.js «export function total(lines)»';
  withSandbox((box) => {
    box.write('src/invoice.js', 'export function total(lines) {\n  return lines.length;\n}\n');
    box.write('.vibeflow/rules.md', ['# Rules', MARK, '', '# Invoices', '',
      rule('invoices.R1', { Source: 'the code', Covers, Proof: 'none: no test adds two lines', Status: 'undecided', Checked: 'another session, 2026-12-25, at 1a2b3c4' }),
      rule('invoices.R2', { Source: 'docs/guide.md, "Totals"', Covers, Status: 'undecided', Broken: 'it counts the lines, `src/invoice.js:2`' }),
      rule('invoices.R3', { Source: 'the code', Covers, Status: 'undecided', Question: 'an empty invoice adds up to zero (the code) or is refused (docs/guide.md, "Empty")?' }),
      rule('invoices.R4', { Source: 'docs/guide.md, "Totals"', Covers, Status: 'active', Approved: 'maintainer, 2026-12-25, in analyze', Broken: 'it counts the lines, `src/invoice.js:2`' }),
    ].join('\n'));
    box.git('add', '-A');
    const result = runScript('rule-book.mjs', ['check', box.repo], box.env());
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /1 active, 3 undecided, 0 revoked; 0 finding/);
    assert.match(result.stdout, /undecided, with something only the user can settle: invoices\.R2, invoices\.R3$/m);
    assert.doesNotMatch(result.stdout, /other fields/);
  });
});

test('an answer about a promise already in force, in the form the page asks for, passes the lock, and one with no decision does not', () => {
  const rule = (id, sentence, fields) => [`## ${id} A title`, '', sentence, '', '- Source: docs/guide.md, "Totals"', ...fields, ''].join('\n');
  const book = (...rules) => ['# Rules', MARK, '', '# Invoices', '', ...rules].join('\n');
  const kept = ['- Covers: src/invoice.js «export function total(lines)»', '- Proof: none: no test adds two lines'];
  const active = ['- Status: active', '- Approved: maintainer, 2026-12-20, in analyze'];
  const [says, does] = ['The total adds every line.', 'The total is the number of lines.'];
  const [Broken, Decision] = ['- Broken: it counts the lines, `src/invoice.js:2`', '- Decision: 2026-12-25, maintainer, in analyze: the total is wrong'];
  withSandbox((box) => {
    box.write('src/invoice.js', 'export function total(lines) {\n  return lines.length;\n}\n');
    box.write('.vibeflow/rules.md', book(rule('invoices.R1', says, [...kept, ...active])));
    box.git('add', '-A');
    box.git('commit', '-q', '-m', 'the promise');
    const answered = (...rules) => {
      box.write('.vibeflow/rules.md', book(...rules));
      return runScript('rule-book.mjs', ['check', box.repo, '--base', 'HEAD'], box.env());
    };
    const defect = answered(rule('invoices.R1', says, [...kept, ...active, Broken, Decision]));
    assert.equal(defect.status, 0, defect.out);
    const right = answered(rule('invoices.R2', does, [...kept, ...active, '- Supersedes: invoices.R1']), rule('invoices.R1', says, ['- Status: revoked', Decision]));
    assert.equal(right.status, 0, right.out);
    assert.equal(answered(rule('invoices.R1', says, [...kept, ...active, Broken])).status, 1);
    assert.equal(answered(rule('invoices.R1', does, [...kept, ...active])).status, 1);
  });
});
