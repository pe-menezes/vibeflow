// Probes for submodules in the review package: whatever form the person's git asks for a
// submodule's diff (diff.submodule, from the repository, the global config or the environment),
// the package carries the submodule as its commit line, never the text its own textconv decrypts,
// and the kit scripts that only list names run no textconv.
// Each probe says the contract it holds, the change that breaks it and why the textconv tests
// (test/review-package-textconv.test.mjs) and the submodule probe of
// test/audit/review-package-encrypted.probes.test.mjs do not catch that change.
// A case marked `todo` asserts what a known open gap asks for: it runs without failing the suite.
//
// The fake encryption works like git-crypt: the stored form starts with "ENC:" and holds the
// ROT13 of the text; smudge and textconv decode only what carries the marker, and the textconv
// writes a marker file when it runs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { runScript, withSandbox } from '../loop-helpers.mjs';

// The clear text, put together in pieces so no scanner reads the repository as holding a secret.
const CLEAR = ['texto', 'claro', 'do', 'submodulo'].join('-');
const CLEAR_TWO = ['outro', 'texto', 'claro', 'reauditado'].join('-');
const TR = "tr 'A-Za-z' 'N-ZA-Mn-za-m'";
const READ_ALL = (from) => `content=$(${from}; printf x); content=\${content%x}`;

function addPrograms(box) {
  box.writeExecutable('mcrypt-clean', `#!/bin/sh\n${READ_ALL('cat')}\ncase "$content" in ENC:*) printf '%s' "$content";; *) printf 'ENC:'; printf '%s' "$content" | ${TR};; esac\n`);
  box.writeExecutable('mcrypt-smudge', `#!/bin/sh\n${READ_ALL('cat')}\ncase "$content" in ENC:*) printf '%s' "\${content#ENC:}" | ${TR};; *) printf '%s' "$content";; esac\n`);
  box.writeExecutable('mcrypt-textconv', `#!/bin/sh\nprintf '%s\\n' "$*" >> '${join(box.root, 'ran-textconv')}'\n${READ_ALL('cat "$1"')}\ncase "$content" in ENC:*) printf '%s' "\${content#ENC:}" | ${TR};; *) printf '%s' "$content";; esac\n`);
}

const textconvRan = (box) => existsSync(join(box.root, 'ran-textconv'));

function at(box, cwd) {
  return (...args) => {
    const result = spawnSync('git', args, { cwd, env: box.env(), encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${result.stderr}`);
    return result.stdout;
  };
}

// A repository at `cwd` with the git identity and the fake encryption in its own config. A clone
// that `git submodule add` or `update` makes has no identity of its own, and the sandbox's HOME
// has none either; without this, a commit there leans on the machine's auto-detected name,
// which CI runners do not have.
function crypt(box, cwd) {
  const git = at(box, cwd);
  git('config', 'user.name', 'Vibeflow Test');
  git('config', 'user.email', 'test@vibeflow.invalid');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'filter.mcrypt.clean', 'mcrypt-clean');
  git('config', 'filter.mcrypt.smudge', 'mcrypt-smudge');
  git('config', 'diff.mcrypt.textconv', 'mcrypt-textconv');
  return git;
}

function init(box, cwd) {
  mkdirSync(cwd, { recursive: true });
  const git = at(box, cwd);
  git('init', '-q', '-b', 'main');
  crypt(box, cwd);
  return git;
}

function commitIn(box, cwd, message = 'commit') {
  const git = at(box, cwd);
  git('add', '-A');
  git('commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD').trim();
}

// An upstream repository holding an encrypted file whose clear text is CLEAR. Two upstreams
// made in the same second would have the same commit, so each carries its name too.
function upstream(box, name) {
  const dir = join(box.root, name);
  init(box, dir);
  writeFileSync(join(dir, '.gitattributes'), '*.enc filter=mcrypt diff=mcrypt\n');
  writeFileSync(join(dir, 'a.enc'), `${CLEAR}\n`);
  writeFileSync(join(dir, 'name.txt'), `${name}\n`);
  commitIn(box, dir, 'one');
  return dir;
}

function addSubmodule(box, cwd, url, path) {
  at(box, cwd)('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', url, path);
  crypt(box, join(cwd, path));
}

function pack(box, base, env = box.env()) {
  const out = join(box.root, 'out', 'package.md');
  if (existsSync(out)) rmSync(out);
  const result = runScript('review-package.mjs', [box.repo, base, out], env);
  assert.equal(result.status, 0, result.out);
  return readFileSync(out, 'utf8');
}

function assertNoClear(text, label) {
  for (const value of [CLEAR, CLEAR_TWO]) {
    assert.ok(!text.includes(value), `${label}: the clear text ${value} is in the package:\n${text}`);
  }
}

// The Files and lines counts of a path and the + and - lines of its diff in the package.
function counts(text, path) {
  const line = text.split('\n').find((row) => row.startsWith(`${path} | `));
  assert.ok(line, `no Files and lines row for ${path}:\n${text}`);
  const [, added, removed] = /\| \+(\d+) -(\d+)/.exec(line);
  const diff = text.slice(text.indexOf('## Diff (base to worktree'));
  const chunk = diff.split(/^(?=diff --git )/m).find((piece) => piece.startsWith(`diff --git a/${path} `));
  assert.ok(chunk, `no diff for ${path} in the package:\n${text}`);
  const body = chunk.split('\n').filter((row) => !row.startsWith('+++') && !row.startsWith('---'));
  return {
    listed: [Number(added), Number(removed)],
    inDiff: [body.filter((row) => row.startsWith('+')).length, body.filter((row) => row.startsWith('-')).length],
  };
}

// The submodule forms the encrypted-file probes leave out, each built in its own sandbox. `make`
// returns the base and the submodule path whose commit line the package must carry.
const FORMS = {
  // Added after the base and staged, never committed: the submodule is not in the base tree.
  'a new submodule, staged and not committed': (box) => {
    const up = upstream(box, 'up');
    const base = box.base;
    addSubmodule(box, box.repo, up, 'vendor/sub');
    return { base, path: 'vendor/sub' };
  },
  // A submodule inside a submodule, the innermost encrypted file changed and both pointers moved.
  'a submodule two levels deep': (box) => {
    const deep = upstream(box, 'deep');
    const mid = join(box.root, 'mid');
    init(box, mid);
    writeFileSync(join(mid, 'm.txt'), 'm\n');
    at(box, mid)('-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', deep, 'deep');
    commitIn(box, mid, 'mid');
    addSubmodule(box, box.repo, mid, 'vendor/mid');
    at(box, join(box.repo, 'vendor/mid'))('-c', 'protocol.file.allow=always', 'submodule', 'update', '-q', '--init');
    crypt(box, join(box.repo, 'vendor/mid/deep'));
    const base = commitIn(box, box.repo, 'base');
    writeFileSync(join(box.repo, 'vendor/mid/deep/a.enc'), `${CLEAR_TWO}\n`);
    commitIn(box, join(box.repo, 'vendor/mid/deep'), 'deep two');
    commitIn(box, join(box.repo, 'vendor/mid'), 'mid pointer');
    return { base, path: 'vendor/mid' };
  },
  // The pointer moved, and the inner encrypted file changed again and left uncommitted.
  'a submodule dirty inside after its pointer moved': (box) => {
    const up = upstream(box, 'up');
    addSubmodule(box, box.repo, up, 'vendor/sub');
    const base = commitIn(box, box.repo, 'base');
    const inner = join(box.repo, 'vendor/sub');
    writeFileSync(join(inner, 'a.enc'), `${CLEAR_TWO}\n`);
    commitIn(box, inner, 'two');
    writeFileSync(join(inner, 'a.enc'), `${CLEAR_TWO}-sujo\n`);
    return { base, path: 'vendor/sub' };
  },
  // .gitmodules says ignore=all, and the person's config turns it back with ignore=none.
  'a submodule whose ignore=all in .gitmodules the config sets back to none': (box) => {
    const up = upstream(box, 'up');
    addSubmodule(box, box.repo, up, 'vendor/sub');
    box.git('config', '-f', '.gitmodules', 'submodule.vendor/sub.ignore', 'all');
    const base = commitIn(box, box.repo, 'base');
    const inner = join(box.repo, 'vendor/sub');
    writeFileSync(join(inner, 'a.enc'), `${CLEAR_TWO}\n`);
    commitIn(box, inner, 'two');
    box.git('config', 'submodule.vendor/sub.ignore', 'none');
    return { base, path: 'vendor/sub' };
  },
};

// Contract: an encrypted file inside a submodule stays out of the package, as clear text and as a
// diff of its own, with diff.submodule=diff in the person's global config and in the environment
// (GIT_CONFIG_COUNT), for a new staged submodule, a nested one, a dirty one and one whose ignore
// the config overrides; the submodule comes in as its commit line and no textconv runs.
// Breaks when: --submodule=short leaves the content diff of review-package.mjs (the `-U10` call),
// or the fix is redone as dropping the diff chunks under the base's submodules (the new submodule
// is not in the base, and its inner files would come in decrypted).
// Not covered by: the textconv test and the encrypted-file probe have one first-level submodule
// already in the base, its pointer moved by a clean commit, and diff.submodule in the repository
// config only.
for (const [label, make] of Object.entries(FORMS)) {
  test(`an encrypted file stays out under diff.submodule=diff from the global config or the environment: ${label}`, () => {
    withSandbox((box) => {
      addPrograms(box);
      const { base, path } = make(box);
      box.git('config', '--global', 'diff.submodule', 'diff');
      const fromGlobal = pack(box, base);
      box.git('config', '--global', '--unset', 'diff.submodule');
      const fromEnv = pack(box, base, box.env({ GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'diff.submodule', GIT_CONFIG_VALUE_0: 'diff', GIT_CONFIG_PARAMETERS: "'diff.submodule=diff'" }));
      for (const [where, text] of [['global config', fromGlobal], ['environment', fromEnv]]) {
        assertNoClear(text, where);
        assert.ok(!text.includes(`diff --git a/${path}/`), `${where}: a file inside ${path} has a diff of its own:\n${text}`);
        assert.match(text, new RegExp(`^diff --git a/${path} b/${path}$`, 'm'), `${where}: no diff for ${path}`);
        assert.match(text, /^\+Subproject commit [0-9a-f]{40}(-dirty)?$/m, `${where}: no commit line`);
      }
      assert.equal(textconvRan(box), false, 'a textconv ran for the package');
    });
  });
}

// Contract: a submodule added or removed since the base is counted in Files and lines as the
// diff in the package carries it (one commit line in or out), under diff.submodule=diff and log.
// Breaks when: --submodule=short leaves the content diff: under diff the body carries the files
// inside the new submodule and none for its path; under log git prints a "Submodule" line that is
// no `diff --git` chunk, and the package has no diff for the counted path.
// Not covered by: the textconv tests count a submodule whose pointer moved; none is new or removed.
test('a new or removed submodule is counted as the diff carries it, under diff.submodule=diff or log', () => {
  for (const form of ['diff', 'log']) {
    withSandbox((box) => {
      addPrograms(box);
      const kept = upstream(box, 'kept');
      const added = upstream(box, 'added');
      addSubmodule(box, box.repo, kept, 'vendor/old');
      const base = commitIn(box, box.repo, 'base');
      box.git('rm', '-q', 'vendor/old');
      addSubmodule(box, box.repo, added, 'vendor/new');
      box.git('config', 'diff.submodule', form);
      const text = pack(box, base);
      assertNoClear(text, `diff.submodule=${form}`);
      assert.equal(textconvRan(box), false, `diff.submodule=${form}: a textconv ran`);
      const fresh = counts(text, 'vendor/new');
      assert.deepEqual(fresh.listed, fresh.inDiff, `diff.submodule=${form}: the new submodule`);
      assert.deepEqual(fresh.listed, [1, 0]);
      const gone = counts(text, 'vendor/old');
      assert.deepEqual(gone.listed, gone.inDiff, `diff.submodule=${form}: the removed submodule`);
      assert.deepEqual(gone.listed, [0, 1]);
    });
  }
});

// Contract: perimeter.mjs and check-probes.mjs name a changed submodule by its path and run no
// textconv under diff.submodule=diff, so the clear text of a file inside it never reaches their
// output; this is why their `--name-only` calls carry no --submodule=short.
// Breaks when: either call starts to read content (a patch, `-p`, `--patch`, or a content call
// added next to it) without --submodule=short.
// Not covered by: no textconv test runs those two scripts with a submodule.
test('perimeter.mjs and check-probes.mjs name a changed submodule and run no textconv under diff.submodule=diff', () => {
  withSandbox((box) => {
    addPrograms(box);
    const up = upstream(box, 'up');
    addSubmodule(box, box.repo, up, 'vendor/sub');
    const base = commitIn(box, box.repo, 'base');
    const inner = join(box.repo, 'vendor/sub');
    writeFileSync(join(inner, 'a.enc'), `${CLEAR_TWO}\n`);
    commitIn(box, inner, 'two');
    writeFileSync(join(inner, 'a.enc'), `${CLEAR_TWO}-sujo\n`);
    box.git('config', 'diff.submodule', 'diff');
    const perimeter = runScript('perimeter.mjs', [box.repo, base, 'src/**'], box.env());
    assert.equal(perimeter.status, 1, perimeter.out);
    assert.match(perimeter.stdout, /^outside vendor\/sub$/m);
    assert.ok(!perimeter.out.includes('vendor/sub/'), perimeter.out);
    const probes = runScript('check-probes.mjs', [box.repo, '--base', base, '--dir', 'vendor'], box.env());
    assert.ok([0, 1].includes(probes.status), probes.out);
    for (const out of [perimeter.out, probes.out]) assertNoClear(out, 'script output');
    assert.equal(textconvRan(box), false, 'a textconv ran');
  });
});

// Contract: with diff.submodule=diff, a submodule the person hides (ignore=all with only its
// pointer moved: nothing to review, exit 1; ignore=dirty with its inner file changed: only the
// other change comes in) and an untracked repository nested in the worktree, whose encrypted
// file is in the clear on disk, leave no clear text in the package and run no textconv.
// Breaks when: the new-file diff reads an untracked directory file by file from the disk, or the
// content diff forces the hidden submodules back in a form git expands (--ignore-submodules=none
// with --submodule=short gone).
// Not covered by: no textconv test has submodule.<name>.ignore or a nested repository.
test('hidden submodules and an untracked nested repository leave no clear text under diff.submodule=diff', () => {
  withSandbox((box) => {
    addPrograms(box);
    const up = upstream(box, 'up');
    addSubmodule(box, box.repo, up, 'vendor/sub');
    box.git('config', '-f', '.gitmodules', 'submodule.vendor/sub.ignore', 'all');
    const base = commitIn(box, box.repo, 'base');
    const inner = join(box.repo, 'vendor/sub');
    writeFileSync(join(inner, 'a.enc'), `${CLEAR_TWO}\n`);
    commitIn(box, inner, 'two');
    box.git('config', 'diff.submodule', 'diff');
    const out = join(box.root, 'out', 'package.md');
    const hidden = runScript('review-package.mjs', [box.repo, base, out], box.env());
    assert.equal(hidden.status, 1, `ignore=all with only the pointer moved is nothing to review:\n${hidden.out}`);
    assertNoClear(`${hidden.out}${existsSync(out) ? readFileSync(out, 'utf8') : ''}`, 'ignore=all');

    box.git('config', '-f', '.gitmodules', 'submodule.vendor/sub.ignore', 'dirty');
    writeFileSync(join(inner, 'a.enc'), `${CLEAR_TWO}-sujo\n`);
    box.write('src/rules.ts', 'export const x = 2\n');
    const nested = join(box.repo, 'nested');
    init(box, nested);
    writeFileSync(join(nested, '.gitattributes'), '*.enc filter=mcrypt diff=mcrypt\n');
    writeFileSync(join(nested, 'a.enc'), `${CLEAR}\n`);
    commitIn(box, nested, 'nested');
    assert.ok(readFileSync(join(nested, 'a.enc'), 'utf8').startsWith(CLEAR), 'the nested file is in the clear on disk');
    const text = pack(box, base);
    assertNoClear(text, 'ignore=dirty and the nested repository');
    assert.match(text, /^\+export const x = 2$/m);
    assert.match(text, /^## New file: nested\/$/m);
    assert.equal(textconvRan(box), false, 'a textconv ran');
  });
});

// Contract (open gap, low): a submodule whose pointer did not move but whose worktree is dirty is
// counted in Files and lines as the diff in the package carries it. Today the row says +0 -0
// (`git diff --numstat` counts no line for a dirty gitlink) and the diff carries
// `-Subproject commit <sha>` and `+Subproject commit <sha>-dirty`, one line each way; the
// published script does the same with no diff.submodule set, so it is not a regression.
// Breaks when: never today; it is marked todo until the count follows the short-form body.
// Not covered by: the textconv tests' count case moves the pointer by a commit.
test('a submodule dirty inside with its pointer unchanged is counted as the diff carries it', { todo: 'open gap (low): --numstat gives 0 0 for a dirty submodule, the short-form body has one line each way' }, () => {
  withSandbox((box) => {
    addPrograms(box);
    const up = upstream(box, 'up');
    addSubmodule(box, box.repo, up, 'vendor/sub');
    const base = commitIn(box, box.repo, 'base');
    writeFileSync(join(box.repo, 'vendor/sub/a.enc'), `${CLEAR_TWO}\n`);
    const text = pack(box, base);
    assertNoClear(text, 'dirty submodule');
    assert.match(text, /^\+Subproject commit [0-9a-f]{40}-dirty$/m);
    const { listed, inDiff } = counts(text, 'vendor/sub');
    assert.deepEqual(listed, inDiff, 'Files and lines counts the diff the package carries');
  });
});
