// vibeflow-probe: audit-references
//
// Behavior probes for the audit workflow split between its SKILL.md and the
// loop kit files it reads in one mode or state. The audit text is the product,
// and what the model follows in a mode is the text that mode tells it to read:
// the SKILL.md alone in a standalone audit, plus the kit file a trigger names in
// the other modes. A rule that only lives in a file its mode never reads is a
// rule lost. One probe installs each by-file edition for real, with this
// repository's CLI and no network, and follows the paths the installed text
// names. Each case states, as comments, the contract it protects (Contract:),
// the plausible regression that breaks it (Breaks when:) and why the other
// tests miss it (Not covered by:). A case marked `todo` asserts what a known
// open finding asks for: it runs and prints without failing the suite, and the
// fix that closes the finding removes the marker.
// Run with: node --test test/*.test.mjs test/audit/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, posix, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { hermeticEnv } from '../loop-helpers.mjs';
import { AUDIT_EDITIONS, auditSkill, reference, section, stepIn } from '../audit-text.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const flat = (text) => text.replace(/\s+/g, ' ');
const EDITIONS = Object.keys(AUDIT_EDITIONS);

// ------------------------------------------------------------ the text each mode reads

// What the model reads in each mode, as the SKILL.md's triggers send it.
const MODE_TEXT = {
  standalone: (name) => auditSkill(name),
  loopPart: (name) => `${auditSkill(name)}\n${reference('sabotage', name)}`,
  reaudit: (name) => `${auditSkill(name)}\n${reference('reaudit', name)}\n${reference('sabotage', name)}`,
  consolidation: (name) => `${auditSkill(name)}\n${reference('consolidation', name)}`,
  missingBase: (name) => `${auditSkill(name)}\n${reference('knowledgeBase', name)}`,
};

// The rules of a standalone audit, each by the words that carry it.
const STANDALONE_RULES = [
  ['the most severe row wins', /The verdict is the most severe row that applies, and nothing outside this table changes it\./],
  ['nothing runs before the gate', /Nothing that runs the project's code \(test, build, script\) runs before the Critical Gate ends\./],
  ['the gate stop', /With an unresolved CRITICAL or HIGH finding from step 3, nothing that runs the change runs from here on/],
  ['pending until the last write', /rewrite the report at the end of every stage with `Stage: <k>\/7 <name>` and `\*\*Verdict: pending\*\*` until the last write/],
  ['empty package is FAIL', /ends the audit with `\*\*Verdict: FAIL\*\*` and the reason "nothing to audit", never PASS/],
  ['script error is no verdict', /is an error, not a verdict/],
  ['committed work takes its base from history', /first takes as base the parent of the work's first commit, from `git log -- <files the spec names>`/],
  ['left-out diff read without textconv', /`git diff --no-textconv --no-ext-diff <base> -- <path>`/],
  ['held back is never quoted', /What the package held back is cited, never quoted/],
  ['read whole', /keep reading from where it stopped to the last line/],
  ['old failure only on the base', /git -c core\.hooksPath=\/dev\/null worktree add --detach <folder> <base>/],
  ['rule proof', /Three patterns of the model and the check are banned/],
  ['risk guard without a test is risk-gap', /in every audit, standalone too, with or without `--probes`\. A guard with no such test is a `risk-gap` finding\./],
];

// Contract: a standalone audit, which reads the SKILL.md alone, finds there every rule that decides its verdict.
// Breaks when: a rule of the verdict, the gate, the package or the risk proof moves to a kit file only a loop part reads.
// Not covered by: audit-contracts and audit-editions read the SKILL.md joined to all four kit files, so a rule pinned there passes from whichever file holds it.
test('a standalone audit finds every rule that decides its verdict in the SKILL.md it reads', () => {
  for (const name of EDITIONS) {
    const text = flat(MODE_TEXT.standalone(name));
    for (const [rule, pattern] of STANDALONE_RULES) assert.match(text, pattern, `${name}: ${rule}`);
  }
});

// Contract: in a standalone audit, a spec that writes `Risk code: none` over a diff that touches the four categories still has its guards checked by item F, with a `spec`-cause finding for the missed risk code.
// Breaks when: the check of a `Risk code: none` line lives only in the sabotage file, which a standalone audit without `--probes` never reads.
// Not covered by: audit-contracts "proof scales with risk" pins the sentence word for word in step 6; this reads the whole SKILL.md alone, as a standalone audit does.
test('a standalone audit checks a Risk code: none line against the diff', () => {
  for (const name of EDITIONS) {
    const text = flat(MODE_TEXT.standalone(name));
    assert.match(text, /`Risk code: none` line is accepted but checked/, `${name}: Risk code: none is checked`);
    assert.match(text, /`spec`-cause finding for the missed risk code/, `${name}: missed risk code is a spec finding`);
  }
});

// Contract: a loop part and a standalone audit with `--probes` read, in the sabotage file, the hashed copy outside the project, the record before applying, the four git commands forbidden, the four outcomes of a survivor and the expected-failure marker of a probe of an open finding.
// Breaks when: one of these rules stays behind in the SKILL.md part a loop part also reads, or drops out of the kit file.
// Not covered by: the contract tests read every rule in all five texts joined and cannot tell which one a mode reads.
test('a loop part finds the sabotage and probe rules in the kit file its trigger names', () => {
  for (const name of EDITIONS) {
    const own = flat(reference('sabotage', name));
    assert.match(own, /never to `\.vibeflow\/` or any other folder of the project/, `${name}: copy outside the project`);
    assert.match(own, /Before applying a sabotage, write it into the report under `### Sabotage` as in progress/, `${name}: recorded before applied`);
    assert.match(own, /`git checkout`, `git restore`, `git stash` and `git reset` are forbidden while work is uncommitted/, `${name}: git undo forbidden`);
    assert.match(own, /A survivor is never labeled an equivalent mutant/, `${name}: no equivalent mutant`);
    assert.match(own, /carries the test framework's expected-failure marker naming the finding/, `${name}: probe of an open finding marked`);
    assert.match(own, /So an audit never turns the project's suite red/, `${name}: the suite never red`);
  }
});

// Contract: each probe answers, in the report, the contract it protects, the regression that breaks it and why the implementer's tests miss it, and quotes its catch or says it has none.
// Breaks when: the answers or the catch drop out of step 7 of the sabotage file, the only place a loop part reads them.
// Not covered by: no test pinned this sentence after it moved to the kit file (a sentence-deletion map found it loose).
test('a probe carries its three answers and its catch in the report', () => {
  for (const name of EDITIONS) {
    const seven = flat(stepIn(reference('sabotage', name), 7));
    assert.match(seven, /In the report, each probe answers the contract it protects, the plausible regression that breaks it and why the implementer's tests miss it, and quotes its catch or says `none` \(pruning rule of the kit's `principles\.md`\)\./, name);
  }
});

// Contract: a re-audit that sabotages or writes a probe first reads the sabotage file whole, so the copy, hash and record rules and the probe markers hold in a re-audit too.
// Breaks when: the pointer in the re-audit file drops, or names the file without `whole` or by a path outside the kit.
// Not covered by: no test pinned this pointer (a sentence-deletion map found it loose); the pointer tests cover the five pointers of the SKILL.md only.
test('a re-audit reads the sabotage file whole before its first sabotage or probe', () => {
  for (const name of EDITIONS) {
    const kit = AUDIT_EDITIONS[name].kit;
    const text = flat(reference('reaudit', name));
    assert.ok(text.includes(`Before the first sabotage or probe, read \`${kit}/audit/sabotage-and-probes.md\` whole`), name);
  }
});

// Contract: the re-audit runs the Critical Gate on the fix diff before any test, and reads a left-out or hand diff without textconv or an external diff.
// Breaks when: the re-audit file puts the suite first, or its stand-in diff drops `--no-textconv --no-ext-diff`, which lets a repository's own config run a program on the diff.
// Not covered by: audit-editions reads these in the joined text; this reads the re-audit file as the re-audit mode reads it.
test('a re-audit gates the fix diff before running anything and reads it without textconv', () => {
  for (const name of EDITIONS) {
    const text = flat(MODE_TEXT.reaudit(name));
    const reaudit = flat(reference('reaudit', name));
    assert.ok(reaudit.indexOf('The Critical Gate runs on the fix diff first') !== -1, `${name}: gate first`);
    assert.ok(reaudit.indexOf('The Critical Gate runs on the fix diff first') < reaudit.indexOf('then run the suite'), `${name}: suite after the gate`);
    assert.match(reaudit, /`git diff --no-textconv --no-ext-diff <round-commit>` stands in for it/, `${name}: stand-in diff without textconv`);
    assert.match(text, /A probe still under its skip or expected-failure marker is no proof that its finding closed/, `${name}: marked probe proves nothing`);
  }
});

// Contract: a report left by a dead attempt with a sabotage in progress has every file whose sabotage it still records as in progress restored before anything else, from the copy or from git only when the hash matches, and otherwise stops naming the file.
// Breaks when: the SKILL.md pointer stops saying "before anything else", drops "whole", restores fewer than every file whose sabotage is still in progress, restores every file the report ever records as sabotaged (a sabotage already undone gets written over again), or the kit file writes the git version without comparing the hash first.
// Not covered by: audit-editions "sabotage copy" pins these sentences in the joined text; this follows the pointer and then the kit file in the order the model reads them.
// What the pointer of a dead attempt's report has to say; [] when it holds.
function resumeProblems(pointer, kit) {
  const sentence = `read \`${kit}/audit/sabotage-and-probes.md\` whole and, as it says, restore every file whose sabotage the report still records as in progress before anything else;`;
  const problems = [];
  if (!pointer.includes(sentence)) problems.push('restore, first, every file whose sabotage is still in progress');
  if (/restore every file the report records as sabotaged/.test(pointer)) problems.push('restores every file ever recorded as sabotaged');
  return problems;
}

test('a sabotage a dead attempt left in progress is restored first, and the git version only on a matching hash', () => {
  for (const name of EDITIONS) {
    const kit = AUDIT_EDITIONS[name].kit;
    const opening = flat(auditSkill(name).split('\n## Steps\n')[1].split('\n1. **Review package**')[0]);
    const pointer = opening.slice(opening.indexOf('When a report that a dead attempt left'));
    assert.deepEqual(resumeProblems(pointer, kit), [], `${name}: pointer`);
    const old = pointer.replace('restore every file whose sabotage the report still records as in progress before anything else;', 'restore every file the report records as sabotaged before anything else;');
    assert.notEqual(old, pointer, `${name}: the pointer can take the old wording`);
    assert.ok(resumeProblems(old, kit).length, `${name}: every file ever recorded as sabotaged fails`);
    const resume = flat(reference('sabotage', name).split('## A sabotage left in progress')[1].split('## The two steps')[0]);
    const compare = resume.indexOf('compare its hash with the hash the report recorded before writing anything');
    const write = resume.indexOf('only when they match, write that version over the file');
    assert.ok(compare !== -1 && write > compare, `${name}: hash compared before the git version is written`);
    assert.match(resume, /When the hash does not match, leave the file as it is, stop, and tell the user which file is still sabotaged/, `${name}: stop on mismatch`);
  }
});

// Contract: in a linked worktree without the base, the guard the audit reads stops with the literal English line and the copy command, and goes on only on the person's word.
// Breaks when: the kit file softens the stop into a warning, or the SKILL.md stops sending the model there when `.vibeflow/index.md` is not at the root.
// Not covered by: missing-base-contracts reads the guard as the SKILL.md section joined to the kit file; this checks the trigger sits in the SKILL.md and the stop in the kit file it names.
test('a worktree without the base stops on the line the guard file writes', () => {
  for (const name of EDITIONS) {
    const kit = AUDIT_EDITIONS[name].kit;
    const skill = flat(auditSkill(name));
    assert.ok(skill.includes(`When it is not \`present\`, read \`${kit}/knowledge-base.md\` whole before you settle it:`), `${name}: trigger`);
    const guard = flat(reference('knowledgeBase', name));
    assert.match(guard, /In the `missing here` state, stop\. The reply's first line is `Knowledge base missing in this worktree: <main>\/\.vibeflow\/index\.md exists in the main checkout\.`/, `${name}: stop line`);
    assert.match(guard, /goes on without the base only when the person says so in the conversation/, `${name}: the person's word`);
  }
});

// Contract: consolidation classifies each doc in three classes, lists priority debt and writes no verdict.
// Breaks when: the consolidation file loses a class, the priority-debt section or the no-verdict sentence.
// Not covered by: audit-contracts reads the consolidation mode in the joined text; this reads the file the trigger names.
test('consolidation keeps its three classes, its priority debt and no verdict', () => {
  for (const name of EDITIONS) {
    const text = flat(reference('consolidation', name));
    for (const word of ['`regressed`', '`promote`', '`still-holds`', '### Priority debt', 'Per-doc classification, no PASS/PARTIAL/FAIL verdict.']) {
      assert.ok(text.includes(word), `${name}: ${word}`);
    }
  }
});

// What risk code is, said once: the four categories and the check of a `Risk code: none` line.
const RISK_CATEGORIES = 'money and totals, credentials and permissions, deleting or overwriting data, date and time boundaries';
const RISK_NONE_CHECK = 'A `Risk code: none` line is accepted but checked';
const count = (text, part) => text.split(part).length - 1;

// Where item F, the kit's step 6 and each mode find what risk code is; [] when every one finds it in step 6 of the SKILL.md.
function riskCodeProblems(skill, sabotage, reaudit) {
  const problems = [];
  const flatSkill = flat(skill);
  const f = flatSkill.slice(flatSkill.indexOf('**F. Risk proof**'), flatSkill.indexOf('Report every finding'));
  if (!f.includes('in risk code (step 6)')) problems.push('item F does not take risk code from step 6');
  const six = flat(stepIn(section(skill, '## Steps'), 6));
  if (!six.includes(RISK_CATEGORIES) || !six.includes(RISK_NONE_CHECK)) problems.push('step 6 of the SKILL.md does not define risk code');
  if (!flat(stepIn(section(sabotage, '## The two steps'), 6)).includes('Sabotage the risk code that step 6 of the audit workflow names')) {
    problems.push('the kit step 6 does not sabotage what step 6 names');
  }
  const modes = { standalone: skill, loopPart: `${skill}\n${sabotage}`, reaudit: `${skill}\n${reaudit}\n${sabotage}` };
  for (const [mode, text] of Object.entries(modes)) {
    if (count(flat(text), RISK_CATEGORIES) !== 1) problems.push(`${mode}: the four categories are not said once`);
    if (count(flat(text), RISK_NONE_CHECK) !== 1) problems.push(`${mode}: the Risk code: none check is not said once`);
  }
  return problems;
}

// Contract: item F of step 5, a loop part, a standalone audit with or without `--probes` and a re-audit all take risk code from step 6 of the SKILL.md, the one place that lists the four categories and checks a `Risk code: none` line.
// Breaks when: item F drops "(step 6)", so a standalone audit's guard check no longer reaches the `Risk code: none` check; or the kit file or the re-audit file defines risk code a second time, which can drift from step 6.
// Not covered by: audit-verdict-contracts reads item F for "risk code" without the step it points at; audit-contracts "proof scales with risk" checks for a second definition only inside step 6 of the kit file.
test('item F and every mode take risk code from step 6 of the SKILL.md, the one place that defines it', () => {
  for (const name of EDITIONS) {
    const skill = auditSkill(name);
    const sabotage = reference('sabotage', name);
    const reaudit = reference('reaudit', name);
    assert.deepEqual(riskCodeProblems(skill, sabotage, reaudit), [], name);
    const fAlone = skill.replace(/in risk code\s+\(step 6\),/, 'in risk code,');
    assert.notEqual(fAlone, skill);
    assert.ok(riskCodeProblems(fAlone, sabotage, reaudit).length, `${name}: item F without step 6 fails`);
    const again = `${reaudit}\nRisk code is ${RISK_CATEGORIES}. ${RISK_NONE_CHECK}.\n`;
    assert.ok(riskCodeProblems(skill, sabotage, again).length, `${name}: a second definition in the re-audit file fails`);
    const kitAgain = sabotage.replace('## Report lines', `Risk code is ${RISK_CATEGORIES}.\n\n## Report lines`);
    assert.ok(riskCodeProblems(skill, kitAgain, reaudit).length, `${name}: a second definition in the kit file fails`);
  }
});

// The sentence that says when the kit counts as not installed, and what installs it.
const KIT_MISSING = /When the folder is missing, the kit is not installed: (?:[^.]|\.(?!\s))*`npx setup-vibeflow@latest --(?:opencode|cursor|copilot) --force` \(setup-vibeflow 0\.1[78]\.0 or newer\) installs it\./;

// Contract: in each edition, the kit counts as not installed when its folder is missing, and the hint says which command, from which installer version, installs it; every "without that file" and "with the install hint" of the steps leans on this sentence.
// Breaks when: the hint keeps the command and its version but drops the condition, or stops saying that the command installs the kit.
// Not covered by: audit-contracts INSTALL_HINT matches the command and its version only (the condition and "installs it." are free in Cursor and Copilot), and audit-references pins the pointers' own fallback sentences.
test('each edition says the kit is not installed when its folder is missing, and what installs it', () => {
  for (const name of EDITIONS) {
    const own = flat(section(auditSkill(name), '## Independence and the loop kit'));
    assert.match(own, KIT_MISSING, name);
    assert.doesNotMatch(own.replace('When the folder is missing, the kit is not installed:', 'When the folder is missing, go on without it:'), KIT_MISSING, `${name}: without the condition fails`);
    assert.doesNotMatch(own.replace(/ installs it\.$/, ' may help.').replace(/or newer\) installs it\./, 'or newer) may help.'), KIT_MISSING, `${name}: without "installs it" fails`);
  }
});

// ------------------------------------------------------------ a real install

// Serves this repository's files; the CLI reaches it through its base-URL override.
async function startServer() {
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://local').pathname).replace(/^\/+/, '');
    const full = normalize(join(ROOT, path));
    if (!full.startsWith(normalize(ROOT) + sep) || !existsSync(full)) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end(readFileSync(full));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((resolve) => server.close(resolve)) };
}

function makeWorkspace() {
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-audit-refs-'));
  const cli = join(root, 'cli');
  const fakeColors = join(cli, 'node_modules/picocolors');
  mkdirSync(fakeColors, { recursive: true });
  copyFileSync(join(ROOT, 'cli/index.js'), join(cli, 'index.js'));
  copyFileSync(join(ROOT, 'cli/package.json'), join(cli, 'package.json'));
  writeFileSync(join(fakeColors, 'package.json'), JSON.stringify({ name: 'picocolors', main: 'index.js' }));
  writeFileSync(join(fakeColors, 'index.js'), 'module.exports = new Proxy({}, { get: () => (s) => String(s) });\n');
  const project = join(root, 'project');
  mkdirSync(project);
  return { root, project, cliPath: join(cli, 'index.js'), cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

function runCli(workspace, args, extraEnv) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [workspace.cliPath, ...args], { cwd: workspace.project, env: hermeticEnv(workspace.root, extraEnv) });
    let out = '';
    child.stdout.on('data', (chunk) => { out += chunk; });
    child.stderr.on('data', (chunk) => { out += chunk; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 60_000);
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, out }); });
  });
}

// Where each by-file edition installs the audit text.
const INSTALLED_AUDIT = {
  cursor: '.cursor/skills/vibeflow-audit/SKILL.md',
  copilot: '.github/prompts/vibeflow-audit.prompt.md',
  opencode: '.opencode/skills/audit/SKILL.md',
};

const REFERENCES = ['knowledge-base.md', 'audit/sabotage-and-probes.md', 'audit/reaudit.md', 'audit/consolidate-hotfixes.md'];

// Every kit path an installed audit text names, resolved from the project root:
// `${CLAUDE_SKILL_DIR}` (OpenCode runs the shared SKILL.md) is the folder of the
// installed SKILL.md.
function kitPathsNamed(text, installedAt) {
  const skillDir = posix.dirname(installedAt);
  const paths = new Set();
  for (const [, raw] of text.matchAll(/((?:\$\{CLAUDE_SKILL_DIR\}|\.cursor|\.github|\.opencode)[\w./{}$-]*\/loop\/[\w./-]*\w\.(?:md|mjs))/g)) {
    paths.add(posix.normalize(raw.split('${CLAUDE_SKILL_DIR}').join(skillDir)));
  }
  return [...paths];
}

// Every `<kit>/...` path an installed kit file names, with `<kit>` the parent of
// the folder that holds the file, as the file defines it.
function kitPathsInReference(text, installedAt) {
  const kit = posix.dirname(posix.dirname(installedAt));
  return [...text.matchAll(/<kit>\/([\w./-]*\w)/g)].map(([, rest]) => posix.join(kit, rest));
}

// Contract: in each by-file edition installed by the CLI, every kit path the installed audit text names, the four kit files included, exists in the project, and so does every `<kit>/` path inside those kit files.
// Breaks when: an edition names a kit file under another folder than the one the CLI writes, the manifest drops a reference, or `<kit>` in a reference resolves to a folder without the script it names.
// Not covered by: cli-kit checks that the manifest files land and audit-references checks the repository's paths against a hard-coded kit path; neither follows the installed text to the installed files.
for (const edition of Object.keys(INSTALLED_AUDIT)) {
  test(`an installed ${edition} audit names only kit files the install wrote`, async () => {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      const result = await runCli(workspace, [`--${edition}`], { VIBEFLOW_BASE_URL: server.url });
      assert.equal(result.status, 0, result.out);
      const installedAt = INSTALLED_AUDIT[edition];
      const text = readFileSync(join(workspace.project, installedAt), 'utf8');
      const named = kitPathsNamed(text, installedAt);
      for (const file of REFERENCES) {
        assert.ok(named.some((path) => path.endsWith(`/loop/${file}`)), `${edition}: the audit names ${file}`);
      }
      for (const path of named) {
        assert.ok(existsSync(join(workspace.project, path)), `${edition}: ${path} named by the audit is not installed`);
        if (REFERENCES.some((file) => path.endsWith(`/loop/${file}`))) {
          for (const inner of kitPathsInReference(readFileSync(join(workspace.project, path), 'utf8'), path)) {
            assert.ok(existsSync(join(workspace.project, inner)), `${edition}: ${inner} named by ${path} is not installed`);
          }
        }
      }
    } finally {
      workspace.cleanup();
      await server.close();
    }
  });
}
