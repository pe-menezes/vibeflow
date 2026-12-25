// `rule-book.mjs size`, the count that `analyze --rules` does before it reads an area: the lines
// written by hand in each place, the rules it already has, and what a place over the limit splits
// into. The R2 of the spec, "no code of an area over the limit is read", rests on this number.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { LOOP_DIR, hermeticEnv, runScript, withSandbox } from './loop-helpers.mjs';

const MARK = '<!-- vibeflow:rules -->';
const lines = (count, text = 'x') => `${Array(count).fill(text).join('\n')}\n`;
const rule = (id, covers, status = 'active') => `## ${id} Title\n\nIt holds.\n\n- Source: issue 1\n- Covers: ${covers}\n- Proof: none: no test yet\n- Status: ${status}\n- Approved: maintainer, 2026-12-24, in review\n`;

function withFiles(files, run) {
  return withSandbox((box) => {
    box.git('rm', '-rqf', '.'); // the files every sandbox starts with
    for (const [path, text] of Object.entries(files)) box.write(path, text);
    box.git('add', '-A');
    return run((...places) => runScript('rule-book.mjs', ['size', box.repo, ...places], box.env()), box);
  });
}
const said = (result) => {
  assert.equal(result.status, 0, result.out);
  return result.stdout.trimEnd().split('\n');
};

test('each place comes with its lines, its files and the rules it has; a rule of somewhere else or revoked is not one', () => {
  withFiles({
    'src/a.js': lines(10), 'src/deep/b.js': lines(5), 'srcs/c.js': lines(3),
    '.vibeflow/rules.md': ['# Rules', MARK, '', rule('a.R1', 'src/a.js «x»'), rule('a.R2', 'src/deep', 'undecided'), rule('a.R3', 'src/a.js', 'revoked'), rule('c.R1', 'srcs/c.js')].join('\n'),
  }, (size) => {
    assert.deepEqual(said(size('src')), ['src: 15 line(s) in 2 file(s); 2 rule(s), 1 undecided']);
    assert.deepEqual(said(size('src/deep', 'srcs/c.js')), ['src/deep: 5 line(s) in 1 file(s); 1 rule(s), 1 undecided', 'srcs/c.js: 3 line(s) in 1 file(s); 1 rule(s)', 'total: 8 line(s)']);
    assert.deepEqual(said(size('.')), ['.: 18 line(s) in 3 file(s); 3 rule(s), 1 undecided'], 'the rule book itself is not read as code');
  });
});

test('the rules of a place are the ones find gives it, and the ones of a block leave out those of another block', () => {
  const store = ['export function add(list, item) {', '  list.push(item);', '}', '', 'export function clear(list) {', '  list.length = 0;', '}', ''].join('\n');
  withFiles({
    'src/list/store.js': store, 'src/page.js': lines(2),
    '.vibeflow/rules.md': ['# Rules', MARK, '', rule('a.R1', 'src'), rule('a.R2', 'src/list/store.js'), rule('a.R3', 'src/list/store.js «function add(»'), rule('a.R4', 'src/page.js')].join('\n'),
  }, (size) => {
    assert.match(said(size('src/list'))[0], /; 3 rule\(s\)$/, 'the rule of the folder above holds here too');
    assert.match(said(size('src/list/store.js «function add(»'))[0], /; 3 rule\(s\)$/);
    assert.match(said(size('src/list/store.js «function clear(»'))[0], /; 2 rule\(s\)$/);
  });
});

test('a line longer than it can be read at a glance counts as the lines it would take, and an empty one as one', () => {
  withFiles({ 'a.md': `${'w'.repeat(100)}\n\n${'w'.repeat(101)}\n${'w'.repeat(950)}\n`, 'b.md': 'no line end' }, (size) => {
    assert.deepEqual(said(size('a.md', 'b.md')), ['a.md: 14 line(s) in 1 file(s); 0 rule(s)', 'b.md: 1 line(s) in 1 file(s); 0 rule(s)', 'total: 15 line(s)']);
  });
});

test('a place that quotes a line is the block that line opens, and a file two places hold is counted once', () => {
  const store = ['export function add(list, item) {', '  list.push(item);', '  return list;', '}', '', 'export function clear(list) {', '  list.length = 0;', '}', ''].join('\n');
  withFiles({ 'src/store.js': store }, (size) => {
    assert.deepEqual(said(size('src/store.js «function add(»')), ['src/store.js «function add(»: 4 line(s) in 1 file(s); 0 rule(s)']);
    assert.equal(said(size('src/store.js «function add(»', 'src/store.js «function clear(»')).at(-1), 'total: 7 line(s)');
    assert.equal(said(size('src', 'src/store.js', 'src/store.js «function add(»')).at(-1), 'total: 8 line(s)');
    assert.deepEqual(said(size('src/store.js «no such line»')), ['attention: no line of src/store.js holds «no such line»', 'src/store.js «no such line»: 0 line(s) in 1 file(s); 0 rule(s)']);
  });
});

test('a section of a document is the one find reads, a code fence in it included', () => {
  const guide = ['# Guide', '', '## Install', '', '```bash', '# a comment, and no heading', 'npm install', '```', '', 'Then run it.', '', '## Use', '', 'Type it.', ''].join('\n');
  // What opens a text in code opens nothing in the prose that speaks of it.
  const about = ['# Guide', '', '## Install', '', 'A text opens with """ there.', '', '## Use', '', 'And closes with """ too.', ''].join('\n');
  // Two headings in a row: in code, a line that opens with # is the comment above the next one.
  const close = '# Guide\n## Install\ntext\n';
  withFiles({ 'docs/guide.md': guide, 'docs/about.md': about, 'docs/close.md': close }, (size) => {
    assert.match(said(size('docs/close.md «## Install»'))[0], /: 2 line\(s\) in 1 file/);
    assert.match(said(size('docs/guide.md «## Install»'))[0], /: 9 line\(s\) in 1 file/);
    assert.match(said(size('docs/about.md «## Install»'))[0], /: 4 line\(s\) in 1 file/);
  });
});

test('a file counts the same with either line end, and one that cannot be read is not an empty one', { skip: process.getuid?.() === 0 && 'root reads every file' }, () => {
  const full = 'x'.repeat(100);
  withFiles({ 'src/unix.js': `${full}\n${full}\n`, 'src/windows.js': `${full}\r\n${full}\r\n`, 'gen/a.js': '// @generated\r\nx\r\n', 'src/locked.js': lines(3) }, (size, box) => {
    assert.match(said(size('src/unix.js'))[0], /: 2 line/);
    assert.match(said(size('src/windows.js'))[0], /: 2 line/);
    assert.equal(said(size('gen')).at(-1), 'left out of the count: 1 generated or data (gen/a.js)');
    chmodSync(join(box.repo, 'src/locked.js'), 0o000);
    assert.deepEqual(said(size('src')), ['src: 4 line(s) in 2 file(s); 0 rule(s)', 'left out of the count: 1 binary (src/locked.js)']);
    chmodSync(join(box.repo, 'src/locked.js'), 0o644);
  });
});

test('a link is not counted, in git or out of it: its file has a name of its own, or is not of the repository', () => {
  const outside = mkdtempSync(join(tmpdir(), 'vibeflow-size-out-'));
  try {
    writeFileSync(join(outside, 'far.js'), lines(900));
    withFiles({ 'src/a.js': lines(3) }, (size, box) => {
      symlinkSync('a.js', join(box.repo, 'src/again.js'));
      symlinkSync(join(outside, 'far.js'), join(box.repo, 'src/far.js'));
      box.git('add', '-A');
      assert.deepEqual(said(size('src')), ['src: 3 line(s) in 1 file(s); 0 rule(s)']);
      assert.match(size('src/again.js').stdout, /^attention: no file to count in src\/again\.js: .* or it is a link$/m);
      rmSync(join(box.repo, '.git'), { recursive: true });
      assert.deepEqual(said(runScript('rule-book.mjs', ['size', box.repo, 'src'], box.env({ GIT_CEILING_DIRECTORIES: box.root }))), ['src: 3 line(s) in 1 file(s); 0 rule(s)']);
    });
  } finally {
    rmSync(outside, { recursive: true, force: true });
  }
});

// The two sides of each name: what is left out, and what looks like it and is the project's own.
const LEFT_OUT = {
  test: ['test/a.js', 'tests/deep/a.py', 'src/__tests__/a.ts', 'src/a.test.js', 'src/a_test.go', 'test_a.py', 'src/a-test.rb', 'src/a.spec.ts', 'spec/a_spec.rb', 'spec/support/a.rb', 'lib/Tests/a.cs', 'App.Tests/a.cs', 'app/androidTest/a.kt', 'cypress/a.ts', 'src/CartTest.java', 'src/CartTests.cs', 'src/CartSpec.scala', 'testdata/a.txt', 'fixtures/a.json', 'e2e/a.ts'],
  'generated or data': ['package-lock.json', 'npm-shrinkwrap.json', 'pnpm-lock.yaml', 'packages.lock.json', '.terraform.lock.hcl', 'uv.lock', 'bun.lockb', 'gradle.lockfile', 'go.sum', 'src/a.min.js', 'src/a.js.map', 'data/a.csv', 'src/logo.svg', 'app.snap'],
  'of somebody else': ['vendor/lib/a.go', 'node_modules/a/index.js', 'src/third_party/a.c', 'third-party/a.c'],
};
const COUNTED = ['src/latest.js', 'src/contest/list.js', 'src/testimonials.js', 'src/Latest.java', 'src/blocks.js', 'src/locker.js', 'src/redis-lock.ts', 'src/file_lock.py', 'scripts/rules-lock.mjs', 'bin/with-lock', 'spec/openapi.yaml', 'src/inspect.py', 'src/special.ts', 'src/map.js', 'src/summary.js', 'src/vendor/list.js', 'src/party.js', 'docs/a.md', 'config/a.yaml'];

test('tests, what a tool writes and code of somebody else stay out by their names, and the ones that only look like them count', () => {
  const all = Object.values(LEFT_OUT).flat();
  withFiles(Object.fromEntries([...all, ...COUNTED].map((path) => [path, lines(2)])), (size) => {
    const [first, last] = said(size('.'));
    assert.equal(first, `.: ${2 * COUNTED.length} line(s) in ${COUNTED.length} file(s); 0 rule(s)`);
    assert.deepEqual(last.replace('left out of the count: ', '').replace(/ \([^)]*\)/g, '').split(', ').sort(), Object.entries(LEFT_OUT).map(([why, paths]) => `${paths.length} ${why}`).sort());
    assert.match(last, /generated or data \((?:[^,)]+, ){4}[^,)]+ and \d+ more\)/, 'each one is named, so that a mistake is seen, and a long list is cut');
    assert.match(last, /4 of somebody else \((?:[^,)]+, ){3}[^,)]+\)/);
    for (const [why, paths] of Object.entries(LEFT_OUT)) for (const path of paths) assert.equal(said(size(path)).at(-1), `left out of the count: 1 ${why}${why === 'test' ? '' : ` (${path})`}`, path);
    for (const path of COUNTED) assert.match(said(size(path))[0], /: 2 line\(s\) in 1 file/, path);
  });
});

test('a file that nobody edits by hand, as its first lines say, and one that is no text, stay out', () => {
  // They say it alone, or name a file of the project that writes them.
  const headers = ['// Code generated by protoc-gen-go. DO NOT EDIT.', '# This file is autogenerated', '/* @generated */', '# Auto-generated: run make', '// This source file was automatically generated by a tool', '// AUTOGENERATED FILE. DO NOT MODIFY', '# DO NOT EDIT: this file is auto-generated', '// NOTE: This class is auto generated by a tool',
    '# This file was automatically generated from keys.h', '# Machine-generated by the schema tool', '// Generated. Do not edit.', '// GENERATED CODE - DO NOT MODIFY BY HAND', '// <auto-generated>', '# Automatically generated by Autoconf', '// Auto-generated kernel tables. Do not edit.', '# Generated bindings, do not edit by hand',
    "// Generated data for one codec. Don't edit manually. Run the generator again.", '// Generated by a tool. Do not modify this file.', '# File generated by a tool, do not change it', '// This is code generated by a tool. Do not edit directly.', '// This file was automatically generated and should not be manually edited.', '# Generated by a tool\n# Do not edit it by hand.',
    '/* Generated file */', '// Generated code.', '# This is a generated file! Please edit the source and build it again.', '// This is an autogenerated file by the fonts script', '// WARNING: This file has been generated automatically',
    '# Generated by tools/build.py', '<!-- Generated from `schema.json` by the build -->', '# This file was generated with ./tools/build.py. One line per key.', '# Generated by running `python tools/build.py`', '// Generated using tools/build.py'];
  // What the code generates, the code that writes the notice of what it generates, and what was
  // generated once and is edited since: by a command that starts a project, or by a model.
  const own = ['// The generated ids start at 1', '# How a report is generated', 'const generatedBy = 1;', '# Edit this file by hand', '"""The PDF is auto-generated when the invoice closes."""', '// Ids are autogenerated by the database, so none is set here', 'autogenerated = True', 'generated = load()  # do not change',
    'printf "# this file is auto-generated by make" >> AUTHORS', '# Do not edit the generated ids by hand', '# Generated files live in out/. Do not edit them by hand.', '# Auto-generated code goes to out/', '# Generated code goes to out/', '# Generated on the fly, so nothing is kept', '// This page is generated on the server', '# Generated tables are in schema.json',
    "Generated by 'django-admin startproject' using Django 5.0.", '// Generated on Fri Dec 25 2026 10:00:00 GMT-0300', '// Generated using webpack-cli https://github.com/webpack/webpack-cli', '# This file was generated by the `rspec --init` command. Its tasks are in tools/build.py', '# Generated by tools/gone.py',
    '# Generated by Claude AI', '// Generated with [Claude Code](https://claude.com/claude-code)', '// This file was generated with ChatGPT',
    'This email was automatically generated by the store. Please do not reply.', '// This number is auto-generated by the database.', '// This menu is generated from tools/build.py',
    '@GeneratedValue val id: Long', 'autogenerated(schema)', '// Auto-generated bytes stay in memory', 'generated file = out/report.pdf', '# Generated code (protobuf) goes to out/', 'generatedIds are never used twice; do not change it', 'generated(ids) // do not change it', '# Generated by tools/gone-build.py',
    // A comment inside the code speaks of the line that comes next.
    'CREATE TABLE invoices (\n  -- auto-generated', 'export interface User {\n  /** Auto-generated by the database. */', 'export const bank = {\n  // Generated by the bank. Do not change it.',
    'export const columns = [\n  // auto-generated', 'class Order(Base):\n    # Auto-generated by the bank', '  type Invoice struct {  \n\t// Auto-generated.', 'export interface Invoice {\n  // auto-generated\n  id: string;\n  customer: {',
  ];
  const files = Object.fromEntries([...headers.map((text, i) => [`gen/a${i}.txt`, `${text}\n${lines(3)}`]), ...own.map((text, i) => [`own/a${i}.txt`, `${text}\n${lines(3)}`])]);
  const project = { 'tools/build.py': `"""\nGenerated by build.py: one table per key.\n"""\n`, 'data/schema.json': '{}\n', 'bin/startproject': 'x\n', 'bin/claude-code': 'x\n' };
  withFiles({ ...files, ...project, 'fifth/a.txt': `${lines(4)}# @generated\n`, 'late/a.txt': `${lines(5)}# @generated\n`, 'bin/a.dat': 'a\0b\n', 'one/line.json': `{"text": "${'generated '.repeat(299_998)}@generated"}\n` }, (size) => {
    const [none, out] = said(size('gen'));
    assert.equal(none, 'gen: 0 line(s) in 0 file(s); 0 rule(s)');
    assert.match(out, new RegExp(`^left out of the count: ${headers.length} generated or data \\(`));
    assert.match(said(size('fifth'))[0], /^fifth: 0 line/);
    assert.deepEqual(said(size('own')), [`own: ${own.join('\n').split('\n').length + 3 * own.length} line(s) in ${own.length} file(s); 0 rule(s)`]);
    assert.match(said(size('tools'))[0], /^tools: 3 line/, 'a file that names itself was not written by another');
    assert.match(said(size('late'))[0], /^late: 6 line/, 'only the first lines say it');
    assert.equal(said(size('bin/a.dat')).at(-1), 'left out of the count: 1 binary (bin/a.dat)');
    assert.match(said(size('one'))[0], /^one: 30,001 line/, 'a notice opens the line: one line of data may hold any word');
  });
});

test('over what one run maps the place says so and how many runs it takes, and one place alone says what it splits into', () => {
  withFiles({
    'src/pay/card.js': lines(1200), 'src/pay/refund/a.js': lines(900), 'src/pay/refund/b.js': lines(400), 'src/list.js': lines(2001), 'src/page.js': lines(499), 'docs/a.md': lines(2000),
  }, (size) => {
    assert.deepEqual(said(size('docs')), ['docs: 2,000 line(s) in 1 file(s); 0 rule(s)'], 'the limit itself fits');
    const whole = said(size('src'));
    assert.deepEqual(whole.slice(0, 1), ['src: 5,000 line(s) in 5 file(s); 0 rule(s); over 2,000, so 3 runs or more']);
    assert.deepEqual(whole.slice(whole.indexOf('PARTS, the largest first') + 2), [
      'src/list.js: 2,001; over 2,000 in one file, so take a subject of it', 'src/pay/refund/: 1,300', 'src/pay/card.js: 1,200', 'src/page.js: 499',
    ], 'the folder over it is opened, and what fits stays whole');
    const two = said(size('src/pay/card.js', 'src/pay/refund'));
    assert.equal(two.at(-1), 'total: 2,500 line(s); over 2,000, so 2 runs or more');
    assert.doesNotMatch(two.join('\n'), /PARTS/, 'what the person chose is not split for them');
  });
});

test('a place with many parts lists the largest and sums the rest', () => {
  withFiles(Object.fromEntries(Array.from({ length: 23 }, (_, i) => [`src/p${String(i).padStart(2, '0')}.js`, lines(100 + i)])), (size) => {
    const out = said(size('src'));
    const parts = out.slice(out.indexOf('PARTS, the largest first') + 2);
    assert.equal(parts.length, 21);
    assert.equal(parts[0], 'src/p22.js: 122');
    assert.equal(parts.at(-1), 'and 3 more, with 303 line(s)');
  });
});

test('it needs no rule book and no git, and says when a place is not there', () => {
  withFiles({ 'src/a.js': lines(3), '.vibeflow/rules.md': `# Rules\n\n${rule('a.R1', 'src/a.js')}` }, (size, box) => {
    assert.deepEqual(said(size('src')), ['src: 3 line(s) in 1 file(s); 0 rule(s)'], 'a rule book that is off has no rule');
    assert.deepEqual(said(size('Src')), ['attention: no file to count in Src: git does not have it by this name, from the root of the repository, or it is a link', 'Src: 0 line(s) in 0 file(s); 0 rule(s)']);
    assert.deepEqual(said(size(join(box.repo, 'src/a.js'), `${join(box.repo, 'src/a.js')} «x»`)), ['src/a.js: 3 line(s) in 1 file(s); 0 rule(s)', 'src/a.js «x»: 3 line(s) in 1 file(s); 0 rule(s)', 'total: 3 line(s)'], 'an absolute path, as find takes it');
    for (const args of [[], ['src', '--base', 'HEAD'], ['../out'], [tmpdir()], ['src «']]) {
      const result = size(...args);
      assert.equal(result.status, 64, `${args.join(' ')}: ${result.out}`);
      assert.match(result.stderr, /^rule-book: /, args.join(' '));
    }
  });
  const dir = mkdtempSync(join(tmpdir(), 'vibeflow-size-'));
  try {
    mkdirSync(join(dir, 'src/.cache'), { recursive: true });
    writeFileSync(join(dir, 'src/a.js'), lines(3));
    writeFileSync(join(dir, 'src/.cache/b.js'), lines(3));
    assert.deepEqual(said(runScript('rule-book.mjs', ['size', dir, 'src'], hermeticEnv(dir, { GIT_CEILING_DIRECTORIES: undefined }))), ['src: 3 line(s) in 1 file(s); 0 rule(s)']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the page of the mode, the script and the kit say the same limit', () => {
  const [, limit] = /const AREA_LINES = (\d+);/.exec(readFileSync(join(LOOP_DIR, 'scripts/rule-book.mjs'), 'utf8'));
  const written = Number(limit).toLocaleString('en-US');
  for (const path of ['analyze/rules.md', 'README.md']) assert.ok(readFileSync(join(LOOP_DIR, path), 'utf8').includes(`${written} lines`), `${path} says ${written} lines`);
  assert.match(runScript('rule-book.mjs', ['--help'], hermeticEnv(tmpdir())).stdout, new RegExp(`up to\\s+${limit} lines`));
});
