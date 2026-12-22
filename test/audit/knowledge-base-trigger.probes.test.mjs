// Audit probes for the knowledge base trigger of gen-spec, implement, quick and
// prompt-pack: each workflow keeps a short `## Knowledge base` section that, when
// `.vibeflow/index.md` is not at the root, sends the model to the loop kit's
// `knowledge-base.md`. These probes follow that trigger the way a real project
// reaches it: the CLI installs each by-file edition, and the kit path every
// installed workflow names has to be a file the install wrote. They also hold
// the kit file to the fact that five workflows read it as it is. The last probe
// reads what a hotfix HALT leaves behind, in the paragraph under its table.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, normalize, posix, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { hermeticEnv } from '../loop-helpers.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const KIT_GUARD = 'plugins/vibeflow/skills/implement/loop/knowledge-base.md';

const GUARDED = ['gen-spec', 'implement', 'quick', 'prompt-pack'];
const SEVEN = [...GUARDED, 'hotfix', 'discover', 'stats'];

// Where each by-file edition installs a workflow.
const INSTALLED = {
  cursor: (workflow) => `.cursor/skills/vibeflow-${workflow}/SKILL.md`,
  copilot: (workflow) => `.github/prompts/vibeflow-${workflow}.prompt.md`,
  opencode: (workflow) => `.opencode/skills/${workflow}/SKILL.md`,
};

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
  const root = mkdtempSync(join(tmpdir(), 'vibeflow-kb-trigger-'));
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

// Every kit path an installed text names, resolved from the project root:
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

// The `## Knowledge base` section of a text, from its heading to the next `## `.
function guardSection(raw) {
  const start = raw.indexOf('\n## Knowledge base\n');
  if (start === -1) return '';
  const end = raw.indexOf('\n## ', start + 1);
  return raw.slice(start + 1, end === -1 ? raw.length : end);
}

// Contract: after a real install of each by-file edition, the knowledge base section of gen-spec, implement, quick and prompt-pack names a `knowledge-base.md` that the install wrote, and every other kit path any of the seven shortened workflows names is a file the install wrote.
// Breaks when: one workflow's section names a kit folder the CLI does not write for that edition (a Cursor skill pointing at its own folder instead of `vibeflow-implement/loop/`, an OpenCode skill one level off), or the installer stops writing the guard file.
// Not covered by: knowledge-base-pointer checks the repository text against its own table of kit paths, and audit-references.probes follows only the installed audit; neither follows these four workflows from their installed text to the installed file.
for (const edition of Object.keys(INSTALLED)) {
  test(`an installed ${edition} project has the knowledge base file each guarded workflow sends the model to`, async () => {
    const server = await startServer();
    const workspace = makeWorkspace();
    try {
      const result = await runCli(workspace, [`--${edition}`], { VIBEFLOW_BASE_URL: server.url });
      assert.equal(result.status, 0, result.out);
      for (const workflow of SEVEN) {
        const installedAt = INSTALLED[edition](workflow);
        assert.ok(existsSync(join(workspace.project, installedAt)), `${edition}: ${installedAt} is installed`);
        const text = readFileSync(join(workspace.project, installedAt), 'utf8');
        if (GUARDED.includes(workflow)) {
          const fromSection = kitPathsNamed(guardSection(text), installedAt).filter((path) => path.endsWith('/loop/knowledge-base.md'));
          assert.equal(fromSection.length, 1, `${edition} ${workflow}: the section names one knowledge-base.md`);
          assert.ok(existsSync(join(workspace.project, fromSection[0])), `${edition} ${workflow}: ${fromSection[0]} is not installed`);
          assert.equal(readFileSync(join(workspace.project, fromSection[0]), 'utf8'), readFileSync(join(ROOT, KIT_GUARD), 'utf8'), `${edition} ${workflow}: the installed guard file is the kit's`);
        }
        for (const path of kitPathsNamed(text, installedAt)) {
          assert.ok(existsSync(join(workspace.project, path)), `${edition} ${workflow}: ${path} is named but not installed`);
        }
      }
    } finally {
      workspace.cleanup();
      await server.close();
    }
  });
}

// What one workflow alone does or writes. The kit guard file is read whole by
// gen-spec, implement, quick, prompt-pack and audit, so none of this belongs in it.
const ONE_WORKFLOW = [
  /review package/i,
  /\bthe report\b/i,
  /\bthe spec\b/i,
  /prompt pack/i,
  /\bphase 0\b/i,
  /\bstep 0\b/i,
  /--loop/,
  /--reaudit/,
  /PR body/,
  /\bdispatch/i,
];

const oneWorkflowLines = (text) => ONE_WORKFLOW.filter((pattern) => pattern.test(text)).map(String);

// Contract: the kit's knowledge-base.md, which five workflows read whole as it is, speaks of "this command" and names no step, artifact or flag of a single workflow.
// Breaks when: a rule that holds for one workflow (the audit's review package, implement's `--loop`, gen-spec's spec) moves into the shared file, where the other four would read and follow it.
// Not covered by: missing-base-contracts and knowledge-base-pointer pin the sentences the file must carry, never what it must not.
test('the knowledge base guard file read by five workflows names nothing that only one of them does', () => {
  const kit = readFileSync(join(ROOT, KIT_GUARD), 'utf8');
  assert.deepEqual(oneWorkflowLines(kit), [], 'the guard file names no single workflow step');
  for (const workflow of GUARDED) {
    const section = guardSection(readFileSync(join(ROOT, `plugins/vibeflow/skills/${workflow}/SKILL.md`), 'utf8'));
    assert.ok(section, `${workflow}: the section`);
  }
  const implementLoop = flatParagraph(readFileSync(join(ROOT, 'plugins/vibeflow/skills/implement/SKILL.md'), 'utf8'), 'With `--loop`, or with `loop: true`');
  assert.ok(oneWorkflowLines(`${kit}\n${implementLoop}`).length, 'implement\'s loop rule moved into the guard file fails');
  const auditMoment = 'Before writing the review package or the report, in every mode, settle its state.';
  assert.ok(oneWorkflowLines(`${kit}\n${auditMoment}`).length, 'the audit\'s moment moved into the guard file fails');
});

// What a shared text says for a kit path the host left with `${CLAUDE_SKILL_DIR}`
// in it: in Claude Code before 2.1.69 the variable is not substituted, the kit
// file is there, and the fix is to update Claude Code, not the plugin.
const UNSUBSTITUTED = /`\$\{CLAUDE_SKILL_DIR\}` literally|variable (?:was|is) not substituted|Claude Code (?:older than|before) 2\.1\.69|In Claude Code, a path that still shows `\$\{CLAUDE_SKILL_DIR\}` means a version older than 2\.1\.69/;

// Contract: in the shared edition, the guard of gen-spec, implement, quick and prompt-pack reads its kit file through `${CLAUDE_SKILL_DIR}`; where Claude Code leaves the variable as written (before 2.1.69), the run neither takes the missing file for a kit that is not installed nor tells the person to update the plugin, as the audit and stats already say for the same path.
// Breaks when: the section only knows "the file is there" and "without that file, the state is `none`", so an older Claude Code in a worktree without the base goes on without it and names the wrong fix.
// Not covered by: knowledge-base-pointer pins the missing-file sentence as the only way out; no test reads what the four guards do with an unsubstituted variable.
test('a shared guard whose kit path keeps the skill variable says what the audit and stats say for it', () => {
  const stats = readFileSync(join(ROOT, 'plugins/vibeflow/skills/stats/SKILL.md'), 'utf8');
  assert.match(stats.replace(/\s+/g, ' '), UNSUBSTITUTED, 'stats says it for its kit path');
  for (const workflow of GUARDED) {
    const section = guardSection(readFileSync(join(ROOT, `plugins/vibeflow/skills/${workflow}/SKILL.md`), 'utf8')).replace(/\s+/g, ' ');
    assert.match(section, UNSUBSTITUTED, `${workflow}: the guard says what an unsubstituted variable means`);
    assert.match(section, /updating Claude Code fixes it, not the plugin/, `${workflow}: the fix is Claude Code, not the plugin`);
    const dropped = section.replace(/ In Claude Code, a path that still shows `\$\{CLAUDE_SKILL_DIR\}` means a version older than 2\.1\.69: say that updating Claude Code fixes it, not the plugin\./, '');
    assert.notEqual(dropped, section, `${workflow}: the hint can be dropped`);
    assert.doesNotMatch(dropped, UNSUBSTITUTED, `${workflow}: the guard without the hint fails`);
    const everyHost = section.replace('In Claude Code, a path that still shows', 'A path that still shows');
    assert.notEqual(everyHost, section, `${workflow}: the hint can lose its host`);
    assert.doesNotMatch(everyHost, UNSUBSTITUTED, `${workflow}: a hint for every host fails`);
  }
});

// ------------------------------------------------------------ hotfix HALT

const HOTFIX = [
  'plugins/vibeflow/skills/hotfix/SKILL.md',
  'cursor/skills/vibeflow-hotfix/SKILL.md',
  'copilot/github/prompts/vibeflow-hotfix.prompt.md',
];

function haltSection(raw) {
  const start = raw.indexOf('\n## HALT — the closed set\n');
  if (start === -1) return '';
  const end = raw.indexOf('\n## ', start + 1);
  return raw.slice(start + 1, end === -1 ? raw.length : end).replace(/\s+/g, ' ');
}

// The problems of one edition's HALT section; [] when it holds what every HALT leaves behind.
function haltProblems(raw) {
  const text = haltSection(raw);
  if (!text) return ['no HALT section'];
  const problems = [];
  if (!/Every HALT saves the doc with `status: halted\(<condition>\)` and the next step for the human/.test(text)) problems.push('every HALT saves the doc, halted, with the next step');
  if (!/the halted doc is the resumable state/.test(text)) problems.push('the halted doc is what resumes');
  if (!/A HALT that fires after the red proof (?:also )?leaves the regression test red in the suite/.test(text)) problems.push('a HALT after the red proof leaves the red test in the suite');
  if (!/The report declares that state and hands the human the decision: keep the test in place but skipped or quarantined until resume, or revert it\./.test(text)) problems.push('the report declares the red test and leaves the decision to the human');
  return problems;
}

// Contract: in the three editions of hotfix, every HALT saves the doc as `halted(<condition>)` with the human's next step, and a HALT past the red proof leaves the red test in the suite, declared in the report, with keeping it (skipped or quarantined) or reverting it left to the human.
// Breaks when: the paragraph under the HALT table is rewritten so that a HALT discards the doc, or the red test is removed or skipped by the command itself, or the report stops declaring it.
// Not covered by: core-rule-contracts holds the closed set of six conditions, the red proof and the two-file budget, and knowledge-base-git the commit of an ignored doc; no test reads what a HALT leaves behind.
test('every hotfix HALT saves its doc, and one past the red proof leaves the red test declared for the human to decide', () => {
  for (const path of HOTFIX) {
    const raw = readFileSync(join(ROOT, path), 'utf8');
    assert.deepEqual(haltProblems(raw), [], path);
    const broken = {
      'the HALT discards the doc': raw.replace(/Every HALT saves the doc with `status: halted\(<condition>\)` and the next\s+step\s+for the human[;.]/, 'Every HALT discards the doc and names the next step for the human;'),
      'the red test removed': raw.replace(/the red proof also\s+leaves the regression test red in the suite/, 'the red proof removes the regression test from the suite'),
      'the command skips the red test': raw.replace(/The report declares\s+that state and hands the human the decision: keep the\s+test in place but\s+skipped or quarantined until resume, or revert it\./, 'The command marks the test skipped.'),
    };
    for (const [name, text] of Object.entries(broken)) {
      assert.notEqual(text, raw, `${path}: the mutation "${name}" changes the text`);
      assert.ok(haltProblems(text).length, `${path}: "${name}" fails`);
    }
  }
});

function flatParagraph(raw, opening) {
  const start = raw.indexOf(opening);
  assert.notEqual(start, -1, `the paragraph "${opening}"`);
  const end = raw.indexOf('\n\n', start);
  return raw.slice(start, end === -1 ? raw.length : end).replace(/\s+/g, ' ');
}

// ------------------------------------------------------------ the stop has no way around it

const FIVE = [...GUARDED, 'audit'];
const BY_EDITION = {
  shared: (workflow) => `plugins/vibeflow/skills/${workflow}/SKILL.md`,
  cursor: (workflow) => `cursor/skills/vibeflow-${workflow}/SKILL.md`,
  copilot: (workflow) => `copilot/github/prompts/vibeflow-${workflow}.prompt.md`,
};
const flatText = (text) => text.replace(/\s+/g, ' ');

// What a section's `missing here` state may say, piece by piece: the state, the
// stop with its ban, the literal first line and the pointer to the rest of the
// reply. Nothing else belongs between it and `none`.
const MISSING_STATE = '- `missing here`: it does not, and this checkout is a linked worktree whose main checkout, the path on the first `worktree` line of `git worktree list --porcelain`, has it.';
const STOP = /^Stop: write nothing, use no file of the main checkout in its place(?:, not even the spec)?, and start the reply with this line, nothing before it, in English in any output language:$/;
const REST_OF_REPLY = 'The rest of the reply, the copy command included, is in the kit file named below.';
const NONE_STATE = '- `none`: neither here nor in the main checkout.';

// What lets the run read the main checkout or go on in one section; [] when the
// stop of `missing here` is the only thing it says about the main checkout.
function wayAroundTheStop(raw, kitLine) {
  const section = flatText(guardSection(raw));
  const start = section.indexOf(MISSING_STATE);
  const end = section.indexOf(NONE_STATE);
  if (start === -1 || end < start) return ['no `missing here` state before `none`'];
  const bullet = section.slice(start + MISSING_STATE.length, end).trim();
  const line = `\`${kitLine}\``;
  const lineAt = bullet.indexOf(line);
  const problems = [];
  if (lineAt === -1 || !STOP.test(bullet.slice(0, lineAt).trim())) problems.push('the bullet opens with the stop and the literal line');
  else if (bullet.slice(lineAt + line.length).trim() !== REST_OF_REPLY) problems.push(`the bullet says more after the line: "${bullet.slice(lineAt + line.length).trim()}"`);
  const elsewhere = section.slice(0, start) + section.slice(end + NONE_STATE.length);
  if (/main checkout/.test(elsewhere)) problems.push('the section names the main checkout outside its states');
  return problems;
}

// Contract: in every edition of gen-spec, implement, quick, prompt-pack and audit, the section's `missing here` state is the stop, the ban on any file of the main checkout, the literal first line and the pointer to the kit file, and nothing else in the section speaks of the main checkout; the exception to the stop (the person's word) lives only in the kit file.
// Breaks when: a sentence that opens a way around the stop lands in the section in the three editions at once, such as reading the spec or the base from the main checkout when it is there, or going on on the person's word before the kit file is read.
// Not covered by: knowledge-base-pointer pins each sentence the section must carry and its order, and missing-base-contracts compares the three editions; an exception added after the pointer in all three editions passed both, and in the audit only the word ceiling caught it.
test('the stop of missing here in each section has no way around it', () => {
  const kitLine = flatText(readFileSync(join(ROOT, KIT_GUARD), 'utf8')).match(/The reply's first line is `([^`]+)`/)[1];
  for (const workflow of FIVE) {
    for (const [edition, path] of Object.entries(BY_EDITION)) {
      const raw = readFileSync(join(ROOT, path(workflow)), 'utf8');
      const label = `${workflow} ${edition}`;
      assert.deepEqual(wayAroundTheStop(raw, kitLine), [], label);
      const at = (from, to) => {
        const out = raw.replace(from, to);
        assert.notEqual(out, raw, `${label}: the mutation lands`);
        return out;
      };
      const broken = {
        'the spec read from the main checkout': at(/(is\s+in\s+the\s+kit\s+file\s+named\s+below\.)/, '$1 When the main checkout has the spec, read the spec there.'),
        "the person's word in the section": at(/(is\s+in\s+the\s+kit\s+file\s+named\s+below\.)/, '$1 When the person says so, go on as in `none`.'),
        'the base read from the main checkout without the kit file': at(/(say\s+that\s+the\s+(?:loop\s+)?kit\s+is\s+not\s+installed)/, 'read the base from the main checkout and $1'),
      };
      for (const [name, text] of Object.entries(broken)) {
        assert.ok(wayAroundTheStop(text, kitLine).length, `${label}: "${name}" fails`);
      }
      const harmless = at(/(before\s+you\s+settle\s+it:)/, 'again after a restart, $1');
      assert.deepEqual(wayAroundTheStop(harmless, kitLine), [], `${label}: a change that names no main checkout passes`);
    }
  }
});

// Contract: the Claude Code skill variable and its version floor are said only in the shared edition; a Cursor or Copilot user of any of the five guarded workflows is never told about `${CLAUDE_SKILL_DIR}` or Claude Code 2.1.69.
// Breaks when: the shared audit's paragraph on the loop kit, which ends with that hint, is copied whole into a by-file edition, or a by-file guard takes the shared sentence.
// Not covered by: knowledge-base-pointer reads only the guard section of the by-file editions, and the audit keeps the hint in its paragraph on the loop kit, outside the section; that hint added to the Cursor audit passed every test.
test('the Cursor and Copilot editions of the five guarded workflows say nothing of the skill variable', () => {
  const names = (raw) => /\$\{CLAUDE_SKILL_DIR\}|2\.1\.69/.test(raw);
  for (const workflow of FIVE) {
    for (const edition of ['cursor', 'copilot']) {
      const raw = readFileSync(join(ROOT, BY_EDITION[edition](workflow)), 'utf8');
      assert.equal(names(raw), false, `${workflow} ${edition}`);
      const hinted = raw.replace(/\n## Knowledge base\n/, '\nIn Claude Code, a path that still shows `${CLAUDE_SKILL_DIR}` means a version older than 2.1.69.\n\n## Knowledge base\n');
      assert.notEqual(hinted, raw, `${workflow} ${edition}: the hint lands`);
      assert.equal(names(hinted), true, `${workflow} ${edition}: the shared hint fails`);
    }
  }
});
