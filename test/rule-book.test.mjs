// rule-book.mjs, the reader of `.vibeflow/rules.md`: `find` gives the rules a change reaches without
// anyone opening the file whole, `show` prints a rule, and `check` says where the book no longer
// matches the code or, with --base, what was approved.
//
// The rules R1 to R4 of the spec are proven here with cases written or generated in the test, since
// the suite has no dependency: each generated case says, on failure, the text that broke it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { LOOP_DIR, SCRIPTS_DIR, hermeticEnv, runScript, withSandbox } from './loop-helpers.mjs';

const SCRIPT = 'rule-book.mjs';
const MARK = '<!-- vibeflow:rules -->';
const BOOK = '.vibeflow/rules.md';

const STORE = [
  'export function add(tasks, task) {',
  '  tasks.push(task);  // keeps the order',
  '  return tasks;',
  '}',
  '',
  'export function list(tasks, now) {',
  '  const open = tasks.filter((task) => !task.done);',
  '  return open.sort(byDue(now));',
  '}',
  '',
].join('\n');
const STORE_TEST = [
  "test('late-first.R1 overdue tasks come first', () => {",
  '  assert.deepEqual(list(tasks, now), expected);',
  '});',
  '',
  "test('todo.R1 a new task is kept', () => {",
  '  assert.equal(add([], task).length, 1);',
  '});',
  '',
].join('\n');

// One rule as a block of the book; a field set to null is left out.
function rule(id, fields = {}, { title = `Title of ${id}`, sentence = `For every case of ${id}, the promise holds.` } = {}) {
  const all = {
    Source: 'the PRD late-first, section "Behaviors"',
    Covers: 'src/store.js «export function list(tasks, now)»',
    Status: 'active',
    Approved: 'owner, 2026-12-24, in discover',
    ...fields,
  };
  const lines = Object.entries(all).filter(([, value]) => value !== null).map(([label, value]) => `- ${label}: ${value}`.trimEnd());
  return [`## ${id} ${title}`.trimEnd(), '', sentence, '', ...lines, ''].join('\n');
}

const book = (...rules) => ['# Rules', MARK, '', ...rules].join('\n');

const LIST_RULE = (fields = {}, words) => rule('late-first.R1', {
  Proof: 'test/store.test.js «late-first.R1 overdue tasks come first»', ...fields,
}, words);
const ADD_RULE = (fields = {}, words) => rule('todo.R1', {
  Covers: 'src/store.js «export function add(tasks, task)»', Proof: 'test/store.test.js «todo.R1 a new task is kept»', ...fields,
}, words);

// A repository with the store, its test and a book of two rules, all in the base commit.
function withBook(run, text = book(LIST_RULE(), ADD_RULE())) {
  return withSandbox((box) => {
    box.write('src/store.js', STORE);
    box.write('test/store.test.js', STORE_TEST);
    box.write(BOOK, text);
    box.git('add', '-A');
    box.git('commit', '-q', '-m', 'store and rule book');
    const base = box.git('rev-parse', 'HEAD').trim();
    const call = (...args) => runScript(SCRIPT, [args[0], box.repo, ...args.slice(1)], box.env());
    const edit = (path, from, to) => {
      const before = readFileSync(join(box.repo, path), 'utf8');
      assert.ok(before.includes(from), `${path} holds ${from}`);
      box.write(path, before.replace(from, () => to));
    };
    return run({ ...box, base, call, edit });
  });
}

// The rules listed under a heading of `find --base`, by id.
function section(output, name) {
  const from = output.split('\n').findIndex((line) => line.startsWith(`${name}:`));
  if (from === -1) return [];
  const rest = output.split('\n').slice(from + 1);
  const end = rest.findIndex((line) => /^[A-Z][A-Z ]+:/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).filter((line) => /^\S/.test(line)).map((line) => line.split(' ')[0]);
}

// ------------------------------------------------------------------ the format

test('an active rule may name a document that speaks of the code, or the code and who promised it', () => {
  for (const Source of ['docs/guide.md, "How the code adds a line"', 'the code; owner, 2026-12-25, in analyze']) {
    withBook(({ call }) => assert.equal(call('check').status, 0, Source), book(LIST_RULE({ Source }), ADD_RULE()));
  }
});

test('check passes on a sound book, with and without the list mark, and counts its rules', () => {
  const plain = LIST_RULE().replaceAll('\n- ', '\n').replace('\n\nSource:', '\nSource:');
  assert.doesNotMatch(plain, /^- /m);
  withBook(({ call }) => {
    const result = call('check');
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /2 active, 0 undecided, 1 revoked/);
  }, book(plain, ADD_RULE(), rule('old.R1', { Covers: null, Status: 'revoked', Decision: '2026-12-20, owner: nobody used it' })));
});

// Each case breaks one thing of the format: what check says, and the line it points at.
const MALFORMED = {
  'a block with fields and no id': [LIST_RULE().replace('## late-first.R1 ', '## '), /no id/, 4],
  'an id used twice': [`${ADD_RULE()}\n${ADD_RULE()}`, /todo\.R1: .*line 4/],
  'a field written twice': [LIST_RULE().replace('- Status: active', '- Status: active\n- Status: revoked'), /late-first\.R1: Status: .*twice/],
  'an empty field': [LIST_RULE({ Limits: '' }), /late-first\.R1: Limits: .*empty/],
  'no sentence': [LIST_RULE({}, { sentence: '' }), /late-first\.R1: no sentence/],
  'no Source:': [LIST_RULE({ Source: null }), /late-first\.R1: no Source:/],
  'no Covers:': [LIST_RULE({ Covers: null }), /late-first\.R1: no Covers:/],
  'a Covers: that names no place': [LIST_RULE({ Covers: ';' }), /late-first\.R1: Covers: .*empty/],
  'no Status:': [LIST_RULE({ Status: null }), /late-first\.R1: no Status:/],
  'a Status: outside the list': [LIST_RULE({ Status: 'done' }), /late-first\.R1: Status: .*done/],
  'an active rule with no source but the code': [LIST_RULE({ Source: 'the code' }), /late-first\.R1: active, and its Source: is only the code/, 8],
  'an active rule with no source but the code, in another writing': [LIST_RULE({ Source: 'The code.' }), /late-first\.R1: active, and its Source: is only the code/, 8],
  'an active rule with a question left in it': [LIST_RULE({ Question: 'does it hold with no date?' }), /late-first\.R1: active, and still has Question:/, 13],
  'revoked with no Decision:': [LIST_RULE({ Status: 'revoked', Covers: null, Proof: null }), /late-first\.R1: .*Decision:/],
  'a Decision: with no date': [LIST_RULE({ Decision: 'owner said so' }), /late-first\.R1: Decision: .*date/],
  'text after the fields, outside any of them': [`${LIST_RULE()}\nExcept on weekends.\n`, /late-first\.R1: .*no field/, 14],
  'text in a code fence, outside any field': [`${LIST_RULE()}\n\`\`\`\nid;name\n\`\`\`\n`, /late-first\.R1: .*no field/, 15],
  'a value cut by a blank line': [LIST_RULE().replace('- Status: active', '\n  test/store.test.js\n- Status: active'), /late-first\.R1: .*no field/, 11],
  'revoked and still with Covers:': [LIST_RULE({ Status: 'revoked', Proof: null, Decision: '2026-12-24, owner: gone' }), /late-first\.R1: .*Covers:/],
  'revoked and still with Proof:': [LIST_RULE({ Status: 'revoked', Covers: null, Decision: '2026-12-24, owner: gone' }), /late-first\.R1: .*Proof:/],
  'Supersedes: a rule that is not there': [LIST_RULE({ Supersedes: 'old.R9' }), /late-first\.R1: Supersedes: .*old\.R9/],
  'Supersedes: a rule still active': [`${LIST_RULE({ Supersedes: 'todo.R1' })}\n${ADD_RULE()}`, /late-first\.R1: Supersedes: .*todo\.R1/],
  'Supersedes: with no id in it': [LIST_RULE({ Supersedes: 'the older one' }), /late-first\.R1: Supersedes:/],
};

for (const [name, [text, expected, line]] of Object.entries(MALFORMED)) {
  test(`check fails on ${name}, on one line that says where`, () => {
    withBook(({ call }) => {
      const result = call('check');
      assert.equal(result.status, 1, result.out);
      const found = result.stdout.split('\n').filter((one) => expected.test(one));
      assert.equal(found.length, 1, `one line for it:\n${result.out}`);
      assert.match(found[0], line ? new RegExp(`^\\.vibeflow/rules\\.md:${line} `) : /^\.vibeflow\/rules\.md:\d+ /);
    }, book(text));
  });
}

// A rule under a heading of another level, or under none, is said, never dropped in silence.
const NOT_LEVEL_TWO = {
  'one #': book(LIST_RULE().replace('## ', '# ')),
  'three #, under an area': book('# Tasks\n', LIST_RULE().replace('## ', '### ')),
  'three #, under another rule': book(ADD_RULE(), LIST_RULE().replace('## ', '### ')),
  'no heading, at the top of the file': `${MARK}\n${LIST_RULE().replace('## late-first.R1 Title of late-first.R1', '**late-first.R1**')}`,
};

for (const [name, text] of Object.entries(NOT_LEVEL_TWO)) {
  test(`check fails on a rule whose heading has ${name}`, () => {
    withBook(({ call }) => {
      const result = call('check');
      assert.equal(result.status, 1, result.out);
      assert.match(result.stdout, /no id|there twice/);
    }, text);
  });
}

test('prose under a heading, an area heading and an example inside a code fence are not rules', () => {
  const header = ['## How to read this', '', 'One rule per block.', '', '```markdown', rule('example.R1', { Covers: 'nowhere.js' }), '```', '', '# Tasks', ''].join('\n');
  withBook(({ call }) => {
    const result = call('check');
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /1 active, 0 undecided, 0 revoked/);
    assert.equal(call('show', 'example.R1').status, 1);
    assert.doesNotMatch(call('show', 'late-first.R1').stdout, /# Billing/, 'an area heading ends the rule above it');
  }, book(header, `${LIST_RULE()}\n### Notes\n\nFree text about the rule.\n\n---\n`, '<!-- the end of the tasks -->\n\n# Billing\n\nWhat the customer pays.\n'));
});

test('a code fence left open hides no rule, and check names the ones a closed fence holds', () => {
  const stray = `${LIST_RULE()}\n\`\`\`\n`;
  withBook(({ call }) => {
    assert.match(call('find', 'src/store.js').stdout, /^todo\.R1 /m, call('check').out);
  }, book(stray, ADD_RULE()));
  withBook(({ call }) => {
    const result = call('check');
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /2 active/);
    assert.match(result.stdout, /in a code fence.*: example\.R1$/m);
  }, book(`\`\`\`markdown\n${rule('example.R1')}\`\`\`\n`, `${LIST_RULE()}\n### Notes\n\n~~~~js\n~~~\nlist([])\n~~~~\n`, ADD_RULE()));
});

test('a value and a sentence wrapped over lines are read whole, and a field the kit does not know is kept', () => {
  const wrapped = LIST_RULE({ Area: 'tasks', 'Área': 'tarefas', Covers: 'src/store.js «export function list(tasks,\n  now)»;\n  test/store.test.js' }, { sentence: 'For every list,\nthe `overdue\nones` come first.' });
  withBook(({ call }) => {
    const result = call('check');
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /other fields.*Area, Área/);
    assert.match(call('find', 'src/store.js').stdout, /For every list, the `overdue ones` come first\./);
    assert.match(call('show', 'late-first.R1').stdout, /^- Area: tasks$/m);
  }, book(wrapped));
});

test('check says how many rules have no test, are broken on record or have no Approved:, and still passes', () => {
  withBook(({ call }) => {
    const result = call('check');
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /no test: a\.R1, a\.R2\b/);
    assert.match(result.stdout, /by reading: a\.R3$/m);
    assert.match(result.stdout, /outside the repository: a\.R7$/m);
    assert.match(result.stdout, /broken on record: a\.R4\b/);
    assert.match(result.stdout, /never approved: a\.R5\b/);
  }, book(
    rule('a.R1'),
    rule('a.R2', { Proof: 'none: the screen has no test yet' }),
    rule('a.R3', { Proof: 'reading' }),
    rule('a.R4', { Proof: 'test/store.test.js', Broken: 'a tie comes in any order, issue 12' }),
    rule('a.R5', { Proof: 'test/store.test.js', Approved: null }),
    rule('a.R6', { Proof: 'test/store.test.js; reading' }),
    rule('a.R7', { Proof: 'outside: the monitor in the provider' }),
    rule('a.R8', { Proof: 'outside: the monitor in the provider; test/store.test.js' }),
  ));
});

// R1: a place passes only when it is there. Each case is a value of Covers: and of Proof:, and
// whether the place exists as written.
const PLACES = [
  ['src/store.js', true],
  ['`src/store.js`', true],
  ['./src/store.js', true],
  ['src/', true],
  ['src', true],
  ['.', true],
  ['src//store.js', true],
  ['src/./store.js «return tasks;»', true],
  ['src/store.js «return open.sort(byDue(now));»', true],
  ['src/store.js «tasks.push(task);»; src/store.js «return tasks;»', true],
  ['`src/store.js` «export function add(»', true],
  ['src/store.js «tasks.push(task);  // keeps the order»', true],
  ['src/store.js «tasks.push(task); // keeps the order»', false],
  ['outside: the alert rule in the provider', true],
  ['outside: the alert rule in the provider; src/store.js', true],
  ['outside:', false],
  ['readings.test.js', false],
  ['none.test.js', false],
  ['docs/A «b».md', false],
  ['src/Store.js', false],
  ['SRC/store.js', false],
  ['src/missing.js', false],
  ['reading; src/missing.js', false],
  ['none: no time; src/missing.js', false],
  ['src/store.js/none', false],
  ['src/store.js «no such text»', false],
  ['src/store.js «export function List(»', false],
  ['src/store.js «  return tasks; }»', false],
  ['src/store.js «»', false],
  ['src/store.js «return tasks; »', false],
  ['src/store.js «return tasks;', false],
  ['src «return tasks;»', false],
  ['src/store.js, test/store.test.js', false],
  ['../repo/src/store.js', false],
  ['/etc/hosts', false],
  ['~/.profile', false],
];

// Every case is a rule of one book, so one run judges them all.
test('R1 check passes a place of a live rule only when it exists as written, in Covers: and in Proof:', () => {
  const cases = PLACES.flatMap(([text, exists]) => ['Covers', 'Proof'].flatMap((label) => ['active', 'undecided'].map((status) => ({ text, exists, label, status }))));
  const rules = cases.map(({ text, label, status }, i) => rule(`case-${i}.R1`, { Covers: 'src/store.js', [label]: text, Status: status }));
  withBook(({ call }) => {
    const result = call('check');
    assert.equal(result.status, 1, result.out);
    for (const [i, { text, exists, label, status }] of cases.entries()) {
      const found = result.stdout.split('\n').filter((line) => line.includes(` case-${i}.R1: `));
      const what = `${status}, ${label}: ${text}\n${found.join('\n')}`;
      if (exists) assert.deepEqual(found, [], what);
      else assert.ok(found.length > 0 && found.every((line) => line.includes(`R1: ${label}: `)), what);
    }
  }, book(...rules));
  withBook(({ call }) => assert.equal(call('check').status, 0, 'the good places alone pass'), book(...rules.filter((one, i) => cases[i].exists)));
});

test('R1 check refuses a place that git does not have by that name, since no change would ever reach it', () => {
  withBook(({ call, git, repo, write }) => {
    symlinkSync('../src', join(repo, 'test/linked'));
    write('.gitignore', 'build/\n');
    write('build/store.js', STORE);
    git('add', '-A');
    git('commit', '-q', '-m', 'a link and an ignored file');
    const { stdout } = call('check');
    assert.match(stdout, /linked\.R1: Covers: test\/linked\/store\.js .*git/);
    assert.match(stdout, /ignored\.R1: Covers: build\/store\.js .*git/);
    assert.match(stdout, /link\.R1: Covers: test\/linked is a link/);
    assert.match(stdout, /3 finding\(s\)/, stdout);
  }, book(rule('linked.R1', { Covers: 'test/linked/store.js «return tasks;»' }), rule('ignored.R1', { Covers: 'build/store.js' }), rule('link.R1', { Covers: 'test/linked' }), LIST_RULE()));
});

test('R1 a good place beside a bad one does not hide it', () => {
  withBook(({ call }) => {
    const result = call('check');
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /a\.R1: Covers: .*src\/gone\.js/);
  }, book(rule('a.R1', { Covers: 'src/store.js; src/gone.js; test/store.test.js' })));
});

// ------------------------------------------------------------------------ find

test('find with files gives id, title and sentence of their rules, live ones only, and says when there is none', () => {
  withBook(({ call }) => {
    const result = call('find', 'src/store.js');
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /^late-first\.R1 Title of late-first\.R1: For every case of late-first\.R1, the promise holds\.$/m);
    assert.match(result.stdout, /^todo\.R1 /m);
    assert.match(result.stdout, /^guess\.R1 \[undecided\] \[no test\] /m);
    assert.doesNotMatch(result.stdout, /old\.R1/);
    assert.doesNotMatch(result.stdout, /Source:|Approved:/, 'the rest of the block is for show');
    assert.match(call('find', './src').stdout, /^late-first\.R1 /m, 'a folder gives the rules of its files');
    assert.match(call('find', 'test/store.test.js').stdout, /^todo\.R1 /m, 'a test gives the rules it proves');
    const none = call('find', 'src/rules.ts');
    assert.equal(none.status, 0, none.out);
    assert.match(none.stdout, /no rule/i);
  }, book(LIST_RULE(), ADD_RULE(), rule('guess.R1', { Status: 'undecided', Approved: null }), rule('old.R1', { Covers: null, Status: 'revoked', Decision: '2026-12-20, owner: gone' })));
});

test('find takes a path as the caller has it: absolute, with ./, or not there yet, which it says', () => {
  withBook(({ call, repo, root }) => {
    for (const path of [join(repo, 'src/store.js'), './src/store.js', 'src/./store.js', 'src/', '.', join(repo, 'src')]) {
      const result = call('find', path);
      assert.match(result.stdout, /^late-first\.R1 /m, `${path}\n${result.out}`);
      assert.match(result.stdout, /^todo\.R1 /m, `${path}\n${result.out}`);
      assert.doesNotMatch(result.stdout, /attention/, path);
    }
    const planned = call('find', 'src/planned.js');
    assert.equal(planned.status, 0, planned.out);
    assert.match(planned.stdout, /^attention: no src\/planned\.js in the repository/m);
    assert.equal(call('find', join(root, 'elsewhere.js')).status, 64);
  }, book(LIST_RULE({ Covers: './src//store.js' }), ADD_RULE()));
});

test('a rule about the whole repository is of every file, and reached by every change', () => {
  withBook(({ base, call, write }) => {
    assert.match(call('find', 'src/store.js').stdout, /^all\.R1 /m);
    write('docs/new.md', 'text\n');
    assert.deepEqual(section(call('find', '--base', base).stdout, 'REACHED'), ['all.R1']);
  }, book(rule('all.R1', { Covers: '.' }), LIST_RULE()));
});

test('what git is set to show in a diff does not change what is reached', () => {
  withBook(({ base, call, edit, git, write }) => {
    git('config', 'diff.interHunkContext', '20');
    git('config', 'color.ui', 'always');
    git('config', 'diff.external', 'false');
    edit('src/store.js', '  tasks.push(task);  // keeps the order', '  tasks.unshift(task);');
    write('src/store.js', `${readFileSync(join(git('rev-parse', '--show-toplevel').trim(), 'src/store.js'), 'utf8')}export const last = 1;\n`);
    assert.deepEqual(section(call('find', '--base', base).stdout, 'REACHED'), ['todo.R1'], 'two hunks shown as one');
    write('.gitattributes', '*.js -diff\n');
    assert.deepEqual(section(call('find', '--base', base).stdout, 'REACHED'), ['todo.R1'], 'a file whose diff is not shown');
  });
});

test('find --base separates the rule reached from the one that only shares the file, and lists the tests to run', () => {
  withBook(({ base, call, edit }) => {
    edit('src/store.js', '!task.done', '!task.closed');
    const result = call('find', '--base', base);
    assert.equal(result.status, 0, result.out);
    assert.deepEqual(section(result.stdout, 'REACHED'), ['late-first.R1', 'twice.R1', 'lost.R1'], 'a text two lines hold counts in both, and one no line holds is never dropped');
    assert.deepEqual(section(result.stdout, 'SAME FILE'), ['todo.R1']);
    assert.deepEqual(section(result.stdout, 'PROOF CHANGED'), []);
    assert.deepEqual(section(result.stdout, 'TESTS TO RUN'), ['test/store.test.js']);
    assert.match(result.stdout, /^ {2}For every case of late-first\.R1, the promise holds\.$/m);
    assert.match(result.stdout, /^ {2}Limits: does not warn anyone$/m);
    assert.match(result.stdout, /src\/store\.js:6 «export function list\(tasks, now\)»/);
  }, book(LIST_RULE({ Limits: 'does not warn anyone' }), ADD_RULE(), rule('twice.R1', { Covers: 'src/store.js «return»' }), rule('lost.R1', { Covers: 'src/store.js «no such text»' })));
});

test('find --base lists an undecided rule, and not one that the change revoked', () => {
  const guess = rule('guess.R1', { Status: 'undecided', Approved: null });
  withBook(({ base, call, edit, write }) => {
    edit('src/store.js', '!task.done', '!task.closed');
    write(BOOK, book(LIST_RULE({ Status: 'revoked', Covers: null, Proof: null, Decision: '2026-12-24, owner: gone' }), guess));
    const { stdout } = call('find', '--base', base);
    assert.deepEqual(section(stdout, 'REACHED'), ['guess.R1']);
    assert.match(stdout, /^guess\.R1 \[undecided\] /m);
    assert.doesNotMatch(stdout, /late-first\.R1/);
  }, book(LIST_RULE(), guess));
});

test('R3 find --base gives the approved words of a rule that has others with no new decision', () => {
  const approved = { sentence: 'Overdue tasks come first.' };
  const loose = { sentence: 'Overdue tasks may come first.' };
  // [the rule now, whether the approved words are the ones shown, what is not shown]
  const CASES = {
    'other words': [LIST_RULE({}, loose), true, /may come/],
    'no promise any more': [LIST_RULE({ Status: 'undecided' }, approved), true, /undecided/],
    'other limits': [LIST_RULE({ Limits: 'not on Sundays' }, approved), true, /Sundays/],
    'broken, says the change': [LIST_RULE({ Broken: 'not with a tie' }, approved), true, /a tie|\[broken\]/],
    'no test any more': [LIST_RULE({ Proof: 'none: it was slow' }, approved), true, /slow|no test/],
    'other words, decided': [LIST_RULE({ Decision: NEW_DECISION }, loose), false, /Overdue tasks come/],
    'the same words, in another place': [LIST_RULE({ Covers: 'src/store.js «!task.done»' }, approved), false, /may come/],
  };
  withBook(({ base, call, edit, write }) => {
    edit('src/store.js', '!task.done', '!task.done && task.due');
    for (const [name, [now, shown, not]] of Object.entries(CASES)) {
      write(BOOK, book(now));
      const { stdout } = call('find', '--base', base);
      assert.deepEqual(section(stdout, 'REACHED'), ['late-first.R1'], name);
      assert.equal(/^late-first\.R1 \[as approved\] Title/m.test(stdout), shown, `${name}: ${stdout}`);
      assert.doesNotMatch(stdout.slice(stdout.indexOf('REACHED')), not, name);
      assert.deepEqual(section(stdout, 'TESTS TO RUN'), ['test/store.test.js'], name);
    }
  }, book(LIST_RULE({}, approved)));
});

test('find --base still asks for the test of a rule whose Proof: left in the change, by its name now, and not for one that is gone', () => {
  withBook(({ base, call, edit, git }) => {
    edit('src/store.js', '!task.done', 'true');
    edit(BOOK, '- Proof: test/store.test.js «late-first.R1 overdue tasks come first»\n', '');
    assert.deepEqual(section(call('find', '--base', base).stdout, 'TESTS TO RUN'), ['test/store.test.js']);
    git('mv', 'test/store.test.js', 'test/tasks.test.js');
    assert.deepEqual(section(call('find', '--base', base).stdout, 'TESTS TO RUN'), ['test/tasks.test.js']);
    git('rm', '-qf', 'test/tasks.test.js');
    assert.deepEqual(section(call('find', '--base', base).stdout, 'TESTS TO RUN'), []);
  }, book(LIST_RULE()));
});

test('find --base gives the line of the quoted text in the file as it is now, and says when no line holds it', () => {
  withBook(({ base, call, edit }) => {
    edit('src/store.js', '  return tasks;\n', '');
    edit('src/store.js', '  const open = tasks.filter((task) => !task.done);\n', '');
    const { stdout } = call('find', '--base', base);
    assert.match(stdout, /^ {2}at: src\/store\.js:5 «export function list\(tasks, now\)»$/m, stdout);
    edit('src/store.js', 'export function list(tasks, now)', 'export function sorted(tasks, now)');
    assert.match(call('find', '--base', base).stdout, /^ {2}at: src\/store\.js «export function list\(tasks, now\)» \(no line holds it any more\)$/m);
  });
});

test('find --base says when the change is in the test that proves a rule, and in which one', () => {
  withBook(({ base, call, edit }) => {
    edit('test/store.test.js', 'assert.equal(add([], task).length, 1);', 'assert.ok(true);');
    const result = call('find', '--base', base);
    assert.deepEqual(section(result.stdout, 'PROOF CHANGED'), ['todo.R1']);
    assert.deepEqual(section(result.stdout, 'SAME FILE'), ['late-first.R1']);
    edit('src/store.js', 'tasks.push(task);', 'tasks.unshift(task);');
    const both = call('find', '--base', base).stdout;
    assert.deepEqual(section(both, 'REACHED'), ['todo.R1']);
    assert.match(both, /test changed: test\/store\.test\.js:5 «todo\.R1 a new task is kept»/);
  });
});

const spliced = (lines, ...change) => { const copy = [...lines]; copy.splice(...change); return copy; };

// R2: the ways a place opens a block, in the shapes code and text take. Every line marked > is
// inside the block of the line marked =, and every line marked . is not.
const BLOCKS = {
  'a function in braces': ['.const a = 1;', '.', '=function total(items) {', '>  let sum = 0;', '>', '>  for (const item of items) {', '>    sum += item;', '>  }', '>  return sum;', '>}', '.', '.const b = 2;'],
  'a signature over lines': ['=function total(', '>  items,', '>  tax,', '>) {', '>//  log(items);', '>  return items * tax;', '>}', '.function other() {', '.  return 1;', '.}'],
  'braces on their own line': ['=void Total()', '>{ // in cents', '>    Sum();', '>}', '.void Other()', '.{', '.}'],
  'a block that goes on after its first closing': ['=if (late) {', '>  warn();', '>} else {', '>  wait();', '>}', '.done();'],
  'a block closed by a word': ['.module Store', '=  def pay(bill)', '>    charge(bill)', '>  rescue Declined => e', '>    retry_later(e)', '>  ensure', '>    unlock(bill)', '>  end', '.', '.  def drop(bill)', '.    remove(bill)', '.  end', '.end'],
  'a block opened and closed by words': ['.one', '=if [ -n "$late" ]', '>then', '>  warn', '>else', '>  wait', '>fi', '.two'],
  'an else under the brace that closes': ['=if (late) {', '>  warn();', '>}', '>else {', '>  wait();', '>}', '.done();'],
  'an else between braces on their own line': ['=if (late)', '>{', '>  warn();', '>}', '>else', '>{', '>  wait();', '>}', '.done();'],
  'a signature closed before the brace': ['=void Total(', '>    int tax', '>)', '>{', '>    Sum(tax);', '>}', '.void Other() {', '.}'],
  'a call with a type over lines': ['=const rows = await query<', '>  Row,', '>>(', '>  text,', '>);', '.const next = 1;'],
  'an else under a comment': ['=if (late) {', '>  warn();', '>}', '>// Not late.', '>/*', '> * So it waits.', '> */', '>else {', '>  wait();', '>}', '.// The next one', '.done();'],
  'a signature with a clause alone on its line': ['=fn total<T>(rows: T) -> u32', '>where', '>    T: Rows,', '>{', '>    let all = rows.sum();', '>', '>    all', '>}', '.', '.fn other() {}'],
  'a class whose labels are at its own depth': ['=class Store {', '>public:', '>  int limit;', '>', '>private:', '>  int used;', '>};', '.', '.class Other {', '.};'],
  'a function with a text at the first column that the script does not know': ['.<?php', '=function late($db) {', '>  $query = <<<SQL', '>select * from tasks', '>SQL;', '>  return $db->run($query);', '>}', '.function other() {', '.}'],
  'a list over lines': ['=const LIMITS = [', '>  1,', '>];', '.const next = 1;'],
  'a component whose signature closes and opens again': ['=export const Row = ({', '>  title,', '>}) => (', '>//  <Old />', '>  <Text>{title}</Text>', '>);', '.', '.export const next = 1;'],
  'one object of a list': ['.const tools = [', '>  {', "=    name: 'pay',", '>    run: pay,', '>  },', '.  {', "."+"    name: 'drop',", '.    run: drop,', '.  },', '.];'],
  'a paragraph whose next line starts with a word that closes blocks': ['.Before.', '.', '>The report carries the source', '=of every number, and it is', '>done by the person who', '>end the round.', '.', '.After.'],
  'a prompt kept in a constant': ['.LIMIT = 3', '=PROMPT = """You write the news.', '>', '># Rules', '>', '>- Never publish before the check.', '>', '>Answer in one line.', '>"""', '.', '.def other():', '.    return 1'],
  'a page kept inside a function': ['=function page(name) {', '>  const title = `<b>`;', '>  return `<html>', '><body>', '>', '>  <p>${name}</p>', '></body>`;', '>}', '.', '.function other() {', '.  return `x`;', '.}'],
  'a rule inside a prompt kept in a constant': ['.PROMPT = """You write the news.', '.', '=- Never publish before the check', '>  passes.', '.- Answer in one line.', '.', '.Be brief.', '."""', '.LIMIT = 3'],
  'a function after a stray mark': ['.// The mark ` alone is not a text', '=function total() {', '>  return 1;', '>}', '.function other() {', '.  return `x`;', '.}'],
  'lines commented out at the first column': ['.class Store {', '=  total() {', '>    one();', '>//    two();', '>    three();', '>  }', '.  // The next one', '.  other() {', '.  }', '.}'],
  'a comment between decorators and before the next function': ['>@given(rows)', '># A tie comes last.', '>@example([])', '=def test_total(rows):', '>    assert total(rows)', '.', '.# The next one', '.def other():', '.    return 1'],
  'a style whose next one starts with the sign of a comment': ['=.total {', '>  color: red;', '>}', '.#other {', '.  color: blue;', '.}'],
  'a statement after a text at the first column': ['>def late(db):', '>    query = """', '>select * from tasks', '>"""', '>#    db.trace()', '=    return db.run(query)', '.', '.def other():', '.    return 1'],
  'a heading inside a prompt kept in a constant': ['.PROMPT = """You write the news.', '.', '=# Rules', '>', '>Never publish before the check.', '>', '>```', '># not a heading', '>```', '>', '>Be brief.', '>"""', '.', '.def other():', '.    return 1'],
  'a function under a regular expression with the mark of a text': ['.const plain = (text) => text.replace(/`/g, "");', '.', '=function total(text) {', '>  const marked = /^`/.test(text);', '>', '>  return marked;', '>}', '.function other() {', '.  return 1;', '.}'],
  'a statement under a signature over lines': ['.LIMIT = 1', '.', '>@cached', '>def total(', '>    rows,', '>):  # in cents', '>    start = 0', '>#    start = 1', '=    return start + sum(rows)', '.', '.def other():', '.    return 1'],
  'a statement under a brace on its own line': ['.class Store', '.{', '>    public function total()', '>    {', '=        return 1;', '>    }', '.', '.    public function other()', '.    {', '.    }', '.}'],
  'a statement in an else': ['>if (late) {', '>  warn();', '>} else {', '=  wait();', '>}', '.done();'],
  'a statement in an else under a comment, after a text at the first column': ['>if (late) {', '>  query = `', '>select 1', '>`;', '>}', '>// otherwise', '>else {', '=  wait();', '>}', '.done();'],
  'a signature that closes before a comment': ['=function total(', '>  rows', '>) { // in cents', '>//  log(rows);', '>  return rows;', '>}', '.done();'],
  'a signature that closes with a colon': ['=def total(', '>    rows,', '>) -> int:', '>    start = 0', '>#    start = 1', '>    return start + sum(rows)', '.', '.def other():', '.    return 1'],
  'a signature that closes before an equals sign': ['=fun total(', '>    rows: Rows', '>) =', '>    rows.sum()', '.', '.fun other() = 1'],
  'the second object of a list': ['.const tools = [', '.  {', ".    name: 'drop',", '.  },', '>  {', "=    name: 'pay',", '>    run: pay,', '>  },', '.];'],
  'a last line before a comment with a mark open over lines': ['>def late(rows):', '>    rows = sorted(rows)', '=    return rows[0]', '.', '.# The shape is `{"id": 1,', '.# "due": "today"}`.', '.def other():', '.    return 1'],
  'a field before a method with a comment over lines': ['>export class Store {', '=  private limit = 10;', '>', '>  /**', '>   * The first tasks.', '>   */', '>  list(tasks) {', '>    return tasks.slice(0, this.limit);', '>  }', '>}', '.export const next = 1;'],
  'a field before a private member': ['>class Wallet {', '=  limit = 10;', '>  #send(order) {', '>    bank.pay(order);', '>  }', '>  pay(order) {', '>    this.#send(order);', '>  }', '>}', '.const next = 1;'],
  'a guard before a begin': ['>def pay(order, user)', '=  raise NotYours unless order.owner == user', '>  begin', '>    bank.pay(order)', '>  rescue Declined', '>    retry_later(order)', '>  end', '>end', '.', '.def other', '.end'],
  'a list unpacked above a condition over lines': ['>def test_late(bot):', '=    [first] = [m for m in bot.sent if m.late]', '>    assert first.text == (', '>        "late"', '>    )', '>    assert bot.done', '.', '.def other():', '.    return 1'],
  'a condition whose body has no indentation': ['.function run(task) {', '=  if (task.late) {', '>  warn(task);', '>  }', '.  return task;', '.}'],
  'a statement before a brace that opens nothing of it': ['>function run(order) {', '=  log(order);', '>  {', '>    const total = 1;', '>  }', '>  return order;', '>}', '.const next = 1;'],
  'a function whose closing brace is indented with its body': ['=function run(order) {', '>  const total = 1;', '>  }', '.const next = 1;'],
  'a function with lines at its own depth': ['=function run(order) {', '>if (order.late) {', '>    warn(order);', '>  }', '>log(order);', '>}', '.const next = 1;'],
  'a statement at the top of a file, before a begin': ['=raise Late unless ready', '>begin', '>  pay(order)', '>', '>  log(order)', '>end', '.', '.done'],
  'a table whose opening bracket is alone below it': ['=create table tasks', '>(', '>  id int,', '>', '>  late boolean', '>);', '.', '.create index late_tasks on tasks (late);'],
  'the end of a paragraph of a prompt kept in a constant, above an example': ['.PROMPT = """', '>Never publish before the check,', '=whatever the hour, as here:', '>', '>    npm run check', '.', '.Answer in one line.', '."""'],
  'a function after a text that holds another': ['.function row(node) {', '.  return `', '.    <g>', ".      ${node.brand ? `<b>x</b> ${node.brand}` : ''}", '.    </g>`;', '.}', '.', '=export function pay(order) {', '>  const label = `order ${order.id}`;', '>', '>  return bank.pay(order.total, label);', '>}'],
  'a statement after a text that holds others over lines': ['>function page(items) {', '>  const html = `', '><ul>', '>${items.map((item) => `', '><li>${item}</li>', ">`).join('')}", '></ul>', '>`;', '=  return html;', '>}', '.const next = 1;'],
  'a statement with a brace before the sign of a comment': [">test('a token over a style', () => {", "=  const found = names('.a { --gap: 0; }');", ">  assert.deepEqual(found, ['--gap']);", '>', '>  assert.ok(ready);', '>});', '.const next = 1;'],
  'a line of a comment over a method': ['.export class Bank {', '.  add(order) {', '.    save(order);', '.  }', '.', '>  /**', '=   * Never charges the same order twice.', '>   */', '>  charge(order) {', '>    if (order.paid) return;', '>', '>    pay(order);', '>  }', '.}'],
  'a line of a comment with no star before it': ['.const LIMIT = 3;', '.', '>/*', '=  Never charges the same order twice.', '>*/', '>function charge(order) {', '>  pay(order);', '>}', '.', '.function other() {}'],
  'a comment on one line over a field': ['>class Bank {', '=  /** The most it charges at once. */', '>  limit = 10;', '>', '>  charge(order) {', '>    pay(order);', '>  }', '>}', '.const next = 1;'],
  'a comment over lines with nothing under it': ['.const LIMIT = 3;', '.', '>/*', '= * Never charges the same order twice.', '> */', '.', '.function other() {}'],
  'a comment in a class with nothing right under it': ['>class Bank {', '>  /*', '=   * Never charges the same order twice.', '>   */', '>', '>  limit = 10;', '>}', '.const next = 1;'],
  'a statement after a comment on its own line': ['>function late(list) {', '=  /** @type {Task[]} */ const found = [];', '>', '>  return found;', '>}', '.const next = 1;'],
  'a statement after a glob that looks like the end of a comment': ['>function files(root) {', "=  const all = glob('**/*.js');", '>  return all;', '>}', '.const next = 1;'],
  'a line of a text that opens where another ends': ['.const one = `a', '.first', '>`; const two = `b', '=second', '>`;', '.', '.const next = 1;'],
  'a function after a comment on its own line': ['=/* late */ function run() {', '>', '>  done();', '>}', '.const next = 1;'],
  'a statement after a comment with a code span glued to a word': ['>function late(list) {', '>  if (!list) return []; // the `id`-based lookup', '>  const found = `', '>one', '>`;', '=  return found;', '>}', '.const next = 1;'],
  'a statement after a text with an object in it': ['>function page(item) {', '>  const html = `', '><p>${label({ item, text: `one', '>two` })}</p>', '>`;', '=  return html;', '>}', '.const next = 1;'],
  'a line of a text that ends where another opens': ['>const one = `a', '=first', '>`; const two = `b', '.second', '.`;', '.', '.const next = 1;'],
  'the second line of a comment in the first column': ['.import bank', '.', '># Never charge the same order', '=# twice, whatever the bank says.', '>def charge(order):', '>    pay(order)', '.', '.# Another', '.def other():', '.    return 1'],
  'a paragraph of a prompt that starts on the line that opens it': ['>PROMPT = """You write the news, and', '=never publish before the check,', '>whatever the hour.', '.', '.Be brief."""'],
  'an element above a comment of its page': ['.export function Page({ user }) {', '.  return (', '>    <main>', '=      <Title>Orders</Title>', '>      {/* The list */}', '>      <Orders user={user} />', '.    </main>', '.  );', '.}'],
  'a member under a label at the depth of its class': ['>class Store {', '>public:', '=  int limit;', '>  int used;', '>};', '.', '.int next;'],
  'a call that looks like a decorator': ['>def pay(order)', '=  @ledger.charge(order)', '>  if order.late?', '>    warn(order)', '>  end', '>  log(order)', '>end', '.', '.def other', '.end'],
  'a property under a decorator of its own line': ['>class Task {', '=  @Column()', '>  title: string;', '>', '>  @Column()', '>  due: Date;', '>}', '.class Other {', '.}'],
  'a method': ['.class Store:', '.    def add(self):', '.        self.n += 1', '=    def list(self):', '>        rows = self.rows', '>        return rows', '.    def drop(self):', '.        self.n = 0'],
  'a statement inside a function takes the function': ['>def late(rows):', '>    today = now()', '>', '=    return [r for r in rows if r.due < today]', '.', '.def other():', '.    return 1'],
  'a function under its decorators': ['.LIMIT = 3', '.', '>@login_required', '>@app.route(', '>    "/tasks",', '>)', '=def tasks():', '>    return rows()', '.', '.@login_required', '.def other():', '.    return 1'],
  'a function under attributes in brackets': ['.int a;', '.', '>[Authorize]', '>#[cached]', '=void Total() {', '>    Sum();', '>}', '.void Other() {', '.}'],
  'a function under decorators that hold a text': ['.LIMIT = 3', '.', '>@login_required', '>@click.command(help="""Exports the report.', '>', '>Only the owner sees it.', '>""")', '=def export(user):', '>    return rows(user)', '.', '.def other():', '.    return 1'],
  'a decorator': ['.LIMIT = 3', '.', '=@app.route(', '>    "/tasks",', '>)', '># Only for who is in.', '>@login_required', '>def tasks():', '>    rows = load()', '>', '>    return rows', '.', '.def other():', '.    return 1'],
  'a statement that starts with a bracket': ['.const now = 1;', '=[late, open] = split(', '>  tasks,', '>);', '.const next = 1;'],
  'a property on the line of its annotation': ['>struct Row: View {', '>  let title: String', '=  @State private var open = true', '>  var body: some View {', '>    Text(title)', '>  }', '>}', '.struct Other {', '.}'],
  'a function on the line of its annotation': ['=@Override public int total() {', '>  return 1;', '>}', '.@Override public int other() {', '.  return 2;', '.}'],
  'a method right under another': ['.class Store:', '.    @cached', '.    def add(self):', '.        self.n += 1', '=    def list(self):', '>        return self.rows'],
  'a key': ['.jobs:', '.  build:', '.    steps: 1', '=  deploy:', '>    needs: build', '>    steps: 2', '.  notify:', '.    steps: 3'],
  'a list item': ['.- First rule of the prompt', '=- Never publish before the check', '>  passes, whatever the hour', '.- Last rule of the prompt'],
  'a list item with nothing under it': ['.- First', '=- Second', '.- Third'],
  'a numbered item': ['.1. First', '=2. Second', '.3. Third'],
  'a paragraph with a code span over two lines': ['.Before the `check`.', '.', '>Never publish before the check, as `npm run', '=check` says, whatever the hour. The one', '>exception is a fix of the `check` itself.', '.', '.After.'],
  'a section with marks that have no pair': ['.A lone `` ` `` opens nothing.', '.', '=## Limits', '>', '>Another `` ` `` here.', '>', '>Refund within 7 days.', '.', '.## Next'],
  'a statement between two regular expressions with a mark': ['>export function names(lines) {', '>  const all = lines.map((line) => /^`([^`]+)` in/.exec(line));', '=  if (!all.length) return null;', '>  return all;', '>}', '.', '.export const quoted = (line) => /`$/.test(line);'],
  'a statement after a comment with a mark that has no pair': ['>def names(db):', '>    # The shape: `{"id": 1', '>    query = """', '>select id from tasks', '>"""', '=    return db.all(query)', '.', '.def other():', '.    return 1'],
  'a function with a text that ends at a word': ['>def report(env)', '=  rows = load(env)', '>  warn <<-LATE', '>Rows are late.', '>', '>Look at them.', '>  LATE', '>  rows', '>end', '.', '.def other', '.end'],
  'a function with a shift that only looks like such a text': ['>function mask(size) {', '>  const all = 1<<size;', '>  const text = `', '>one', '>`;', '=  return all;', '>}', '.const next = 1;'],
  'a function with a text after a comment': ['>function find(db) {', '>  const rows = db.all(/* sql */ `', '>select * from tasks', '>`);', '=  return rows;', '>}', '.const next = 1;'],
  'a type whose opening ends at what it extends': ['>interface Events<', '>  Req = Request,', '>> extends Base {', '=  late: Req;', '>}', '.interface Other {}'],
  'a statement after a text for a tag': ['.const css = 1;', '>function page(name) {', '>  const style = css`', '>a { color: red; }', '>`;', '=  return style;', '>}', '.function other() {', '.  return 1;', '.}'],
  'a statement after a text alone in its line of a call': ['>function page(name) {', '>  render(', '>    `', '><p>${name}</p>', '>`,', '>  );', '=  return name;', '>}', '.const next = 1;'],
  'a paragraph': ['.Before.', '.', '>The report carries the source', '=of every number, with the date', '>it was read.', '.', '.After.'],
  'a section with a script in it': ['=## Setup', '>', '>```bash', '># First', '>one', '>', '># Second', '>two', '>```', '>', '>Then restart.', '.', '.## Next', '.', '.Text.'],
  'a comment of two lines over a script': ['.one', '.', '=# Try three times:', '># the service fails often', '>for i in 1 2 3; do', '>  call && break', '>done', '.', '.# Next', '.two'],
  'a section before a larger one': ['=### Exceptions', '>', '>None.', '.', '.## Shipping', '.', '.Free.'],
  'a section': ['.# Doc', '.', '=## Refunds', '>', '>Refund within 7 days.', '>', '>### Exceptions', '>', '>None.', '.', '.## Shipping', '.', '.Free.'],
};

// Every line of a shape is a case of its own, in its own file with its own rule: edited, removed
// and, inside the block, with a line added above it at the same depth. One run judges them all.
// The same in a document, known by its name: what is around a line is its paragraph or its list item.
const PROSE = {
  'a paragraph with a code span over two lines, after a colon': ['.Before.', '.', '>Say how to run it: `npm run', '=check` goes first, whatever the hour.', '>There is no exception.', '.', '.After.'],
  'the end of a paragraph, above an indented block': ['.Before.', '.', '>Never publish before the check,', '=whatever the hour, as here:', '>', '>    npm run check', '.', '.After.'],
  'the start of a paragraph above an indented block': ['.Before.', '.', '=Never publish before the check,', '>whatever the hour, as here:', '>', '>    npm run check', '.', '.After.'],
  'an indented block under a paragraph': ['.Before.', '.', '>Never publish before the check,', '>whatever the hour, as here:', '>', '=    npm run check', '.', '.After.'],
  'an indented block of two paragraphs': ['.Before.', '.', '>As here:', '>', '=    npm run check', '>', '>    npm run build', '.', '.After.'],
  'a line indented more than the one after it': ['.Before.', '.', '>Steps:', '=  first,', '>then this.', '.', '.After.'],
  'a section with a fence inside another': ['=## Limits', '>', '>````md', '>```sh', '>', '># Not a title', '>```', '>````', '>', '>Refund within 7 days.', '.', '.## Next'],
  'a heading right under another': ['.# Guide', '=## Limits', '>', '>None of them.', '.', '.## Next'],
  'a list item with others under it': ['.- Write.', '=- Publish after:', '>  - the check;', '>  - the review.', '.- Rest.'],
};
for (const [name, marked, extension] of [...Object.entries(BLOCKS).map((shape) => [...shape, 'src']), ...Object.entries(PROSE).map((shape) => [...shape, 'md'])]) {
  test(`R2 a change to any line of the block reaches the rule, and one outside does not: ${name}`, () => {
    const lines = marked.map((line) => line.slice(1));
    const anchor = marked.findIndex((line) => line.startsWith('='));
    const depth = (line) => line.length - line.trimStart().length;
    const cases = [];
    for (const [i, line] of lines.entries()) {
      if (!line.trim()) continue;
      const inside = !marked[i].startsWith('.');
      const add = (how, text) => cases.push({ what: `line ${i + 1} ${how}: ${line}`, inside, text, id: `case-${cases.length}.R1`, path: `src/case-${cases.length}.${extension}` });
      add('edited', spliced(lines, i, 1, i === anchor ? `${line} ` : line.replace(/\S$/, 'X')));
      add('removed', spliced(lines, i, 1));
      if (inside && i > anchor && depth(line) > depth(lines[anchor])) add('with one above', spliced(lines, i, 0, `${line.slice(0, depth(line))}added`));
    }
    withBook(({ call, git, write }) => {
      for (const { path } of cases) write(path, `${lines.join('\n')}\n`);
      git('add', '-A');
      git('commit', '-q', '-m', 'blocks');
      for (const { path, text } of cases) write(path, `${text.join('\n')}\n`);
      const { stdout } = call('find', '--base', 'HEAD');
      const [reached, shared] = [section(stdout, 'REACHED'), section(stdout, 'SAME FILE')];
      for (const { id, inside, what } of cases) {
        assert.equal(reached.includes(id), inside, `${what}: ${inside ? 'inside, and not reached' : 'outside, and reached'}`);
        assert.equal(shared.includes(id), !inside, `${what}: in one list only`);
      }
    }, book(...cases.map(({ id, path }) => rule(id, { Covers: `${path} «${lines[anchor].trim()}»` }))));
  });
}

// R3: whatever the change does to a file a live rule names, the rule is listed.
const CHANGES = {
  'an edit elsewhere in the file': (box) => box.write('src/store.js', `${STORE}export const last = 1;\n`),
  'an edit already committed': (box) => { box.write('src/store.js', `${STORE}export const last = 1;\n`); box.git('commit', '-q', '-am', 'edit'); },
  'the file removed': (box) => box.git('rm', '-q', 'src/store.js'),
  'the file moved': (box) => box.git('mv', 'src/store.js', 'src/tasks.js'),
  'the file moved, and the book with it': (box) => { box.git('mv', 'src/store.js', 'src/tasks.js'); box.edit(BOOK, 'src/store.js', 'src/tasks.js'); },
  'the excerpt rewritten': (box) => box.edit('src/store.js', 'export function list(tasks, now)', 'export function open(tasks, now)'),
  'Covers: moved to another file in the same change': (box) => { box.edit('src/store.js', '!task.done', 'true'); box.edit(BOOK, 'src/store.js «export function list(tasks, now)»', 'src/rules.ts'); },
  'Covers: taken out in the same change': (box) => { box.edit('src/store.js', '!task.done', 'true'); box.edit(BOOK, '- Covers: src/store.js «export function list(tasks, now)»\n', ''); },
  'only its test': (box) => box.edit('test/store.test.js', 'assert.deepEqual(list(tasks, now), expected);', ''),
  'only its test, and Proof: taken out in the same change': (box) => { box.edit('test/store.test.js', 'assert.deepEqual(list(tasks, now), expected);', ''); box.edit(BOOK, '- Proof: test/store.test.js «late-first.R1 overdue tasks come first»\n', ''); },
  'the file with a mode change only': (box) => chmodSync(join(box.repo, 'src/store.js'), 0o755),
};

for (const [name, change] of Object.entries(CHANGES)) {
  test(`R3 find --base lists the rule whatever happened to its file: ${name}`, () => {
    withBook((box) => {
      change(box);
      const { stdout, out } = box.call('find', '--base', box.base);
      const listed = ['REACHED', 'SAME FILE', 'PROOF CHANGED'].flatMap((one) => section(stdout, one));
      assert.equal(listed.filter((id) => id === 'late-first.R1').length, 1, `listed once:\n${out}`);
    });
  });
}

test('R3 a rule taken out of the book in the same change is still listed, and said to be gone', () => {
  withBook(({ base, call, edit, repo, write }) => {
    edit('src/store.js', '!task.done', 'true');
    write(BOOK, book(ADD_RULE()));
    const { stdout, status } = call('find', '--base', base);
    assert.equal(status, 0);
    assert.deepEqual(section(stdout, 'REACHED'), ['late-first.R1']);
    assert.match(stdout, /^late-first\.R1 \[gone\] /m);
    rmSync(join(repo, BOOK));
    for (const command of ['find', 'check']) {
      const result = call(command, '--base', base);
      assert.equal(result.status, 1, `${command}: ${result.out}`);
      assert.match(result.stdout, /the rule book was on at/, command);
    }
  });
});

test('R3 a new file reaches a rule that already names it or its folder, tracked or not', () => {
  withBook(({ base, call, write, git }) => {
    write('src/export-old/csv.js', 'export const csv = 1;\n');
    assert.deepEqual(section(call('find', '--base', base).stdout, 'REACHED'), [], 'a folder whose name only starts the same');
    write('src/export/csv.js', 'export const csv = 1;\n');
    assert.deepEqual(section(call('find', '--base', base).stdout, 'REACHED'), ['a.R1'], 'untracked');
    assert.equal(call('check').status, 0, 'a new file is a place before git add too');
    git('add', '-A');
    assert.deepEqual(section(call('find', '--base', base).stdout, 'REACHED'), ['a.R1'], 'staged');
  }, book(rule('a.R1', { Covers: 'src/export/; src/store.js' }), LIST_RULE()));
});

test('a file moved with no other change reaches only the rule that names it whole, and lists every one', () => {
  withBook(({ base, call, git, repo, write }) => {
    git('mv', 'src/store.js', 'src/tasks.js');
    write(BOOK, readFileSync(join(repo, BOOK), 'utf8').replaceAll('src/store.js', 'src/tasks.js'));
    const { stdout } = call('find', '--base', base);
    assert.deepEqual(section(stdout, 'REACHED'), ['whole.R1']);
    assert.deepEqual(section(stdout, 'SAME FILE').sort(), ['late-first.R1', 'todo.R1']);
  }, book(LIST_RULE(), ADD_RULE(), rule('whole.R1', { Covers: 'src/store.js' })));
});

test('a file whose name has brackets, a space, an accent or a quote is found by its own name', () => {
  // The last one is on disk with the accent as a character of its own, as macOS may write it.
  const names = ['src/[slug]/page one.js', 'src/ação.js', "src/it's.js", 'src/__init__.py', 'src/visão.js'];
  for (const name of names) {
    withBook(({ call, git, write }) => {
      const onDisk = name === 'src/visão.js' ? name.normalize('NFD') : name;
      write(onDisk, STORE);
      write(BOOK, book(rule('a.R1', { Covers: `\`${name}\` «export function list(tasks, now)»` })));
      git('add', '-A');
      git('commit', '-q', '-m', 'named');
      assert.equal(call('check').status, 0, call('check').out);
      write(onDisk, STORE.replace('!task.done', 'true'));
      assert.deepEqual(section(call('find', '--base', 'HEAD').stdout, 'REACHED'), ['a.R1'], name);
      assert.match(call('find', name).stdout, /^a\.R1 /m, name);
    });
  }
});

test('find ends on a line with a slash and many brackets, or with a long run of spaces', () => {
  withBook(({ call, git, write }) => {
    const notes = `see = /x ${'[1] '.repeat(60)}${' '.repeat(300_000)}`;
    write('src/notes.txt', `${notes}\nlast\n`);
    git('add', '-A');
    git('commit', '-q', '-m', 'notes');
    write('src/notes.txt', `${notes}\nlast one\n`);
    const result = call('find', '--base', 'HEAD');
    assert.equal(result.status, 0, result.out);
    assert.deepEqual(section(result.stdout, 'REACHED'), ['a.R1']);
  }, book(rule('a.R1', { Covers: 'src/notes.txt «last»' })));
});

test('find warns in its first lines when the book has findings, since a malformed rule may be missing', () => {
  withBook(({ base, call, edit }) => {
    edit('src/store.js', '!task.done', 'true');
    for (const args of [['--base', base], ['src/store.js']]) {
      const lines = call('find', ...args).stdout.split('\n');
      assert.ok(lines.slice(0, 3).some((line) => /attention/.test(line) && /1 finding/.test(line) && /check/.test(line)), lines.slice(0, 5).join('\n'));
    }
  }, book(LIST_RULE(), ADD_RULE().replace('## todo.R1 ', '## ')));
});

test('in a book of 700 rules, the one-line change with the most rules in its file stays under 5,000 words', () => {
  withSandbox((box) => {
    const words = 'the promise written for a person to read in one breath with its case and its edge';
    const rules = [];
    for (let file = 0; file < 60; file += 1) {
      const count = file === 0 ? 120 : 10;
      const source = [];
      for (let n = 1; n <= count; n += 1) {
        source.push(`function f${n}(x) {`, '  return x;', '}', '');
        rules.push(rule(`f${file}.R${n}`, { Covers: `src/f${file}.js «function f${n}(x) {»`, Proof: `test/f${file}-${n % 40}.test.js` }, { title: 'A short title of six words', sentence: `For every case ${n}, ${words}, ${words}.` }));
      }
      box.write(`src/f${file}.js`, source.join('\n'));
    }
    assert.ok(rules.length >= 700);
    box.write(BOOK, book(...rules));
    box.git('add', '-A');
    box.git('commit', '-q', '-m', 'large');
    box.write('src/f0.js', readFileSync(join(box.repo, 'src/f0.js'), 'utf8').replace('return x;', 'return -x;'));
    const { stdout } = runScript(SCRIPT, ['find', box.repo, '--base', 'HEAD'], box.env());
    assert.deepEqual(section(stdout, 'REACHED'), ['f0.R1']);
    assert.equal(section(stdout, 'SAME FILE').length, 119);
    const size = stdout.split(/\s+/).filter(Boolean).length;
    assert.ok(size < 5_000, `${size} words`);
  });
});

// ------------------------------------------------------------------------ show

test('show prints the block of each id as it is written, and exits 1 on an id that is not there', () => {
  withBook(({ call }) => {
    const result = call('show', 'todo.R1', 'late-first.R1');
    assert.equal(result.status, 0, result.out);
    assert.ok(result.stdout.includes(ADD_RULE().trim()), result.stdout);
    assert.ok(result.stdout.includes(LIST_RULE().trim()), result.stdout);
    const missing = call('show', 'todo.R1', 'todo.R9');
    assert.equal(missing.status, 1, missing.out);
    assert.ok(missing.stdout.includes(ADD_RULE().trim()), 'the one that exists still comes');
    assert.match(missing.out, /todo\.R9/);
  });
});

// ------------------------------------------------------------- check --base: R4

// What a change may do to an approved rule in silence, as the fields and words of the rule after it
// and, when it matters, the fields before it.
const SILENT = {
  'its sentence changed': [{}, { sentence: 'For most lists, the overdue ones come first.' }],
  'Limits: appeared': [{ Limits: 'does not hold on weekends' }],
  'its Limits: changed': [{ Limits: 'does not hold on weekends' }, undefined, { Limits: 'does not warn anyone' }],
  'its Limits: left': [{}, undefined, { Limits: 'does not warn anyone' }],
  'Broken: appeared': [{ Broken: 'fails with a tie' }],
  'its test became none': [{ Proof: 'none: it was slow' }],
  'its test became a reading': [{ Proof: 'reading' }],
  'its Proof: left': [{ Proof: null }],
  'its test became something outside': [{ Proof: 'outside: the monitor in the provider' }],
  'it went back to undecided': [{ Status: 'undecided' }],
  'it was revoked': [{ Status: 'revoked', Covers: null, Proof: null }],
};
const OLD_DECISION = '2026-12-01, owner: the wording';
const NEW_DECISION = '2026-12-24, owner: changed on purpose';

for (const [name, [fields, words, was]] of Object.entries(SILENT)) {
  test(`R4 check --base fails when, with the same Decision:, ${name}, and passes with a new one`, () => {
    for (const decision of [null, OLD_DECISION]) {
      withBook(({ base, call, edit, write }) => {
        assert.equal(call('check', '--base', base).status, 0, call('check', '--base', base).out);
        if (fields.Status === 'revoked') edit('test/store.test.js', "test('late-first.R1 overdue tasks come first'", "test('order'");
        write(BOOK, book(LIST_RULE({ Decision: decision, ...fields }, words), ADD_RULE()));
        const silent = call('check', '--base', base);
        assert.equal(silent.status, 1, silent.out);
        assert.match(silent.stdout, /late-first\.R1: .*Decision:/);
        assert.doesNotMatch(silent.stdout, /todo\.R1:/, 'the rule nobody touched is not named');
        write(BOOK, book(LIST_RULE({ ...fields, Decision: NEW_DECISION }, words), ADD_RULE()));
        const decided = call('check', '--base', base);
        assert.equal(decided.status, 0, decided.out);
      }, book(LIST_RULE({ Decision: decision, ...was }), ADD_RULE()));
    }
  });
}

test('R4 a rule that is gone fails, whatever its status, and so does a book that is gone or off', () => {
  const all = [LIST_RULE(), rule('guess.R1', { Status: 'undecided', Approved: null }), rule('old.R1', { Covers: null, Status: 'revoked', Decision: OLD_DECISION })];
  withBook(({ base, call, repo, write }) => {
    for (const left of all.keys()) {
      write(BOOK, book(...all.filter((one, i) => i !== left)));
      const gone = call('check', '--base', base);
      assert.equal(gone.status, 1, gone.out);
      assert.match(gone.stdout, new RegExp(`${/^## (\S+)/.exec(all[left])[1]}: gone`));
    }
    write(BOOK, book(...all).replace(MARK, ''));
    const off = call('check', '--base', base);
    assert.equal(off.status, 1, off.out);
    rmSync(join(repo, BOOK));
    const missing = call('check', '--base', base);
    assert.equal(missing.status, 1, missing.out);
  }, book(...all));
});

test('R4 what a revoked rule said does not change in silence either', () => {
  const revoked = (decision, words) => LIST_RULE({ Status: 'revoked', Covers: null, Proof: null, Decision: decision }, words);
  withBook(({ base, call, write }) => {
    write(BOOK, book(revoked(OLD_DECISION, { sentence: 'It never promised that.' })));
    const silent = call('check', '--base', base);
    assert.equal(silent.status, 1, silent.out);
    assert.match(silent.stdout, /late-first\.R1: its sentence changed .*Decision:/);
    write(BOOK, book(revoked(NEW_DECISION, { sentence: 'It never promised that.' })));
    assert.equal(call('check', '--base', base).status, 0, call('check', '--base', base).out);
  }, book(revoked(OLD_DECISION)));
});

test('R4 a rule whose Status: was mistyped at the base keeps the lock', () => {
  withBook(({ base, call, write }) => {
    write(BOOK, book(LIST_RULE({}, { sentence: 'For most lists, the overdue ones come first.' })));
    const result = call('check', '--base', base);
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /late-first\.R1: its sentence changed/);
  }, book(LIST_RULE({ Status: 'Active' })));
});

test('R4 what is not the promise changes with no decision: places, the title, spacing, a test for another, a defect fixed', () => {
  withBook(({ base, call, write }) => {
    const moved = LIST_RULE({ Covers: 'src/store.js', Proof: 'test/store.test.js', Broken: null, Checked: 'another session, 2026-12-24' }, { title: 'New title', sentence: 'For every case\nof late-first.R1,  the promise holds.' });
    write(BOOK, book(ADD_RULE(), moved));
    const result = call('check', '--base', base);
    assert.equal(result.status, 0, result.out);
  }, book(LIST_RULE({ Broken: 'fails with a tie' }), ADD_RULE()));
  withBook(({ base, call, write }) => {
    write(BOOK, book(LIST_RULE(), ADD_RULE()));
    const result = call('check', '--base', base);
    assert.equal(result.status, 0, 'two tests may have become one');
    assert.match(result.stdout, /note: .*fewer tests than they had: late-first\.R1$/m);
  }, book(LIST_RULE({ Proof: 'test/store.test.js «late-first.R1 overdue tasks come first»; test/store.test.js «todo.R1»' }), ADD_RULE()));
});

test('a rule nobody had decided changes freely, and becomes active only with Approved:', () => {
  withBook(({ base, call, write }) => {
    const words = { sentence: 'For every guess, another sentence.' };
    write(BOOK, book(rule('guess.R1', { Status: 'undecided', Approved: null, Limits: 'none known' }, words)));
    assert.equal(call('check', '--base', base).status, 0, call('check', '--base', base).out);
    write(BOOK, book(rule('guess.R1', { Approved: null }, words)));
    const silent = call('check', '--base', base);
    assert.equal(silent.status, 1, silent.out);
    assert.match(silent.stdout, /guess\.R1: .*Approved:/);
    write(BOOK, book(rule('guess.R1', {}, words)));
    assert.equal(call('check', '--base', base).status, 0);
  }, book(rule('guess.R1', { Status: 'undecided', Approved: null })));
});

test('a new active rule needs Approved:, a new undecided one does not, and the changes are named by id', () => {
  withBook(({ base, call, edit, write }) => {
    write(BOOK, book(LIST_RULE({ Decision: NEW_DECISION }, { sentence: 'Another.' }), ADD_RULE(), rule('new.R1', { Approved: null })));
    const silent = call('check', '--base', base);
    assert.equal(silent.status, 1, silent.out);
    assert.match(silent.stdout, /new\.R1: .*Approved:/);
    edit('test/store.test.js', "test('todo.R1 a new task is kept'", "test('kept'");
    write(BOOK, book(LIST_RULE({ Decision: NEW_DECISION }, { sentence: 'Another.' }), ADD_RULE({ Status: 'revoked', Covers: null, Proof: null, Decision: NEW_DECISION }), rule('new.R1'), rule('new.R2', { Status: 'undecided', Approved: null })));
    const result = call('check', '--base', base);
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /: new: new\.R1, new\.R2; changed with a decision: late-first\.R1; revoked: todo\.R1$/m);
  });
});

test('an id that left never comes back, and the test of a rule that left goes with it or to the rule that names it', () => {
  const revoked = LIST_RULE({ Status: 'revoked', Covers: null, Proof: null, Decision: NEW_DECISION });
  withBook(({ base, call, edit, write }) => {
    write(BOOK, book(revoked, ADD_RULE()));
    const kept = call('check', '--base', base);
    assert.equal(kept.status, 1, kept.out);
    assert.match(kept.stdout, /late-first\.R1: .*test\/store\.test\.js «late-first\.R1 overdue tasks come first»/);
    write(BOOK, book(revoked, ADD_RULE(), rule('late-first.R2', { Supersedes: 'late-first.R1', Proof: 'test/store.test.js «late-first.R1 overdue tasks come first»' })));
    assert.equal(call('check', '--base', base).status, 0, 'the rule that takes its place names the test');
    write(BOOK, book(revoked, ADD_RULE()));
    edit('test/store.test.js', "test('late-first.R1 overdue tasks come first'", "test('order'");
    assert.equal(call('check', '--base', base).status, 0, 'the test is gone');
  });
  withBook(({ base, call, write }) => {
    write(BOOK, book(LIST_RULE({ Status: 'revoked', Covers: null, Proof: null, Decision: NEW_DECISION })));
    const whole = call('check', '--base', base);
    assert.equal(whole.status, 0, 'the file may hold the tests of other rules');
    assert.match(whole.stdout, /note: .*late-first\.R1.*test\/store\.test\.js/);
  }, book(LIST_RULE({ Proof: 'test/store.test.js' })));
  withBook(({ base, call, git, write }) => {
    for (const Status of ['active', 'undecided']) {
      write(BOOK, book(LIST_RULE({ Status, Decision: '2026-12-25, owner: back' })));
      const back = call('check', '--base', base);
      assert.equal(back.status, 1, back.out);
      assert.match(back.stdout, /late-first\.R1: back after it was revoked/);
    }
    write(BOOK, book(LIST_RULE({ Decision: '2026-12-25, owner: back' })));
    git('commit', '-q', '-am', 'it comes back');
    assert.match(call('check', '--base', base).stdout, /late-first\.R1: back after it was revoked/, 'in a commit of the branch too');
  }, book(revoked));
});

test('every rule of a book born since the base is new, and a book that was there and off has nothing to compare', () => {
  withBook(({ base, call, write }) => {
    write(BOOK, book(LIST_RULE({ Approved: null }), rule('guess.R1', { Status: 'undecided', Approved: null })));
    const born = call('check', '--base', `${base}~1`);
    assert.equal(born.status, 1, born.out);
    assert.match(born.stdout, /late-first\.R1: .*Approved:/);
    assert.doesNotMatch(born.stdout, /guess\.R1: /);
    write(BOOK, book(LIST_RULE()));
    assert.match(call('check', '--base', `${base}~1`).stdout, /new: late-first\.R1/);
    write(BOOK, book(LIST_RULE({ Source: null })));
    assert.equal(call('check', '--base', `${base}~1`).status, 1, 'the format is checked all the same');
  });
  withBook(({ base, call, write }) => {
    write(BOOK, book(LIST_RULE({ Approved: null })));
    const result = call('check', '--base', base);
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /nothing to compare/);
  }, book(LIST_RULE()).replace(MARK, ''));
});

// A branch where the rule new.R1 was approved after the base, by the commit <approved>, after two
// that wrote other words with no approval.
const withYounger = (run, was = {}) => withBook((box) => {
  const commit = (text, message) => {
    box.write(BOOK, text);
    box.git('add', '-A');
    box.git('commit', '-q', '-m', message);
    return box.git('rev-parse', 'HEAD').trim().slice(0, 7);
  };
  commit(book(LIST_RULE(), rule('new.R1', { Status: 'undecided', Approved: null }, { sentence: 'A draft.' })), 'draft');
  commit(book(LIST_RULE(), rule('new.R1', { Approved: null }, { sentence: 'Another draft.' })), 'not approved yet');
  const approved = commit(book(LIST_RULE(), rule('new.R1', was)), 'feature');
  commit(book(LIST_RULE(), rule('new.R1', was), ADD_RULE({ Status: 'undecided', Approved: null })), 'another');
  return run({ ...box, approved, commit });
}, book(LIST_RULE()));

test('R4 a rule approved after the base is compared with the words it was approved with', () => {
  const silent = {
    'its sentence changed': [{}, { sentence: 'For some cases, the promise holds.' }],
    'its Limits: changed': [{ Limits: 'not on Sundays' }],
    'Broken: appeared': [{ Broken: 'fails with a tie' }],
    'it is undecided now': [{ Status: 'undecided' }],
    'it is revoked now': [{ Status: 'revoked' }],
  };
  withYounger(({ approved, base, call, commit, write }) => {
    const untouched = call('check', '--base', base);
    assert.equal(untouched.status, 0, untouched.out);
    assert.match(untouched.stdout, /: new: new\.R1, todo\.R1$/m);
    for (const [what, [fields, words]] of Object.entries(silent)) {
      for (const write2 of [write.bind(null, BOOK), (text) => commit(text, what)]) {
        write2(book(LIST_RULE(), rule('new.R1', fields, words)));
        const result = call('check', '--base', base);
        assert.equal(result.status, 1, result.out);
        assert.ok(result.stdout.includes(`new.R1: ${what} since ${approved}, with no new Decision:`), result.stdout);
      }
    }
    write(BOOK, book(LIST_RULE()));
    assert.match(call('check', '--base', base).stdout, new RegExp(`new\\.R1: gone since ${approved};`));

    write(BOOK, book(LIST_RULE(), rule('new.R1', { Decision: NEW_DECISION }, { sentence: 'Another.' })));
    const decided = call('check', '--base', base);
    assert.equal(decided.status, 0, decided.out);
    assert.match(decided.stdout, /: new: new\.R1; changed with a decision: new\.R1$/m);
    write(BOOK, book(LIST_RULE(), rule('new.R1', { Status: 'revoked', Covers: null, Decision: NEW_DECISION })));
    const left = call('check', '--base', base);
    assert.equal(left.status, 0, left.out);
    assert.match(left.stdout, /: revoked: new\.R1$/m, 'one that left is not told as new');
  });
});

test('R4 a rule undecided at the base is named when it is promised, and from then on as locked as one born approved', () => {
  const draft = rule('new.R1', { Source: 'the code', Status: 'undecided', Approved: null });
  withBook(({ base, call, edit, git, write }) => {
    const silent = call('check', '--base', base);
    assert.match(silent.stdout, /: no rule is new, decided again or revoked$/m, 'still undecided');
    write(BOOK, book(LIST_RULE(), rule('new.R1', { Approved: null })));
    const unasked = call('check', '--base', base);
    assert.equal(unasked.status, 1, unasked.out);
    assert.match(unasked.stdout, /new\.R1: active since \w+, with no Approved:/);
    write(BOOK, book(LIST_RULE(), rule('new.R1')));
    const promised = call('check', '--base', base);
    assert.equal(promised.status, 0, promised.out);
    assert.match(promised.stdout, /: promised: new\.R1$/m);

    git('commit', '-q', '-am', 'the user promised it');
    const approved = git('rev-parse', 'HEAD').trim().slice(0, 7);
    edit('src/store.js', 'tasks.push(task);', 'tasks.unshift(task);');
    write(BOOK, book(LIST_RULE(), rule('new.R1', { Covers: 'src/store.js «export function add(tasks, task)»' }, { sentence: 'For some cases, it holds.' })));
    const loosened = call('check', '--base', base);
    assert.equal(loosened.status, 1, loosened.out);
    assert.match(loosened.stdout, new RegExp(`new\\.R1: its sentence changed since ${approved}, with no new Decision:`));
    assert.match(loosened.stdout, /: promised: new\.R1$/m);
    assert.match(call('find', '--base', base).stdout, /^new\.R1 \[as approved\] .*\n {2}For every case of new\.R1, the promise holds\.$/m);
    write(BOOK, book(LIST_RULE()));
    const gone = call('check', '--base', base).stdout.match(/new\.R1: gone since \w+/g);
    assert.deepEqual(gone, [`new.R1: gone since ${approved}`], 'said once');
  }, book(LIST_RULE(), draft));
});

test('R4 a Decision: or an Approved: that a rule loses explains no other change of it', () => {
  withBook(({ base, call, write }) => {
    write(BOOK, book(LIST_RULE({}, { sentence: 'For some lists, the order holds.' })));
    assert.match(call('check', '--base', base).stdout, /late-first\.R1: its sentence changed since/);
    write(BOOK, book(LIST_RULE({ Status: 'undecided', Approved: null })));
    assert.match(call('check', '--base', base).stdout, /late-first\.R1: it is undecided now since/);
  }, book(LIST_RULE({ Decision: NEW_DECISION })));
});

test('R4 a rule approved in the branch that a merge of the default one drops is gone', () => {
  withYounger(({ approved, base, call, commit, git, write }) => {
    const theirs = book(LIST_RULE(), rule('other.R1'));
    git('branch', 'feature');
    git('checkout', '-q', '-b', 'default', base);
    commit(theirs, 'another feature');
    git('checkout', '-q', 'feature');
    git('merge', '-q', '-s', 'ours', '--no-commit', 'default');
    commit(theirs, 'a merge that takes their side of the book');
    for (const from of [base, 'default']) {
      const result = call('check', '--base', from);
      assert.equal(result.status, 1, result.out);
      assert.match(result.stdout, new RegExp(`new\\.R1: gone since ${approved};`), from);
      assert.doesNotMatch(result.stdout, /other\.R1: /, 'theirs is new, and nothing else');
    }
  });
});

test('R4 the test of a rule approved after the base goes with it, and the rules of a file taken out are still missed', () => {
  withYounger(({ approved, base, call, repo, write }) => {
    write(BOOK, book(LIST_RULE(), rule('new.R1', { Status: 'revoked', Covers: null, Proof: null, Decision: NEW_DECISION })));
    const result = call('check', '--base', base);
    assert.equal(result.status, 1, result.out);
    assert.match(result.stdout, /new\.R1: revoked, and its test is still there: test\/store\.test\.js «todo\.R1/);
    const born = `${base}~1`;
    rmSync(join(repo, BOOK));
    for (const command of ['find', 'check']) {
      const gone = call(command, '--base', born);
      assert.equal(gone.status, 1, `${command}: ${gone.out}`);
      assert.match(gone.stdout, new RegExp(`the rule book was on at ${base.slice(0, 7)}, and every rule`), command);
    }
    assert.notEqual(approved, base.slice(0, 7));
  }, { Proof: 'test/store.test.js «todo.R1 a new task is kept»' });
});

test('R3 find --base also looks where a rule approved after the base was when it was approved', () => {
  withYounger(({ base, call, edit, write }) => {
    edit('src/store.js', 'tasks.push(task);', 'tasks.unshift(task);');
    write(BOOK, book(LIST_RULE(), rule('new.R1', { Covers: 'src/export/csv.js' })));
    const { stdout } = call('find', '--base', base);
    assert.deepEqual(section(stdout, 'REACHED'), ['new.R1'], stdout);
    assert.match(stdout, /^test\/store\.test\.js$/m, 'and runs the test it had');
    assert.match(stdout, /^new\.R1 \[as approved\] /m, 'and gives the words it was approved with');
  }, { Covers: 'src/store.js «export function add(tasks, task)»', Proof: 'test/store.test.js «todo.R1 a new task is kept»' });
});

test('a rule that is new and already revoked, with nothing to compare it with, is told apart, in git or not', () => {
  withBook(({ base, call, git, write }) => {
    write(BOOK, book(LIST_RULE(), rule('new.R1', { Status: 'revoked', Covers: null, Decision: NEW_DECISION }), rule('new.R2')));
    for (const when of ['before the commit', 'after it']) {
      if (when === 'after it') git('commit', '-q', '-am', 'feature');
      const result = call('check', '--base', base);
      assert.equal(result.status, 0, result.out);
      assert.match(result.stdout, /: new: new\.R1 \(already revoked\), new\.R2$/m, when);
    }
  }, book(LIST_RULE()));
});

test('what only the user can settle about a rule is shown to who changes its code, and counted apart', () => {
  const Question = 'does it hold for a list with no date? the guide says yes, the screen shows no';
  const open = { Status: 'undecided', Approved: null };
  withBook(({ base, call, edit }) => {
    const sound = call('check');
    assert.equal(sound.status, 0, sound.out);
    assert.match(sound.stdout, /^note: 2 rule\(s\) undecided, with something only the user can settle: late-first\.R1, todo\.R1$/m);
    assert.doesNotMatch(sound.stdout, /other fields/);
    assert.match(call('find', 'src/store.js').stdout, /^late-first\.R1 \[undecided\] \[question\] /m);
    edit('src/store.js', '!task.done', 'true');
    assert.ok(call('find', '--base', base).stdout.includes(`\n  Question: ${Question}\n`));
  }, book(LIST_RULE({ ...open, Question }), ADD_RULE({ ...open, Broken: 'the last one is lost' }), rule('kept.R1', open), rule('known.R1', { Broken: 'fails with a tie' }),
    rule('refused.R1', { ...open, Question, Decision: '2026-12-25, owner: no promise about it' })));
  const many = Array.from({ length: 23 }, (_, i) => rule(`many.R${i + 1}`, { ...open, Question }));
  withBook(({ call }) => {
    const [, ids, more] = /only the user can settle: (.*?) and (\d+) more$/m.exec(call('check').stdout);
    assert.equal(ids.split(', ').length + Number(more), 23, 'a long list says how many it leaves out');
  }, book(...many));
});

// --------------------------------------------------- on, off, git and arguments

test('without the file or without the mark line the book is off: every command exits 2, changes nothing and says which', () => {
  withBook(({ call, repo, write }) => {
    const commands = [['find', 'src/store.js'], ['find', '--base', 'HEAD~1'], ['show', 'todo.R1'], ['check'], ['check', '--base', 'HEAD~1']];
    for (const line of ['', `The line ${MARK} turns it on.`, '<!-- vibeflow:rules:start -->']) {
      write(BOOK, book(LIST_RULE()).replace(MARK, line));
      for (const args of commands) {
        const result = call(...args);
        assert.equal(result.status, 2, `${args.join(' ')}, with "${line}": ${result.out}`);
        assert.ok(result.stdout.includes(MARK), result.out);
      }
    }
    rmSync(join(repo, BOOK));
    for (const args of commands) {
      const result = call(...args);
      assert.equal(result.status, 2, `${args.join(' ')}: ${result.out}`);
      assert.match(result.stdout, /\.vibeflow\/rules\.md/);
    }
  }, book(LIST_RULE()).replace(MARK, 'It was never on.'));
});

test('in a linked worktree that lacks the file, the script says that the main checkout has it', () => {
  withSandbox((box) => {
    box.write('.gitignore', '.vibeflow/\n');
    box.git('add', '-A');
    box.git('commit', '-q', '-m', 'ignore');
    box.write(BOOK, book(rule('a.R1', { Covers: 'src/rules.ts' })));
    const linked = join(box.root, 'linked');
    box.git('worktree', 'add', '-q', linked);
    const result = runScript(SCRIPT, ['check', linked], box.env());
    assert.equal(result.status, 2, result.out);
    assert.match(result.stdout, /main checkout/);
    assert.ok(result.stdout.includes(join('repo', BOOK)), result.stdout);
  });
});

test('check says when git ignores the book, and gives the missing line only where the line is enough', () => {
  withSandbox((box) => {
    box.write(BOOK, book(rule('a.R1', { Covers: 'src/rules.ts' })));
    const check = () => runScript(SCRIPT, ['check', box.repo], box.env());
    assert.doesNotMatch(check().stdout, /ignores/);
    box.write('.vibeflow/.gitignore', '/*\n!/.gitignore\n!/rules.md\n');
    assert.doesNotMatch(check().stdout, /ignores/, 'the line that puts it in git is no reason to warn');
    box.write('.vibeflow/.gitignore', '/*\n!/.gitignore\n!/index.md\n');
    const inside = check();
    assert.equal(inside.status, 0, 'a book kept out of git on purpose is no finding');
    assert.match(inside.stdout, /git ignores .*!\/rules\.md/);
    box.write('.gitignore', '.vibeflow/\n');
    const outside = check().stdout;
    assert.match(outside, /git ignores .*\.gitignore:1/);
    assert.doesNotMatch(outside, /!\/rules\.md/);
  });
});

test('the book works outside git, where only --base needs it', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vibeflow-rule-book-'));
  try {
    mkdirSync(join(dir, '.vibeflow'));
    writeFileSync(join(dir, 'a.txt'), 'text\n');
    writeFileSync(join(dir, BOOK), book(rule('a.R1', { Covers: 'a.txt «text»' })));
    const env = hermeticEnv(dir, { GIT_CEILING_DIRECTORIES: undefined });
    assert.equal(runScript(SCRIPT, ['check', dir], env).status, 0);
    assert.match(runScript(SCRIPT, ['find', dir, 'a.txt'], env).stdout, /^a\.R1 /m);
    assert.equal(runScript(SCRIPT, ['check', dir, '--base', 'HEAD'], env).status, 64);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a book or a folder that cannot be read is an error, never a project with no book', { skip: process.getuid?.() === 0 && 'root reads everything' }, () => {
  withBook(({ call, repo, root }) => {
    for (const [path, mode] of [[join(repo, BOOK), 0o644], [root, 0o755]]) {
      chmodSync(path, 0);
      try {
        const result = call('check');
        assert.equal(result.status, 64, `${path}: ${result.out}`);
        assert.match(result.stderr, /^rule-book: /);
      } finally {
        chmodSync(path, mode);
      }
    }
  });
});

test('bad arguments exit 64 with a line on stderr', () => {
  withBook(({ base, call, repo, env }) => {
    const cases = [
      ['find'], ['find', '--base'], ['find', '--base', base, 'src/store.js'], ['find', '--bogus', 'src/store.js'], ['find', '--base', 'no-such-commit'],
      ['show'], ['show', 'late-first.R1', '--base', base], ['check', 'extra'], ['check', '--base'], ['check', '--base', 'no-such-commit'],
    ];
    for (const args of cases) {
      const result = call(...args);
      assert.equal(result.status, 64, `${args.join(' ')}: ${result.out}`);
      assert.match(result.stderr, /^rule-book: /, args.join(' '));
    }
    for (const args of [[], ['list', repo], ['check'], ['check', join(repo, 'no-such-folder')], ['find']]) {
      assert.equal(runScript(SCRIPT, args, env()).status, 64, args.join(' '));
    }
  });
});

// --------------------------------------------------------------- the documents

test('the example of rule-book.md is a rule the script reads with every field it teaches', () => {
  const text = readFileSync(join(LOOP_DIR, 'rule-book.md'), 'utf8');
  const example = /```markdown\n([\s\S]*?)```/.exec(text)?.[1];
  assert.ok(example, 'rule-book.md has an example of the file');
  withSandbox((box) => {
    box.write(BOOK, example);
    box.write('src/store.js', '  list(now = new Date()) {\n  }\n');
    box.write('test/store.test.js', "test('late-first.R1 lists the overdue tasks first', () => {});\n");
    const result = runScript(SCRIPT, ['check', box.repo], box.env());
    assert.equal(result.status, 0, result.out);
    assert.match(result.stdout, /1 active/);
  });
  const usage = runScript(SCRIPT, ['--help'], hermeticEnv(tmpdir())).stdout;
  const source = readFileSync(join(SCRIPTS_DIR, SCRIPT), 'utf8');
  const fields = [.../const FIELDS = \[([^\]]*)\]/.exec(source)[1].matchAll(/'(\w+)'/g)].map((match) => match[1]);
  assert.ok(fields.length >= 10, fields.join(', '));
  for (const field of fields) assert.ok(text.includes(`\`${field}:\``), `rule-book.md describes ${field}:`);
  for (const status of ['active', 'undecided', 'revoked']) assert.ok(text.includes(`\`${status}\``), `rule-book.md describes ${status}`);
  assert.ok(usage.includes(MARK) && text.includes(MARK), 'both name the line that turns the book on');
});
