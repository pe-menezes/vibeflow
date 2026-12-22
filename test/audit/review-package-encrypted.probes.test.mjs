// Audit probes for the review package and encrypted files: the package carries what git stores,
// never what a textconv driver, an external diff or a pager makes of it, and a new file outside
// git that git would keep encrypted is never read from the disk, where it is in the clear.
// Each probe says the contract it holds, the change that breaks it and why the textconv tests
// (test/review-package-textconv.test.mjs) do not catch that change. A case marked `todo` asserts
// what a known open gap asks for: it runs and prints without failing the suite.
//
// The fake encryption works like git-crypt: the stored form starts with a marker ("ENC:") and
// holds the ROT13 of the text; smudge and textconv decode only what carries the marker. A plain
// ROT13 driver would decode twice, because git smudges a blob before it hands it to textconv.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, openSync, closeSync, ftruncateSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { SCRIPTS_DIR, runScript, withSandbox } from '../loop-helpers.mjs';

// The clear text, put together in pieces so no scanner reads the repository as holding a secret.
const CLEAR = ['texto', 'claro', 'da', 'auditoria'].join('-');
const CLEAR_TWO = ['segundo', 'texto', 'claro', 'auditado'].join('-');
const rot13 = (text) => text.replace(/[A-Za-z]/g, (c) => {
  const start = c <= 'Z' ? 65 : 97;
  return String.fromCharCode(((c.charCodeAt(0) - start + 13) % 26) + start);
});

const TR = "tr 'A-Za-z' 'N-ZA-Mn-za-m'";
// Reads stdin (or the file in $1) whole, trailing line breaks included.
const READ_ALL = (from) => `content=$(${from}; printf x); content=\${content%x}`;

// A marker file per program, written when the program runs: none of them may run for the package.
function addPrograms(box) {
  const ran = (name) => `printf '%s\\n' "$*" >> '${join(box.root, `ran-${name}`)}'`;
  box.writeExecutable('mcrypt-clean', `#!/bin/sh\n${READ_ALL('cat')}\ncase "$content" in ENC:*) printf '%s' "$content";; *) printf 'ENC:'; printf '%s' "$content" | ${TR};; esac\n`);
  box.writeExecutable('mcrypt-smudge', `#!/bin/sh\n${READ_ALL('cat')}\ncase "$content" in ENC:*) printf '%s' "\${content#ENC:}" | ${TR};; *) printf '%s' "$content";; esac\n`);
  box.writeExecutable('mcrypt-textconv', `#!/bin/sh\n${ran('textconv')}\n${READ_ALL('cat "$1"')}\ncase "$content" in ENC:*) printf '%s' "\${content#ENC:}" | ${TR};; *) printf '%s' "$content";; esac\n`);
  box.writeExecutable('fake-external', `#!/bin/sh\n${ran('external')}\necho ${CLEAR}-external\n`);
  box.writeExecutable('fake-command', `#!/bin/sh\n${ran('command')}\necho ${CLEAR}-command\n`);
  box.writeExecutable('fake-pager', `#!/bin/sh\n${ran('pager')}\ncat\n`);
}

function ranPrograms(box) {
  return ['textconv', 'external', 'command', 'pager'].filter((name) => existsSync(join(box.root, `ran-${name}`)));
}

function configureCrypt(box, scope = [], cwd = box.repo) {
  const git = (...args) => {
    const result = spawnSync('git', args, { cwd, env: box.env(), encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
    return result.stdout;
  };
  git('config', ...scope, 'filter.mcrypt.clean', 'mcrypt-clean');
  git('config', ...scope, 'filter.mcrypt.smudge', 'mcrypt-smudge');
  git('config', ...scope, 'filter.mcrypt.required', 'true');
  git('config', ...scope, 'diff.mcrypt.textconv', 'mcrypt-textconv');
}

function commit(box, message = 'base') {
  box.git('add', '-A');
  box.git('commit', '-q', '-m', message);
  return box.git('rev-parse', 'HEAD').trim();
}

function pack(box, base, { dir = box.repo, env = box.env(), status = 0 } = {}) {
  const out = join(box.root, 'out', 'package.md');
  const result = runScript('review-package.mjs', [dir, base, out], env);
  assert.equal(result.status, status, result.out);
  return existsSync(out) ? readFileSync(out, 'utf8') : '';
}

function assertNoClear(text, ...values) {
  for (const value of values) {
    assert.ok(!text.includes(value), `the clear text ${value} is in the package:\n${text}`);
  }
}

// Contract: a file kept through a git-crypt style filter and textconv goes in as git stores it
// (the "ENC:" form) when it changed, was renamed, was deleted, was added and staged, or was marked
// with `git add -N`, with the driver set in the repository or in the person's global config, and
// the textconv never runs.
// Breaks when: --no-textconv leaves the content diff (review-package.mjs, the `-U10` call), or the
// tracked side is read from the disk instead of through git.
// Not covered by: the textconv tests' driver is a plain ROT13 without a marker, its filter case has no
// textconv, and no case covers a deletion, a staged new file, `git add -N` or a filter plus a
// textconv from the global config.
for (const scope of [[], ['--global']]) {
  const where = scope.length ? 'the global config' : 'the repository config';
  test(`a git-crypt style file stays encrypted when changed, renamed, deleted, staged or marked intent-to-add, with the driver in ${where}`, () => {
    withSandbox((box) => {
      addPrograms(box);
      configureCrypt(box, scope);
      box.write('.gitattributes', 'secret/** filter=mcrypt diff=mcrypt\n');
      const filler = Array.from({ length: 8 }, (_, i) => `linha ${i}\n`).join('');
      box.write('secret/changed.txt', `${CLEAR}\n`);
      box.write('secret/old-name.txt', `${filler}${CLEAR}-renomeado\n`);
      box.write('secret/deleted.txt', `${CLEAR}-apagado\n`);
      const base = commit(box);
      assert.ok(box.git('cat-file', '-p', `${base}:secret/changed.txt`).startsWith('ENC:'), 'the fake filter stores the marker form');
      box.write('secret/changed.txt', `${CLEAR_TWO}\n`);
      box.git('mv', 'secret/old-name.txt', 'secret/new-name.txt');
      box.git('rm', '-q', 'secret/deleted.txt');
      box.write('secret/staged.txt', `${CLEAR_TWO}-indice\n`);
      box.git('add', 'secret/staged.txt');
      box.write('secret/intent.txt', `${CLEAR_TWO}-intencao\n`);
      box.git('add', '-N', 'secret/intent.txt');
      const text = pack(box, base);
      assertNoClear(text, CLEAR, CLEAR_TWO);
      assert.deepEqual(ranPrograms(box), []);
      assert.ok(text.includes(`+ENC:${rot13(CLEAR_TWO)}`), 'the changed file is in the diff in its stored form');
      assert.ok(text.includes(`-ENC:${rot13(`${CLEAR}-apagado`)}`), 'the deleted file is in the diff in its stored form');
      assert.match(text, /^secret\/old-name\.txt => secret\/new-name\.txt \| \+0 -0$/m);
      assert.match(text, /^secret\/staged\.txt \| \+1 -0 \| new$/m);
      assert.match(text, /^secret\/intent\.txt \| \+1 -0 \| new$/m);
    });
  });
}

// Contract: a new file outside git under a git-crypt style filter is never read: it is listed
// under WITHHELD with its size on disk and its filter, its clear text and its encrypted form stay
// out, it stays in the New files list, and no driver runs.
// Breaks when: keptInClear stops reading the filter attribute, reads it with --cached (the
// untracked .gitattributes is not in the index), or the new file is diffed before the check.
// Not covered by: the textconv tests' withheld file has a filter alone, from a .gitattributes in the
// base; nothing checks a .gitattributes that is itself new, in a subfolder, or the drivers' runs.
test('a new git-crypt style file outside git is withheld unread, also when its .gitattributes is new or in a subfolder', () => {
  withSandbox((box) => {
    addPrograms(box);
    configureCrypt(box);
    box.write('vault/.gitattributes', '*.yml filter=mcrypt diff=mcrypt\n');
    const base = commit(box);
    box.write('vault/prod.yml', `${CLEAR}\n`);
    box.write('fresh/.gitattributes', 'keys.txt filter=mcrypt diff=mcrypt\n');
    box.write('fresh/keys.txt', `${CLEAR_TWO}\n`);
    const text = pack(box, base);
    assertNoClear(text, CLEAR, CLEAR_TWO, rot13(CLEAR), rot13(CLEAR_TWO));
    assert.deepEqual(ranPrograms(box), []);
    assert.match(text, new RegExp(`^- vault/prod\\.yml \\(${CLEAR.length + 1} bytes on disk, not read: new outside git with filter "mcrypt", so the disk copy may be in the clear\\)$`, 'm'));
    assert.match(text, new RegExp(`^- fresh/keys\\.txt \\(${CLEAR_TWO.length + 1} bytes on disk, not read: new outside git with filter "mcrypt"`, 'm'));
    assert.match(text, /^## New file: fresh\/\.gitattributes$/m, 'the new attributes file itself comes in');
    assert.match(text, /^- vault\/prod\.yml$/m, 'the withheld file stays in the New files list');
  });
});

// Contract: a new file outside git under a textconv driver set only in .git/info/attributes is
// withheld too, and a binary-marked file under a filter is withheld by its filter.
// Breaks when: the attributes are read from the .gitattributes files alone, or the `binary`
// macro (which unsets diff) is taken as "no driver" before the filter is read.
// Not covered by: the textconv tests read .git/info/attributes only in a linked worktree with
// a filter, and has no binary-marked file.
test('a new file is withheld under a textconv from .git/info/attributes and under a filter on a binary-marked path', () => {
  withSandbox((box) => {
    addPrograms(box);
    configureCrypt(box);
    writeFileSync(join(box.repo, '.git/info/attributes'), '*.sops diff=mcrypt\n*.key binary filter=mcrypt\n');
    const base = box.base;
    box.write('deploy/app.sops', `ENC:${rot13(CLEAR)}\n`);
    box.write('deploy/tls.key', `${CLEAR_TWO}\n`);
    const text = pack(box, base);
    assertNoClear(text, CLEAR, CLEAR_TWO);
    assert.deepEqual(ranPrograms(box), []);
    assert.match(text, /^- deploy\/app\.sops \(\d+ bytes on disk, not read: new outside git with diff "mcrypt", whose driver has a textconv/m);
    assert.match(text, /^- deploy\/tls\.key \(\d+ bytes on disk, not read: new outside git with filter "mcrypt"/m);
  });
});

// Contract: no program the person's git names for diffs runs while the package is built:
// diff.external, a diff driver's command, GIT_EXTERNAL_DIFF in the environment, core.pager and
// pager.diff, in the repository config and in the global one; the package carries git's own diff.
// Breaks when: --no-ext-diff leaves a content diff, the GIT_* variables pass to git, or a call
// goes through a pager (a `-p`/`--paginate`).
// Not covered by: the textconv tests set diff.external and a command in the repository config only,
// never the environment variable, a pager or the global config.
for (const scope of [[], ['--global']]) {
  const where = scope.length ? 'the global config' : 'the repository config';
  test(`no external diff, driver command or pager runs, from ${where} or the environment`, () => {
    withSandbox((box) => {
      addPrograms(box);
      box.git('config', ...scope, 'diff.external', 'fake-external');
      box.git('config', ...scope, 'diff.ext.command', 'fake-command');
      box.git('config', ...scope, 'core.pager', 'fake-pager');
      box.git('config', ...scope, 'pager.diff', 'fake-pager');
      box.git('config', ...scope, 'pager.log', 'fake-pager');
      box.write('.gitattributes', '*.cfg diff=ext\n');
      box.write('app/one.cfg', 'um\n');
      const base = commit(box);
      box.write('app/one.cfg', 'dois\n');
      box.write('app/two.cfg', 'tres\n');
      box.write('src/rules.ts', 'export const x = 2\n');
      const text = pack(box, base, { env: box.env({ GIT_EXTERNAL_DIFF: 'fake-external', GIT_PAGER: 'fake-pager', PAGER: 'fake-pager' }) });
      assertNoClear(text, CLEAR);
      assert.deepEqual(ranPrograms(box), []);
      assert.match(text, /^\+dois$/m);
      assert.match(text, /^\+export const x = 2$/m);
      assert.match(text, /^## New file: app\/two\.cfg$/m);
    });
  });
}

// Contract: a path with a space, an accent, a double quote, a line break or a leading hyphen,
// new outside git under a filter, is withheld unread and named, and the same names, tracked and
// changed, go in encrypted.
// Breaks when: the attribute check passes the paths as arguments (a leading hyphen reads as an
// option), without -z (a line break splits a path), or matches its output to the wrong path.
// Not covered by: the textconv tests' paths are plain ASCII.
test('odd file names under a filter stay encrypted when tracked and are withheld when new', () => {
  withSandbox((box) => {
    addPrograms(box);
    configureCrypt(box);
    box.write('.gitattributes', 'secret/** filter=mcrypt diff=mcrypt\n');
    const names = ['com espaço.txt', 'ação.txt', 'aspas "duplas".txt', 'quebra\nlinha.txt', '-hifen.txt'];
    for (const name of names) box.write(`secret/old ${name}`, `${CLEAR}\n`);
    const base = commit(box);
    for (const name of names) {
      box.write(`secret/old ${name}`, `${CLEAR}-mudou\n`);
      box.write(`secret/${name}`, `${CLEAR_TWO}\n`);
    }
    const text = pack(box, base);
    assertNoClear(text, CLEAR, CLEAR_TWO, rot13(CLEAR_TWO));
    assert.deepEqual(ranPrograms(box), []);
    const withheld = text.slice(text.indexOf('WITHHELD:'), text.indexOf('## '));
    for (const name of names) {
      assert.ok(withheld.includes(`- secret/${name} (${CLEAR_TWO.length + 1} bytes on disk, not read: new outside git with filter "mcrypt"`), `${JSON.stringify(name)} is withheld:\n${withheld}`);
    }
  });
});

// Contract: in a merge with a conflict on an encrypted file, the package carries no clear text:
// the conflicted file's worktree side goes in through the filter.
// Breaks when: an unmerged path is diffed with textconv or read from the disk.
// Not covered by: no textconv test has a merge in progress.
test('a merge in progress with a conflict on an encrypted file keeps the file encrypted', () => {
  withSandbox((box) => {
    addPrograms(box);
    configureCrypt(box);
    // git-crypt's stored form is binary, so git never merges it line by line; merge=binary does
    // the same for the fake, whose stored form is text.
    box.write('.gitattributes', 'secret/** filter=mcrypt diff=mcrypt merge=binary\n');
    box.write('secret/a.txt', `${CLEAR}\n`);
    const base = commit(box);
    box.git('checkout', '-q', '-b', 'other');
    box.write('secret/a.txt', `${CLEAR}-outro\n`);
    commit(box, 'other side');
    box.git('checkout', '-q', 'main');
    box.write('secret/a.txt', `${CLEAR_TWO}\n`);
    commit(box, 'main side');
    const merge = spawnSync('git', ['merge', '-q', 'other'], { cwd: box.repo, env: box.env(), encoding: 'utf8' });
    assert.notEqual(merge.status, 0, 'the merge stops on the conflict');
    const text = pack(box, base);
    assertNoClear(text, CLEAR, CLEAR_TWO);
    assert.deepEqual(ranPrograms(box), []);
  });
});

// Contract: a 30 MB new file under a filter is withheld unread, listed with its size on disk,
// and the package stays small.
// Breaks when: the file is diffed (read whole) before the filter check, or its size is taken
// from the empty text the script keeps for it.
// Not covered by: the textconv tests' files are a line long, and its regex accepts any size.
test('a 30 MB new file under a filter is withheld with its size on disk, unread', () => {
  withSandbox((box) => {
    addPrograms(box);
    configureCrypt(box);
    box.write('.gitattributes', 'dump/** filter=mcrypt\n');
    const base = commit(box);
    mkdirSync(join(box.repo, 'dump'), { recursive: true });
    const size = 30 * 1024 * 1024;
    const fd = openSync(join(box.repo, 'dump/big.sql'), 'w');
    ftruncateSync(fd, size);
    closeSync(fd);
    box.write('src/rules.ts', 'export const x = 3\n');
    const out = join(box.root, 'out', 'package.md');
    const result = spawnSync(process.execPath, [join(SCRIPTS_DIR, 'review-package.mjs'), box.repo, base, out], { env: box.env(), encoding: 'utf8', timeout: 120_000 });
    assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
    const text = readFileSync(out, 'utf8');
    assert.match(text, new RegExp(`^- dump/big\\.sql \\(${size} bytes on disk, not read: new outside git with filter "mcrypt"`, 'm'));
    assert.ok(Buffer.byteLength(text) < 20_000, `the package holds ${Buffer.byteLength(text)} bytes`);
  });
});

// Contract: the clear text of an encrypted file inside a submodule stays out of the package when
// the person's config asks git for the submodule's diff in full (diff.submodule=diff).
// Breaks when: the content diff leaves --submodule to the user's config: git runs the submodule's
// own diff without the parent's --no-textconv, and its textconv decrypts.
// Not covered by: no textconv test has a submodule.
test('an encrypted file inside a submodule stays encrypted under diff.submodule=diff', () => {
  withSandbox((box) => {
    addPrograms(box);
    const upstream = join(box.root, 'upstream');
    mkdirSync(upstream, { recursive: true });
    const at = (cwd) => (...args) => {
      const result = spawnSync('git', args, { cwd, env: box.env(), encoding: 'utf8' });
      if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
      return result.stdout;
    };
    // The identity goes in each repository that commits, the submodule's clone too: the sandbox's
    // HOME has none, and a CI runner has no name for git to auto-detect.
    const identify = (cwd) => {
      const git = at(cwd);
      git('config', 'user.name', 'Vibeflow Test');
      git('config', 'user.email', 'test@vibeflow.invalid');
      git('config', 'commit.gpgsign', 'false');
      return git;
    };
    at(upstream)('init', '-q', '-b', 'main');
    const up = identify(upstream);
    configureCrypt(box, [], upstream);
    writeFileSync(join(upstream, '.gitattributes'), '*.enc filter=mcrypt diff=mcrypt\n');
    writeFileSync(join(upstream, 'a.enc'), `${CLEAR}\n`);
    up('add', '-A');
    up('commit', '-q', '-m', 'one');
    box.git('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', upstream, 'vendor/sub');
    const base = commit(box, 'add the submodule');
    const inner = join(box.repo, 'vendor/sub');
    identify(inner);
    configureCrypt(box, [], inner);
    writeFileSync(join(inner, 'a.enc'), `${CLEAR_TWO}\n`);
    at(inner)('add', '-A');
    at(inner)('commit', '-q', '-m', 'two');
    box.git('config', 'diff.submodule', 'diff');
    const text = pack(box, base);
    assertNoClear(text, CLEAR, CLEAR_TWO);
    assert.deepEqual(ranPrograms(box), []);
  });
});
