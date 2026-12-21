// The review package reads what git stores, never what a textconv driver or an external diff
// turns it into: a project that decrypts in the diff (SOPS, git-crypt with a textconv) must not
// find the clear text in a file under .vibeflow/reviews/. A new file outside git is read from
// the disk, where a filter or a textconv driver says it is kept in the clear, so it stays out.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { SCRIPTS_DIR, runScript, withSandbox } from './loop-helpers.mjs';

// The clear text of the tests, put together in pieces so no scanner reads the repository as
// holding a secret. The stored form is its ROT13, and the fake driver turns it back.
const CLEAR = ['exemplo', 'texto', 'claro', 'de', 'teste'].join('-');
const CLEAR_TWO = ['outro', 'exemplo', 'claro', 'trocado'].join('-');
const rot13 = (text) => text.replace(/[A-Za-z]/g, (c) => {
  const start = c <= 'Z' ? 65 : 97;
  return String.fromCharCode(((c.charCodeAt(0) - start + 13) % 26) + start);
});
// A stored line whose fields the driver splits on ";": through the driver, one stored line reads
// as several. `git diff --numstat` never applies a textconv, so Files and lines always counts the
// stored lines; what keeps the diff in the package matching that count is --no-textconv on the
// content diff, the one that prints the lines.
const stored = (...words) => `${words.map(rot13).join(';')}\n`;

// A textconv that decodes ROT13 and splits on ";", and a filter whose clean step encodes (the
// file is in the clear on disk and stored encoded, like git-crypt).
function addDrivers(box) {
  box.writeExecutable('fake-decode', "#!/bin/sh\ntr 'A-Za-z;' 'N-ZA-Mn-za-m\\n' < \"$1\"\n");
  box.writeExecutable('fake-crypt', "#!/bin/sh\ntr 'A-Za-z' 'N-ZA-Mn-za-m'\n");
}

function configureDrivers(box, scope = []) {
  box.git('config', ...scope, 'diff.decode.textconv', 'fake-decode');
  box.git('config', ...scope, 'filter.crypt.clean', 'fake-crypt');
  box.git('config', ...scope, 'filter.crypt.smudge', 'fake-crypt');
}

function pack(box, dir = box.repo, base = box.base) {
  const out = join(box.root, 'out', 'package.md');
  const result = runScript('review-package.mjs', [dir, base, out], box.env());
  assert.equal(result.status, 0, result.out);
  return readFileSync(out, 'utf8');
}

function assertNoClear(text, ...clear) {
  for (const value of clear) {
    assert.ok(!text.includes(value), `the clear text ${value} is in the package:\n${text}`);
  }
}

function commitBase(box, files, attributes) {
  for (const [path, text] of Object.entries(files)) box.write(path, text);
  if (attributes !== undefined) box.write('.gitattributes', attributes);
  box.git('add', '-A');
  box.git('commit', '-q', '-m', 'encrypted files');
  return box.git('rev-parse', 'HEAD').trim();
}

// Each changed file's counts under Files and lines, and the + and - lines its diff carries in
// the package.
function counts(text, path) {
  const line = text.split('\n').find((row) => row.startsWith(`${path} | `));
  assert.ok(line, `no Files and lines row for ${path}:\n${text}`);
  const [, added, removed] = /\| \+(\d+) -(\d+)/.exec(line);
  const diff = text.slice(text.indexOf('## Diff (base to worktree'));
  const chunk = diff.split(/^(?=diff --git )/m).find((piece) => piece.startsWith(`diff --git a/${path} `));
  assert.ok(chunk, `no diff for ${path} in the package`);
  const body = chunk.split('\n').filter((row) => !row.startsWith('+++') && !row.startsWith('---'));
  return {
    listed: [Number(added), Number(removed)],
    inDiff: [body.filter((row) => row.startsWith('+')).length, body.filter((row) => row.startsWith('-')).length],
  };
}

// --- the git calls of the kit -----------------------------------------------------------------

// The git subcommand of a list literal: its first string that is not an option nor the value of
// a -c or -C, with spreads and variables skipped, in any quotes. `['check-attr', ..., 'diff']`
// names the attribute, not the subcommand, so it is not a call.
function subcommandOf(values) {
  for (let i = 0; i < values.length; i += 1) {
    if (values[i] === '-c' || values[i] === '-C') i += 1;
    else if (!values[i].startsWith('-')) return values[i];
  }
  return null;
}

// Every list literal of the kit scripts whose subcommand is diff, show or log, with its strings.
function gitCalls() {
  const calls = [];
  for (const name of readdirSync(SCRIPTS_DIR).filter((file) => file.endsWith('.mjs'))) {
    const source = readFileSync(join(SCRIPTS_DIR, name), 'utf8');
    for (const list of source.matchAll(/\[[^[\]]*\]/g)) {
      const values = [...list[0].matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((match) => match[2]);
      if (['diff', 'show', 'log'].includes(subcommandOf(values))) {
        calls.push({ where: `${name}: ${list[0].slice(0, 120)}`, values });
      }
    }
  }
  return calls;
}

test('the reader of the kit calls finds a call by its subcommand, in any place and quotes', () => {
  const found = (text) => ['diff', 'show', 'log'].includes(subcommandOf(
    [...text.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)].map((match) => match[2]),
  ));
  assert.ok(found(`[...COMMON, "diff", base]`));
  assert.ok(found("['-c', 'core.quotepath=off', `log`, '--oneline']"));
  assert.ok(found("['-C', '/repo', 'show', 'HEAD']"));
  assert.ok(!found("['check-attr', '-z', '--stdin', 'filter', 'diff']"));
  assert.ok(!found("['ls-files', '--others']"));
});

test('every diff, show and log call of the kit scripts passes --no-textconv and --no-ext-diff', () => {
  const calls = gitCalls();
  // The calls of review-package.mjs, check-probes.mjs and perimeter.mjs: a reader that finds
  // fewer has stopped reading them.
  assert.ok(calls.length >= 12, `only ${calls.length} call(s) found`);
  for (const call of calls) {
    assert.ok(call.values.includes('--no-textconv'), `no --no-textconv in ${call.where}`);
    assert.ok(call.values.includes('--no-ext-diff'), `no --no-ext-diff in ${call.where}`);
  }
});

// git runs a submodule's own diff without the parent's --no-textconv when diff.submodule asks
// for it in full: every call that prints lines or counts them fixes the short form.
test('every kit call that reads content or counts lines fixes the submodule form', () => {
  const reads = gitCalls().filter(({ values }) => values.some((value) => (
    ['--numstat', '--stat', '--no-index', '-p', '--patch'].includes(value) || /^-U\d+$/.test(value)
  )));
  // The numstat, the content diff and the new-file diff of review-package.mjs.
  assert.ok(reads.length >= 3, `only ${reads.length} call(s) found`);
  for (const call of reads) {
    assert.ok(call.values.includes('--submodule=short'), `no --submodule=short in ${call.where}`);
  }
});

// --- tracked files: the stored content, never the converted one -------------------------------

test('a changed tracked file goes in as git stores it, not as its textconv driver prints it', () => {
  withSandbox((box) => {
    addDrivers(box);
    configureDrivers(box);
    const base = commitBase(box, { 'config/app.enc': stored(CLEAR, 'um', 'dois') }, 'config/*.enc diff=decode\n');
    box.write('config/app.enc', stored(CLEAR_TWO, 'um', 'dois'));
    const text = pack(box, box.repo, base);
    assertNoClear(text, CLEAR, CLEAR_TWO);
    assert.ok(text.includes(`+${stored(CLEAR_TWO, 'um', 'dois').trimEnd()}`), 'the stored line is in the diff');
    const { listed, inDiff } = counts(text, 'config/app.enc');
    assert.deepEqual(listed, inDiff, 'Files and lines counts the diff the package carries');
    assert.deepEqual(listed, [1, 1]);
  });
});

test('a renamed tracked file and a new tracked file go in as git stores them', () => {
  withSandbox((box) => {
    addDrivers(box);
    configureDrivers(box);
    const lines = Array.from({ length: 8 }, (_, i) => `linha${i}\n`).join('');
    const base = commitBase(box, { 'config/old.enc': `${lines}${stored(CLEAR, 'um')}` }, '*.enc diff=decode\n');
    box.git('mv', 'config/old.enc', 'config/new.enc');
    box.write('config/new.enc', `${lines}${stored(CLEAR_TWO, 'um')}`);
    box.write('config/added.enc', stored(CLEAR, 'tres'));
    box.git('add', '-A');
    const text = pack(box, box.repo, base);
    assertNoClear(text, CLEAR, CLEAR_TWO);
    assert.match(text, /^config\/old\.enc => config\/new\.enc \| \+1 -1$/m);
    assert.match(text, /^config\/added\.enc \| \+1 -0 \| new$/m);
  });
});

test('a tracked file kept through a filter goes in as the filter stores it', () => {
  withSandbox((box) => {
    addDrivers(box);
    configureDrivers(box);
    const base = commitBase(box, { 'secret/a.txt': `${CLEAR}\n` }, 'secret/** filter=crypt\n');
    box.write('secret/a.txt', `${CLEAR_TWO}\n`);
    const text = pack(box, box.repo, base);
    assertNoClear(text, CLEAR, CLEAR_TWO);
    assert.ok(text.includes(`+${rot13(CLEAR_TWO)}`), 'the stored, encoded line is in the diff');
  });
});

// --- new files outside git: read from the disk, so a filter or a textconv keeps them out ------

test('a new file outside git under a filter or a textconv driver is withheld with its reason', () => {
  withSandbox((box) => {
    addDrivers(box);
    configureDrivers(box);
    const base = commitBase(box, {}, 'secret/** filter=crypt\n*.enc diff=decode\n*.bin filter=lfs\n*.py diff=python\n');
    box.write('secret/plain.txt', `${CLEAR}\n`);
    box.write('config/new.enc', stored(CLEAR_TWO, 'um'));
    box.write('assets/big.bin', 'lfs pointer stand-in\n');
    box.write('src/tool.py', 'def tool():\n    return 1\n');
    const text = pack(box, box.repo, base);
    assertNoClear(text, CLEAR, CLEAR_TWO, rot13(CLEAR_TWO));
    assert.match(text, /^WITHHELD: 2 file diff\(s\) left out because a line looks like a secret or credential, or because a new file outside git is kept through a filter or a textconv driver\. Read them with git before judging:$/m);
    assert.match(text, /^- secret\/plain\.txt \(\d+ bytes on disk, not read: new outside git with filter "crypt", so the disk copy may be in the clear\)$/m);
    assert.match(text, /^- config\/new\.enc \(\d+ bytes on disk, not read: new outside git with diff "decode", whose driver has a textconv, so the disk copy may be in the clear\)$/m);
    assert.match(text, /^## New file: assets\/big\.bin$/m, 'a file under filter=lfs comes in whole');
    assert.match(text, /^## New file: src\/tool\.py$/m, 'a diff driver without textconv lets the file in');
    assert.match(text, /^- secret\/plain\.txt$/m, 'the withheld file is still in the New files list');
  });
});

test('a new file with a secret line and one under a textconv count together under WITHHELD', () => {
  withSandbox((box) => {
    addDrivers(box);
    configureDrivers(box);
    const base = commitBase(box, {}, '*.enc diff=decode\n');
    box.write('config/new.enc', stored(CLEAR, 'um'));
    box.write('notes/local.txt', `local notes\n${'AWS_ACCESS'}_KEY_ID=${'AK'}${'IA'}${'IOSFODNN7EXAMPLE'}\n`);
    const text = pack(box, box.repo, base);
    assert.match(text, /^WITHHELD: 2 file diff\(s\) left out because a line looks like a secret or credential, or because/m);
    assert.match(text, /^- notes\/local\.txt \(\d+ bytes, line 2\)$/m);
    assert.match(text, /^- config\/new\.enc \(\d+ bytes on disk, not read: /m);
  });
});

// --- where the attributes come from ------------------------------------------------------------

test('attributes from .git/info/attributes hold in a linked worktree', () => {
  withSandbox((box) => {
    addDrivers(box);
    configureDrivers(box);
    const base = commitBase(box, { 'config/app.enc': stored(CLEAR, 'um') });
    mkdirSync(join(box.repo, '.git/info'), { recursive: true });
    appendFileSync(join(box.repo, '.git/info/attributes'), '*.enc diff=decode\nsecret/** filter=crypt\n');
    const linked = join(box.root, 'linked');
    box.git('worktree', 'add', '-q', '-b', 'linked', linked, base);
    writeFileSync(join(linked, 'config/app.enc'), stored(CLEAR_TWO, 'um'));
    mkdirSync(join(linked, 'secret'), { recursive: true });
    writeFileSync(join(linked, 'secret/plain.txt'), `${CLEAR}-novo\n`);
    const text = pack(box, linked, base);
    assertNoClear(text, CLEAR, CLEAR_TWO);
    assert.match(text, /^- secret\/plain\.txt \(\d+ bytes on disk, not read: new outside git with filter "crypt"/m);
    const { listed, inDiff } = counts(text, 'config/app.enc');
    assert.deepEqual(listed, inDiff);
  });
});

test('attributes and drivers from the global configuration hold too', () => {
  withSandbox((box) => {
    addDrivers(box);
    const attributes = join(box.home, 'attributes');
    writeFileSync(attributes, '*.enc diff=decode\nsecret/** filter=crypt\n');
    box.git('config', '--global', 'core.attributesFile', attributes);
    configureDrivers(box, ['--global']);
    const base = commitBase(box, { 'config/app.enc': stored(CLEAR, 'um') });
    box.write('config/app.enc', stored(CLEAR_TWO, 'um'));
    box.write('config/other.enc', stored(CLEAR, 'dois'));
    box.write('secret/plain.txt', `${CLEAR}\n`);
    const text = pack(box, box.repo, base);
    assertNoClear(text, CLEAR, CLEAR_TWO);
    assert.match(text, /^- config\/other\.enc \(\d+ bytes on disk, not read: new outside git with diff "decode"/m);
    assert.match(text, /^- secret\/plain\.txt \(\d+ bytes on disk, not read: new outside git with filter "crypt"/m);
  });
});

test('an external diff driver never runs for the package', () => {
  withSandbox((box) => {
    box.writeExecutable('fake-external', `#!/bin/sh\necho ${CLEAR}\n`);
    box.git('config', 'diff.external', 'fake-external');
    box.git('config', 'diff.ext.command', 'fake-external');
    const base = commitBase(box, { 'config/app.txt': 'um\n' }, '*.txt diff=ext\n');
    box.write('config/app.txt', 'dois\n');
    box.write('config/new.txt', 'tres\n');
    const text = pack(box, box.repo, base);
    assertNoClear(text, CLEAR);
    assert.match(text, /^\+dois$/m);
    assert.match(text, /^## New file: config\/new\.txt$/m, 'a driver with a command and no textconv lets the new file in');
  });
});

// --- submodules: the pointer, whatever diff.submodule says ------------------------------------

// Breaks when the content diff leaves --submodule to the config: under diff.submodule=diff git
// runs the submodule's own diff without --no-textconv, its driver decodes, and the package
// carries vendor/sub/a.enc while Files and lines counts vendor/sub.
test('a submodule goes in as its commit line under any diff.submodule, counted as listed', () => {
  withSandbox((box) => {
    addDrivers(box);
    const upstream = join(box.root, 'upstream');
    mkdirSync(upstream, { recursive: true });
    const at = (cwd) => (...args) => {
      const result = spawnSync('git', args, { cwd, env: box.env(), encoding: 'utf8' });
      if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
      return result.stdout;
    };
    const setUp = (cwd) => {
      const git = at(cwd);
      git('config', 'user.name', 'Vibeflow Test');
      git('config', 'user.email', 'test@vibeflow.invalid');
      git('config', 'commit.gpgsign', 'false');
      git('config', 'diff.decode.textconv', 'fake-decode');
      return git;
    };
    at(upstream)('init', '-q', '-b', 'main');
    const up = setUp(upstream);
    writeFileSync(join(upstream, '.gitattributes'), '*.enc diff=decode\n');
    writeFileSync(join(upstream, 'a.enc'), stored(CLEAR, 'um'));
    up('add', '-A');
    up('commit', '-q', '-m', 'one');
    box.git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', upstream, 'vendor/sub');
    box.git('commit', '-q', '-m', 'add the submodule');
    const base = box.git('rev-parse', 'HEAD').trim();
    const inner = setUp(join(box.repo, 'vendor/sub'));
    writeFileSync(join(box.repo, 'vendor/sub/a.enc'), stored(CLEAR_TWO, 'um'));
    inner('commit', '-q', '-am', 'two');
    for (const form of [null, 'diff', 'log']) {
      if (form) box.git('config', 'diff.submodule', form);
      const text = pack(box, box.repo, base);
      assertNoClear(text, CLEAR, CLEAR_TWO);
      assert.ok(!text.includes('diff --git a/vendor/sub/a.enc'), `diff.submodule=${form}: the inner file is in the package`);
      assert.match(text, /^\+Subproject commit [0-9a-f]{40}$/m, `diff.submodule=${form}`);
      const { listed, inDiff } = counts(text, 'vendor/sub');
      assert.deepEqual(listed, inDiff, `diff.submodule=${form}: Files and lines counts the diff the package carries`);
      assert.deepEqual(listed, [1, 1]);
    }
  });
});
