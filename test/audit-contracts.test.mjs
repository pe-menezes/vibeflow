// Contracts of the independent audit: the three audit editions, the auditor
// role and its Claude Code agent. Each assertion pins a literal the loop,
// `watch-round.mjs`, `stats` or the smoke harness reads, or a rule the audit
// workflow states, so a weaker wording in one edition fails here instead of
// drifting silently.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { AUDIT_EDITIONS, auditAsRead, reference, section, skillStep, stepIn } from './audit-text.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const KIT = 'plugins/vibeflow/skills/implement/loop';
const ROLE = `${KIT}/roles/auditor.md`;
const AGENT = 'plugins/vibeflow/agents/auditor.md';

const EDITIONS = {
  shared: 'plugins/vibeflow/skills/audit/SKILL.md',
  cursor: 'cursor/skills/vibeflow-audit/SKILL.md',
  copilot: 'copilot/github/prompts/vibeflow-audit.prompt.md',
};

// Where each edition reaches the kit, and what it tells the user when the kit
// is missing. The file editions name the minimum installer version, because an
// older setup-vibeflow fetches these prompts but does not install the kit.
const KIT_PATH = {
  shared: '${CLAUDE_SKILL_DIR}/../implement/loop/',
  cursor: '.cursor/skills/vibeflow-implement/loop/',
  copilot: '.github/vibeflow/loop/',
};
const INSTALL_HINT = {
  // In OpenCode the shared skill is installed by the CLI, not by a plugin: the
  // hint names the folder the reader's SKILL.md sits in and the command that
  // reinstalls it there.
  shared: /updating the Vibeflow plugin installs it, and where\s+this SKILL\.md sits in\s+`\.opencode\/skills\/`,\s+`npx setup-vibeflow@latest --opencode --force`\s+\(setup-vibeflow 0\.18\.0 or newer\)\s+installs it/,
  cursor: /`npx setup-vibeflow@latest --cursor --force` \(setup-vibeflow 0\.17\.0 or newer\)/,
  copilot: /`npx setup-vibeflow@latest --copilot --force` \(setup-vibeflow 0\.17\.0 or newer\)/,
};

const FINDING_LINE =
  '- [<id>] <severity> · <cause> · confidence <high|medium|low> — <what> — evidence: <file:line or failing test>';

function read(path) {
  return readFileSync(join(ROOT, path), 'utf8');
}

// Prompts wrap prose at ~80 columns, so phrase contracts run on a copy with
// every run of whitespace collapsed to one space; structure checks use the raw
// text.
const flat = (text) => text.replace(/\s+/g, ' ');

function count(haystack, needle) {
  let n = 0;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) n += 1;
  return n;
}

// The first fenced block after a heading.
function fenceAfter(content, heading) {
  const at = content.indexOf(heading);
  if (at === -1) return '';
  const match = /```[^\n]*\n([\s\S]*?)\n```/.exec(content.slice(at));
  return match ? match[1] : '';
}

// An edition as the model reads it: the SKILL.md, then the kit files it points
// at (knowledge base, steps 6 and 7, re-audit, consolidation), each with the
// kit written as the edition's path.
function forEachEdition(run) {
  for (const edition of Object.keys(EDITIONS)) {
    const raw = auditAsRead(edition);
    run(flat(raw), edition, raw);
  }
}

// ------------------------------------------------------------ review package

test('audit builds or reads a review package and refuses to pass over an empty one', () => {
  forEachEdition((content, edition) => {
    assert.match(content, /`--package <path>`/, `${edition}: --package flag`);
    assert.ok(content.includes(`${KIT_PATH[edition]}scripts/review-package.mjs`), `${edition}: review-package.mjs at the host's kit path`);
    assert.match(content, /`\.vibeflow\/reviews\/<feature-slug>-round-0\.md`/, `${edition}: package written into .vibeflow/reviews/`);
    assert.match(content, /\*\*Read the diff from the review package\*\*/, `${edition}: the Critical Gate reads the package's diff`);
    assert.doesNotMatch(content, /\*\*Compute the real diff\*\*/, `${edition}: the gate no longer computes its own diff`);
    assert.match(content, /empty package[^.]*`\*\*Verdict: FAIL\*\*`[^.]*"nothing to audit"[^.]*never PASS/i,
      `${edition}: an empty package ends the audit with FAIL, never PASS`);
    assert.equal(count(content, '"nothing to audit"'), 1, `${edition}: the empty-package rule is stated once`);
    assert.match(content, /exits 1[^.]*empty/i, `${edition}: exit 1 of review-package reads as empty`);
    assert.match(content, /`Review package: none \(kit not installed\)`/, `${edition}: fallback header value`);
    assert.match(content, INSTALL_HINT[edition], `${edition}: install hint for the host`);
    assert.match(content, /`Review package: none \(Node\.js 18\+ not found\)` with the hint to install Node\.js 18 or newer\./,
      `${edition}: without Node.js 18, the hint names what to install`);
    assert.match(content, /- Kit not installed, or `node --version` shows no Node 18 or newer: compute the diff by hand, `git diff/,
      `${edition}: without the kit, the diff is computed by hand`);
  });
});

test('--base names the base, and a standalone audit over committed work runs as before instead of failing', () => {
  forEachEdition((content, edition) => {
    assert.match(content, /`--base <ref>`/, `${edition}: --base flag`);
    assert.match(content, /`Review package: none \(no uncommitted or branch change; --base <ref> audits committed work\)`/,
      `${edition}: header value of the standalone audit over committed work`);
    assert.match(content, /already committed on the default branch first takes as base the parent of the work's first commit/i,
      `${edition}: the standalone audit over committed work looks for its base in the history first`);
    assert.match(content, /With no file named, it runs over the code as before\./, `${edition}: with nothing to read, it runs over the code`);
    assert.match(content, /When step 1 ran over the code, the `No diff scanned` line stands in place of the `Scanned:` line/i, `${edition}: the gate says no diff was scanned`);
    const rule = /- An empty package[\s\S]*?proven nothing\./.exec(content)?.[0] ?? '';
    for (const expected of [/a loop part/, /a given `--package`/, /a given `--base <ref>`/, /a re-audit/]) {
      assert.match(rule, expected, `${edition}: the empty-package rule names ${expected}`);
    }
  });
});

test('the package is built before the first write and the loop artifacts never count as a change', () => {
  forEachEdition((content, edition) => {
    assert.match(content, /before the report's first write/i, `${edition}: package before the first write`);
    // The artifact folders all sit under .vibeflow/, which never counts as a change.
    assert.match(content, /Nothing under `\.vibeflow\/` counts as a change/, `${edition}: the artifact folders`);
    assert.match(content, /with nothing under `\.vibeflow\/` counted as a change/, `${edition}: artifacts never count as a change, in the diff computed by hand too`);
  });
});

test('Node.js 18+ is checked before the kit, and exit 1 is empty only with the EMPTY PACKAGE marker', () => {
  forEachEdition((content, edition) => {
    assert.match(content, /`node --version`/, `${edition}: checks the Node version`);
    assert.match(content, /`Review package: none \(Node\.js 18\+ not found\)`/, `${edition}: header value without Node 18`);
    assert.match(content, /Exit 1 reads as empty only when the file it wrote carries the EMPTY PACKAGE marker/,
      `${edition}: exit 1 needs the marker`);
    assert.match(content, /any other failure[^.]*is an error[^.]*quote/i, `${edition}: any other failure is an error, quoted`);
  });
});

// The step 1 sentence that says what of `.vibeflow/` the package reads, up to
// the case it sends a lone spec to.
const VIBEFLOW_RULE = /Nothing under `\.vibeflow\/` counts as a change:[\s\S]*?committed-work case below\./;

test('nothing under .vibeflow/ counts as a change, and a change only there is an empty package', () => {
  const rules = {};
  forEachEdition((content, edition) => {
    const step1 = /1\. \*\*Review package\*\*[\s\S]*?2\. \*\*Spec\*\*/.exec(content)?.[0] ?? '';
    const rule = VIBEFLOW_RULE.exec(step1)?.[0] ?? '';
    assert.ok(rule, `${edition}: the .vibeflow/ rule`);
    assert.match(rule, /a change only there is an EMPTY PACKAGE/, `${edition}: .vibeflow/ alone is empty`);
    assert.match(rule, /work committed on the default branch plus a new spec left untracked takes the committed-work case below/,
      `${edition}: a lone spec over committed work takes the committed-work case`);
    assert.match(step1, /compute the diff by hand, `git diff[^;]*?with nothing under `\.vibeflow\/` counted as a change/,
      `${edition}: the diff computed without the kit follows the same rule`);
    rules[edition] = rule;
  });
  assert.deepEqual(parityGaps(rules), [], 'the .vibeflow/ rule reads the same in the three editions');
});

// The Claude Code plugin reaches the kit through `${CLAUDE_SKILL_DIR}`, which
// Claude Code substitutes from 2.1.69 on; the file editions use fixed paths.
test('the plugin edition reads an unsubstituted ${CLAUDE_SKILL_DIR} as the kit not installed, and any other exit 1 without the marker as an error', () => {
  const content = flat(read(EDITIONS.shared));
  // The bullet on the unsubstituted variable: its two signs, then when the kit
  // counts as not installed. The next bullet records that header; the sentence
  // before them makes every other failure an error.
  const bullet = /- A command that still shows `\$\{CLAUDE_SKILL_DIR\}` literally[\s\S]*?at the resolved path\./.exec(content)?.[0] ?? '';
  const signs = /^[\s\S]*?means the variable was not substituted\./.exec(bullet)?.[0] ?? '';
  assert.match(signs, /^- A command that still shows `\$\{CLAUDE_SKILL_DIR\}` literally, or a kit path that starts at `\/\.\.\/`, means the variable was not substituted/,
    'the literal variable and a path that starts at /../ are the two signs');
  assert.doesNotMatch(signs, /Cannot find module/, '"Cannot find module" alone is not a sign of the unsubstituted variable');
  assert.match(content, /is an error, not a verdict: quote it and fix the base, the path or the install, except for the unsubstituted variable of the next case\./, 'kit not installed, not an error');
  assert.match(bullet, /The kit counts as not installed in Claude Code before 2\.1\.69 \(the hint is to update it\)/,
    'the header value with the Claude Code hint');
  assert.match(bullet, /and when `node` answers "Cannot find module" for the script at the resolved path\.$/,
    'Cannot find module with a resolved path is a missing kit');
  const missing = /- Kit not installed, or `node --version` shows no Node 18 or newer:[\s\S]*?- A standalone audit/.exec(content)?.[0] ?? '';
  assert.match(missing, /`Review package: none \(kit not installed\)` with the install hint above/, 'with the plugin install hint');
  assert.doesNotMatch(missing, /Claude Code/, 'and not the Claude Code hint');
  assert.match(content, /any other failure \(exit 2, exit 1 without the marker, 127 when `node` is missing\) is an error/, 'every other exit 1 without the marker is still an error');
  const step1 = /1\. \*\*Review package\*\*[\s\S]*?2\. \*\*Spec\*\*/.exec(content)?.[0] ?? '';
  assert.ok(bullet && step1.includes(bullet), 'the bullet sits in step 1');
});

// The same plugin serves OpenCode, Codex and Hermes, which never substitute the
// variable and reach the kit relative to the skill's own folder: there the
// literal variable means "resolve the path and run again", not a missing kit.
test('in OpenCode, Codex and Hermes the unsubstituted variable means resolving the kit path from the skill folder and running again, not a missing kit', () => {
  const content = flat(read(EDITIONS.shared));
  const unsubstituted = /- A command that still shows `\$\{CLAUDE_SKILL_DIR\}` literally[\s\S]*?at the resolved path\./.exec(content)?.[0] ?? '';
  const codex = unsubstituted.indexOf(
    'In OpenCode, Codex and Hermes it never is: resolve the kit path relative to the directory of this SKILL.md and run the command again.');
  assert.ok(codex !== -1, 'OpenCode, Codex and Hermes resolve the path relative to this SKILL.md and run the command again');
  const notInstalled = unsubstituted.indexOf('The kit counts as not installed');
  assert.ok(notInstalled > codex, 'the OpenCode, Codex and Hermes rule comes before the kit is counted as not installed');
  assert.match(unsubstituted.slice(codex, notInstalled), /run the command again\. $/, 'nothing stands between the two sentences');
  assert.match(unsubstituted.slice(notInstalled), /^The kit counts as not installed in Claude Code before 2\.1\.69 \(the hint is to update it\), in a host that does not know the variable, and when `node` answers "Cannot find module" for the script at the resolved path\.$/,
    'only an old Claude Code, a host without the variable or a resolved path node cannot find counts as the kit not installed');
  assert.match(content, /\(in OpenCode, Codex and Hermes, the same path relative to the directory of this SKILL\.md\)/, 'the kit paragraph names the same OpenCode, Codex and Hermes path');
});

// ------------------------------------------------- what the package left out

const GATE_READ = ['a. **Read the diff from the review package**', 'b. **Match each changed line'];

test('the Critical Gate reads with git every file the package left out, and the report says how many', () => {
  const steps = {};
  forEachEdition((content, edition, raw) => {
    const from = raw.indexOf(GATE_READ[0]);
    const to = raw.indexOf(GATE_READ[1], from);
    assert.ok(from !== -1 && to !== -1, `${edition}: step 3a`);
    steps[edition] = raw.slice(from, to);
    const step = flat(steps[edition]);
    assert.match(step, /A `TRUNCATED` or `WITHHELD` list at the package's top names the file diffs it left out/, `${edition}: both lists the package writes at its top`);
    assert.match(step, /read each listed file with git before matching the catalog/, `${edition}: read before matching`);
    assert.match(step, /`git diff --no-textconv --no-ext-diff <base> -- <path>` \(`<base>` is the package's base\) for a tracked file/,`${edition}: a tracked file through git diff, without textconv or an external diff`);
    assert.match(step, /the file itself for an untracked one/, `${edition}: an untracked file read as it is`);
    assert.match(step, /`Left out of the package: <n> file\(s\), read with git`/, `${edition}: the report line`);
    assert.match(step, /`Left out of the package: none`/, `${edition}: the report line with nothing left out`);
    const template = fenceAfter(raw, '## Output format');
    const gate = /### Critical Gate\n([\s\S]*?)\n### Findings/.exec(template)?.[1] ?? '';
    assert.ok(gate.split('\n').some((line) => line.trim() === 'Left out of the package: <n> file(s), read with git | none'),
      `${edition}: the report template carries the line`);
  });
  assert.deepEqual(parityGaps(steps), [], 'step 3a reads the same in the three editions');
});

// A file under WITHHELD holds a line that looks like a secret, the package
// takes out of its header a commit subject or a path that looks like one, and
// the report and its prompt pack may be committed: step 3a says, in one
// sentence, how each of these is cited, never by what it says. The sentence
// names the report and its prompt pack itself, which is where findings are
// written.
const CITE_OPENING = 'What the package held back is cited, never quoted, in the report and its prompt pack, which the project may commit:';
const WITHHELD_CITE = "a `WITHHELD` file's line by its path, line number and the rule it matched, never by its text;";
const HEADER_CITE = 'a commit shown without a subject by its short hash, never by its subject; a path the package took out by the package section where its note appears, never by its name,';
const PATHLESS_LINE_CITE = 'and a line of that file by that section and its line number, never by its path.';
const CITE = `${CITE_OPENING} ${WITHHELD_CITE} ${HEADER_CITE} ${PATHLESS_LINE_CITE}`;
const gateRead = (raw) => {
  const from = raw.indexOf(GATE_READ[0]);
  const to = raw.indexOf(GATE_READ[1], from);
  return from === -1 || to === -1 ? '' : flat(raw.slice(from, to));
};

test('a withheld line is cited by path, line and rule, never by its text, in step 3a, which names the report and its prompt pack', () => {
  forEachEdition((content, edition, raw) => {
    const step = gateRead(raw);
    assert.ok(step.includes(`${CITE_OPENING} ${WITHHELD_CITE}`), `${edition}: step 3a says how to cite a withheld line`);
    assert.equal(count(content, CITE), 1, `${edition}: the sentence, word for word, in step 3a only`);
  });
});

test('a commit shown without its subject is cited by its short hash, and a path taken out by the package section of its note, in step 3a', () => {
  forEachEdition((content, edition, raw) => {
    const step = gateRead(raw);
    assert.match(step, /a commit shown without a subject by its short hash, never by its subject/, `${edition}: step 3a cites a commit by its short hash`);
    assert.match(step, /a path the package took out by the package section where its note appears, never by its name/, `${edition}: step 3a cites a path by the section of its note`);
    assert.ok(step.includes(`${WITHHELD_CITE} ${HEADER_CITE}`), `${edition}: step 3a follows the withheld-line rule with the header rule, word for word`);
    assert.ok(step.includes(CITE), `${edition}: under the opening that names the report and its prompt pack`);
  });
});

// A file whose path the package took out falls under both rules: the
// withheld-line rule cites a line by its path, the header rule never names
// that path. Its lines are cited by the section of the note and the line.
test('a line of a file whose path the package took out is cited by the section of the note and its line number, never by its path', () => {
  forEachEdition((content, edition, raw) => {
    const step = gateRead(raw);
    assert.ok(step.includes(`${HEADER_CITE} ${PATHLESS_LINE_CITE}`), `${edition}: step 3a follows the header rule with the rule for a line of such a file, word for word`);
    assert.equal(count(content, PATHLESS_LINE_CITE), 1, `${edition}: the clause, word for word, in step 3a only`);
  });
});

// ------------------------------------------------------------ header, stages

test('the report carries the loop header, a pending verdict until the last stage, and the parsed sections', () => {
  forEachEdition((content, edition, raw) => {
    const template = fenceAfter(raw, '## Output format');
    for (const line of [
      'Independence: fresh session | same session',
      'Round: audit | reaudit <n>',
      'Stage: <k>/<total> <name> | final',
      'Review package: <path> | none (<reason>)',
      'Base: <sha>',
      '**Verdict: PASS | PARTIAL | FAIL**',
      '### DoD Checklist',
      '### Pattern Compliance',
      '### Critical Gate',
      '### Findings',
      '### Sabotage',
      '### Probes',
      '### Follow-ups',
    ]) {
      assert.ok(template.split('\n').some((l) => l.trim() === line), `${edition}: report template line "${line}"`);
    }
    assert.match(content, /rewrit\w+ the report at the end of every stage/i, `${edition}: partial report at every stage`);
    assert.match(content, /`\*\*Verdict: pending\*\*` until the last write/, `${edition}: pending verdict until the last write`);
    assert.match(content, /last write sets `Stage: final`/, `${edition}: the last write sets Stage: final`);
    assert.match(content, /stay literally in English[^.]*`watch-round\.mjs`[^.]*`stats`/i,
      `${edition}: header labels stay literal in English, with the reason`);
    assert.match(content, /`Independence: same session`[^.]*never refused/i, `${edition}: same session is recorded, not refused`);
  });
});

// --------------------------------------------------------- findings, verdict

test('every finding uses the finding line, and the verdict maps severity and cause', () => {
  forEachEdition((content, edition, raw) => {
    assert.equal(count(content, FINDING_LINE), 1, `${edition}: the finding line, word for word, once`);
    // The weight is the harm to who uses it: a rare case that does none is one
    // line, and only a `defect` or the missing proof of one opens a fix.
    assert.match(content, /`defect`: wrong behavior someone meets in ordinary use, or that, however rare, loses or exposes data, moves money, gives access, sends something or stops someone's work\./, `${edition}: defect defined`);
    assert.match(content, /`limit`: wrong behavior that is rare or needs an odd setup, and does none of that harm\. It gets one line saying how it is reached, and no fix, test or new round\. In doubt about the harm, it is a `defect`\./, `${edition}: limit defined`);
    assert.match(content, /`risk-gap`: code right, in risk code or code a rule covers \(step 6\), with no test to stop what would be a `defect`\./, `${edition}: risk-gap defined`);
    assert.match(content, /`low`: anything else\./, `${edition}: low defined`);
    for (const cause of ['spec', 'implementation', 'proof', 'fix']) {
      assert.match(content, new RegExp(`\`${cause}\` \\(`), `${edition}: cause ${cause} defined`);
    }
    const table = /## Verdict table\n([\s\S]*?)\n## /.exec(raw)?.[1] ?? '';
    assert.match(table, /^\| an open `defect` or `risk-gap` \| PARTIAL \|$/m, `${edition}: open defect or risk-gap blocks PASS`);
    assert.match(flat(table), /These never lower the verdict: `limit`, `low`,/, `${edition}: limit and low do not block`);
    assert.match(content, /`low` finding goes to `### Follow-ups`/, `${edition}: low goes to the follow-ups`);
    assert.match(content, /`spec`-cause finding goes to the human or to a recorded spec amendment, never straight to a fix/,
      `${edition}: spec cause routed away from the fix`);
  });
});

// -------------------------------------------------------- proof proportional

test('proof scales with risk: scenarios, sabotage only in risk code, undone from a hashed copy', () => {
  forEachEdition((content, edition) => {
    assert.match(content, /read the code and test the scenarios whose failure would be a `defect`/, `${edition}: tests what would do harm`);
    assert.match(content, /Do not hunt for what could only be a `limit`, even when a briefing lists it/, `${edition}: does not hunt for the rest`);
    assert.match(content, /The review ends when each item above has its answer\. One run gives it, the cheapest that can: no repeat, no second way to confirm it, and none for what reading settles\./, `${edition}: when the review ends`);
    assert.match(content, /`Risk code:`/, `${edition}: the spec's Risk code line`);
    assert.match(content, /money and totals, credentials and permissions, deleting or overwriting data, date and time boundaries/,
      `${edition}: the four risk categories`);
    assert.equal(count(content, 'accepted but checked'), 1, `${edition}: the Risk code: none check is stated once`);
    // A standalone audit reads the SKILL.md alone, and item F of step 5 takes
    // its risk code from step 6: the definition and the check of a
    // `Risk code: none` line live there.
    const own = flat(skillStep(edition, 6));
    assert.match(own, /with no such line, the changed code you classify under these four, saying so in the report\./,
      `${edition}: inferred risk code is said, in the SKILL.md`);
    assert.match(own, /A `Risk code: none` line is accepted but checked: when the diff touches one of the four, report a `spec`-cause finding for the missed risk code and treat it as risk code\./,
      `${edition}: Risk code: none is checked in the SKILL.md, and missed risk code is a spec finding treated as risk code`);
    // The kit file sabotages what step 6 names, without a second definition.
    const kitSix = flat(stepIn(section(reference('sabotage', edition), '## The two steps'), 6));
    assert.match(kitSix, /Sabotage the risk code that step 6 of the audit workflow names, the code a `Risk code: none` line missed included\./,
      `${edition}: the kit sabotages the risk code step 6 names, missed risk code included`);
    assert.doesNotMatch(kitSix, /four categories|Risk code is money/, `${edition}: the kit does not define risk code again`);
    assert.match(content, /mutation tool[^.]*runs? first/i, `${edition}: the mutation tool runs before hand sabotage`);
    assert.match(content, /undone from a copy verified by hash/i, `${edition}: undo from a hashed copy`);
    assert.match(content, /`git checkout`, `git restore`, `git stash` and `git reset` are forbidden while work is uncommitted/,
      `${edition}: git undo commands forbidden`);
    assert.match(content, /each sabotage runs only the tests of that code/i, `${edition}: scoped tests per sabotage`);
    assert.match(content, /full suite runs once at the end/i, `${edition}: full suite once`);
    assert.match(content, /every sabotage and every survivor/i, `${edition}: sabotages and survivors listed`);
  });
});

test('a sabotage is recorded before it is applied, a retry restores it first, and a standalone audit spares uncommitted files', () => {
  forEachEdition((content, edition) => {
    assert.match(content, /before applying a sabotage, write it into the report under `### Sabotage` as in progress: the file and line, the wrong change, the path of its copy in that temporary folder, and the copy's hash\./i,
      `${edition}: the sabotage, with its place and its wrong change, is written in the report before it is applied`);
    assert.match(content, /restores? every sabotage (it|the report) records? as in progress[^.]*before anything else/i,
      `${edition}: a retry restores an in-progress sabotage first`);
    assert.match(content, /standalone audit sabotages only files without uncommitted changes[^.]*lists the others as not sabotaged, with the reason/i,
      `${edition}: a standalone audit spares files with uncommitted changes`);
  });
});

// A file the package lists under WITHHELD holds a line that looks like a
// secret. A sabotage copy inside the project would bring that whole file back
// into a folder a project may commit, so the copy lives outside the project.
// Steps 6 and 7, and the retry rule, live in two places: a part in the SKILL.md
// and the rest in the kit file it points at. Each is read as every occurrence
// joined, the SKILL.md's first; the kit path is written as `<kit>` for parity.
const SABOTAGE_STEP = /6\. \*\*Sabotage, only in risk code\*\*[\s\S]*?(?=7\. \*\*Probes\*\*)/g;
const PROBES_STEP = /7\. \*\*Probes\*\*[\s\S]*?(?=8\. When|## Report lines|$)/g;
const RETRY_RULE = /When a report that a dead\s+attempt left is already at (?:that|the report's) path[\s\S]*?\n\n/g;
const every = (text, pattern) => [...text.matchAll(pattern)].map((m) => m[0]).join('\n');
const kitless = (text, edition) => text.split(AUDIT_EDITIONS[edition].kit).join('<kit>');
// The report template: the SKILL.md's, then the lines only steps 6 and 7 write.
const templateSection = (raw, pattern) => [fenceAfter(raw, '## Output format'), fenceAfter(raw, '## Report lines')]
  .map((fence) => pattern.exec(fence)?.[1]).filter(Boolean).join('\n');

test('the sabotage copy lives in a temporary folder outside the project, is deleted once restored, and a retry without it restores from git by the same hash', () => {
  const steps = {};
  const retries = {};
  forEachEdition((content, edition, raw) => {
    const step6 = every(content, SABOTAGE_STEP);
    assert.match(step6, /The copy goes to a temporary folder created for this audit outside the project \(`mktemp -d` on macOS and Linux, a new folder under the user's `TEMP` folder on Windows\), never to `\.vibeflow\/` or any other folder of the project, so no `git add` reaches it/,
      `${edition}: the copy goes to a temporary folder outside the project`);
    assert.match(step6, /once the restored file matches the hash, mark it restored and delete its copy; after the last restore, delete the temporary folder, and the report says both were deleted/i,
      `${edition}: the copy and its folder are deleted after the checked restore, and the report says so`);
    const retry = flat(every(raw, RETRY_RULE));
    assert.match(retry, /restore every sabotage it records as in progress \(step 6\) before anything else, from its copy, comparing the hash/,
      `${edition}: a retry restores from the copy first`);
    assert.match(retry, /When the copy is gone \(a restart empties the temporary folder\), read the file's version in git with `git show HEAD:<path>` and compare its hash with the hash the report recorded before writing anything: only when they match, write that version over the file\./,
      `${edition}: without the copy, the retry checks the git version's hash before it writes, and writes only on a match`);
    assert.match(retry, /When the hash does not match, leave the file as it is, stop, and tell the user which file is still sabotaged and which change to undo, as its in-progress line in the report names them\./,
      `${edition}: a hash that does not match leaves the file untouched, stops the audit and names the sabotage to undo from its in-progress line`);
    assert.doesNotMatch(content, /a sabotaged file never has uncommitted changes/,
      `${edition}: the retry does not assume a sabotaged file has no uncommitted work, since a loop part without the OK to commit sabotages uncommitted work`);
    assert.match(retry, /Once a file is restored and its hash checked, from the copy or from git, delete its copy; once every sabotage the dead attempt left in progress is restored, delete its temporary folder, as step 6 does after its last restore\./,
      `${edition}: a retry deletes each file's copy once its restore is checked, and the dead attempt's temporary folder only after the last restore`);
    assert.doesNotMatch(retry, /delete the copy and the temporary folder/,
      `${edition}: the retry does not delete the temporary folder with the first restored file's copy, which would take the other in-progress copies with it`);
    // "the copy command" is the knowledge base guard's command that brings the
    // base here, not a sabotage copy, so it does not count as one.
    const intoProject = content.split(/(?<=\.)\s+/)
      .filter((sentence) => /\bcop(y|ies)\b/i.test(sentence.split('the copy command').join('')) && /\.vibeflow\//.test(sentence))
      .filter((sentence) => !/never to `\.vibeflow\/` or any other folder of the project/.test(sentence));
    assert.deepEqual(intoProject, [], `${edition}: no sentence puts a sabotage copy under .vibeflow/`);
    const sabotage = templateSection(raw, /### Sabotage\n([\s\S]*?)\n### Probes/);
    assert.ok(sabotage.split('\n').some((line) => line.includes('copy: <temporary folder>/<copy>')),
      `${edition}: the template records the copy in the temporary folder`);
    assert.deepEqual(sabotage.split('\n').filter((line) => line.includes('— in progress —')),
      ['- <file:line> — in progress — <the wrong change> — copy: <temporary folder>/<copy> — sha256 <hash> (until restored)'],
      `${edition}: the template's in-progress line records the place and the wrong change before the copy and the hash`);
    assert.ok(!/\.vibeflow\//.test(sabotage), `${edition}: the template puts no copy under .vibeflow/`);
    steps[edition] = kitless(every(raw, SABOTAGE_STEP), edition);
    retries[edition] = kitless(every(raw, RETRY_RULE), edition);
  });
  assert.deepEqual(parityGaps(steps), [], 'the sabotage step reads the same in the three editions');
  assert.deepEqual(parityGaps(retries), [], 'the retry rule reads the same in the three editions');
  for (const [name, path] of [['role', ROLE], ['agent', AGENT]]) {
    const text = flat(read(path));
    assert.doesNotMatch(text, /cop(y|ies)[^.]*`\.vibeflow\//i, `${name}: no sabotage copy under .vibeflow/`);
    assert.match(text, /the sabotage copies go to a temporary folder outside the project and are deleted once restored/i,
      `${name}: says where the sabotage copies go`);
  }
});

// An audit run by hand keeps the 1.15 footprint plus the report's new fields.
test('a standalone audit writes the probe file and sabotages only with --probes; a loop part runs both', () => {
  forEachEdition((content, edition, raw) => {
    assert.match(content, /standalone audit \(no loop briefing\)[^.]*writes the probe file and sabotages only with `--probes`/i,
      `${edition}: the rule, with what makes an audit standalone`);
    assert.match(content, /loop part \(briefing present\) runs both/i, `${edition}: a loop part runs both`);
    const step6 = every(content, SABOTAGE_STEP);
    assert.match(step6, /standalone audit without `--probes`[^.]*records? `Sabotage: skipped \(standalone audit; --probes runs it\)`[^.]*skips? the stage/i,
      `${edition}: without --probes, sabotage is skipped and recorded`);
    assert.match(step6, /With `--probes`, a standalone audit sabotages only files without uncommitted changes/,
      `${edition}: the uncommitted-files rule holds inside --probes`);
    const step7 = every(content, PROBES_STEP);
    assert.match(step7, /An audit leaves no test in the project: the probe file, which a standalone audit without `--probes` never writes, is deleted before the last write\. `### Probes` keeps, as code, one test per open `defect` or `risk-gap`, for its fix to start from\./,
      `${edition}: no audit leaves a test behind, and the report keeps the test of what is open`);
    const template = fenceAfter(raw, '## Output format');
    const sabotage = /### Sabotage\n([\s\S]*?)\n### Probes/.exec(template)?.[1] ?? '';
    assert.ok(sabotage.split('\n').some((line) => line.includes('Sabotage: skipped (standalone audit; --probes runs it)')),
      `${edition}: the template carries the skipped line`);
    const probes = /### Probes\n([\s\S]*?)\n### Follow-ups/.exec(template)?.[1] ?? '';
    assert.match(probes, /<finding id> — <the test, as a code block>/, `${edition}: the template carries the test of an open finding`);
    const reaudit = /# Re-audit mode[\s\S]*?# Consolidation mode/.exec(content)?.[0] ?? '';
    assert.match(reaudit, /standalone re-audit follows the `--probes` rule/i, `${edition}: the re-audit follows the same rule`);
  });
});

// -------------------------------------------------------- probes and reaudit

test('an audit leaves no test in the project, and one fix round with one test per finding closes the work', () => {
  forEachEdition((content, edition) => {
    const step7 = every(content, PROBES_STEP);
    assert.match(step7, new RegExp(`comment on the file's first lines carries the marker \`${['vibeflow', 'probe:'].join('-')} <feature>-<part>\``),
      `${edition}: probe marker`);
    assert.doesNotMatch(content, /<test dir>\/audit\/|\.test\.<ext>/, `${edition}: no fixed probe folder or suffix`);
    assert.match(step7, /Then delete the file, before the last write, and check with `git status --short` that no test of yours is left\./, `${edition}: the probe file leaves with the audit`);
    assert.match(step7, /is a line of the report, never a test\./, `${edition}: a state check is a line of the report`);
    assert.match(content, /Fix the gaps once, [^.]*, each with one test that fails without the fix\. With the suite green, it is ready to ship\./, `${edition}: one round, one test per finding, and it ends`);
    assert.match(content, /Only a fix that touches money, credentials or permissions, sending something to someone, deleting or overwriting data, or another person's data is audited again, once,/, `${edition}: when a fix is audited again`);
  });
  const principles = flat(read(`${KIT}/principles.md`));
  for (const sentence of [
    '**The audit leaves no test behind.**',
    'The first round brings one per behavior the DoD names and one per guard in risk code, and a fix brings one per finding, the smallest that fails without it.',
    'Each extends a test that already covers the place when there is one.',
    'One fix round per part, for everything the audit left open.',
    'A second fix round leaves only with their OK.',
  ]) assert.ok(principles.includes(sentence), `principles.md says: "${sentence}"`);
});

test('the re-audit number is the fix round, and it is the last audit of the work', () => {
  forEachEdition((content, edition) => {
    const reaudit = /# Re-audit mode[\s\S]*?# Consolidation mode/.exec(content)?.[0] ?? '';
    assert.match(reaudit, /`<n>` is the fix round \(the briefing's number; standalone, one more than the re-audit reports already there\)/,
      `${edition}: where <n> comes from`);
    assert.match(reaudit, /This is the last audit of the work\. A finding it leaves open goes to the person in one line[^.]*\. It opens no new round\./, `${edition}: what is left open goes to the person`);
  });
});

test('audit --reaudit audits the fix diff only and writes its own report', () => {
  forEachEdition((content, edition) => {
    const reaudit = /# Re-audit mode[\s\S]*?# Consolidation mode/.exec(content)?.[0] ?? '';
    assert.match(reaudit, /`--reaudit <round-commit>`/, `${edition}: --reaudit flag`);
    assert.match(reaudit, /review-package\.mjs <project root> <round-commit>/, `${edition}: the package starts at the round commit`);
    assert.match(reaudit, /the fix diff only/i, `${edition}: fix diff only`);
    assert.match(reaudit, /runs? the suite\. A failing test runs again on the first audit's `Base:`, never a round commit \(step 4\)/i, `${edition}: the suite runs with the usual failure rule, on the audit's base`);
    assert.match(reaudit, /closes or keeps each open finding with its proof/i, `${edition}: each open finding judged with proof`);
    assert.match(reaudit, /new defects in the fix diff only/i, `${edition}: new defects only in the fix diff`);
    assert.match(reaudit, /full audit only when the fix left the findings' scope, saying why/i, `${edition}: full audit only out of scope`);
    assert.match(reaudit, /`<feature>-<part>-reaudit-<n>\.md`/, `${edition}: re-audit report path`);
    assert.match(reaudit, /the same verdict table/, `${edition}: the re-audit uses the same verdict table`);
  });
});

// ------------------------------------------------------------ role and agent

function frontmatter(content) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(content);
  assert.ok(match, 'file must start with YAML frontmatter');
  return { block: match[1], body: content.slice(match[0].length) };
}

test('the auditor role exists once, and the Claude agent body is byte-identical to it', () => {
  const role = read(ROLE);
  const flatRole = flat(role);
  assert.doesNotMatch(role, /^---\n/, 'the role file has no front matter');
  assert.match(flatRole, /read the briefing first/i, 'role: briefing first');
  for (const path of Object.values(EDITIONS)) {
    const host = path.replace(/^plugins\/vibeflow\//, '').replace(/^cursor\//, '.cursor/').replace(/^copilot\/github\//, '.github/');
    assert.ok(role.includes(host), `role points at the audit workflow ${host}`);
  }
  assert.match(flatRole, /the report is what you leave[^:]*: the probe file is deleted before the report's last write/i, 'role: leaves only the report');
  assert.match(flatRole, /never fix/i, 'role: never fixes');
  assert.match(flatRole, /no git write commands/i, 'role: no git writes');
  assert.match(flatRole, /rewrite the report at the end of every stage/i, 'role: partial report at every stage');
  assert.match(flatRole, /## Final answer/, 'role: final answer format');
  assert.match(flatRole, /`Stage: final`/, 'role: the final marker');
  assert.match(flatRole, /`\$\{CLAUDE_SKILL_DIR\}` in a workflow file stands for the directory of that SKILL\.md/,
    'role: how an agent that reads the workflow itself resolves ${CLAUDE_SKILL_DIR}');

  const agent = read(AGENT);
  const { block, body } = frontmatter(agent);
  assert.equal(body, role, 'agent body after the front matter is byte-identical to roles/auditor.md');
  assert.match(block, /^name: auditor$/m, 'agent name');
  assert.match(block, /^description: /m, 'agent description');
  const tools = /^tools:\s*(.+)$/m.exec(block);
  assert.ok(tools, 'agent declares its tools (an agent without the field inherits every tool, Agent included)');
  const names = tools[1].split(',').map((tool) => tool.trim().replace(/\(.*$/, ''));
  for (const spawner of ['Agent', 'Task', 'Skill']) {
    assert.ok(!names.some((name) => name.toLowerCase() === spawner.toLowerCase()), `agent tools exclude ${spawner}`);
  }
});

test('every kit script the audit editions name exists, and the kit lists the role', () => {
  forEachEdition((content, edition) => {
    const named = new Set([...content.matchAll(/\b([a-z][a-z-]*\.mjs)\b/g)].map((m) => m[1]));
    assert.ok(named.has('review-package.mjs') && named.has('check-probes.mjs'), `${edition}: names the two kit scripts`);
    for (const script of named) {
      assert.ok(existsSync(join(ROOT, KIT, 'scripts', script)), `${edition}: ${script} exists in the kit`);
    }
  });
  assert.match(read(`${KIT}/README.md`), /`roles\/auditor\.md`/, 'kit README lists the role');
  assert.ok(JSON.parse(read(`${KIT}/manifest.json`)).files.includes('roles/auditor.md'), 'manifest lists the role');
});

// The audit entry of the workflow contracts that test/distributions.test.mjs
// once held, kept here when that list left (test/core-rule-contracts.test.mjs
// holds the core rules of the other workflows), so a rewrite that loses one
// fails here.
const AUDIT_CONTRACTS = [
  /report every finding/i,
  /consolidate-hotfixes/i,
  /critical gate/i,
  /honor overrides|vibeflow:allow/i,
  /definition of done|\bdod\b/i,
];

test('the existing audit contracts still match in every edition', () => {
  forEachEdition((content, edition, raw) => {
    for (const contract of AUDIT_CONTRACTS) assert.match(raw, contract, `${edition}: ${contract}`);
  });
});

// ----------------------------------------------------------------- protected

// The blocks that hold what the audit will not pass over: the Critical Gate
// catalog and verdict rule, and --consolidate-hotfixes. A block runs from its
// first marker to the end of its last. Four of them carry no host path and
// read the same in the three editions, byte for byte; the hotfix docs line
// names each host's paths, so only its structure is checked.
// The Rules Catalog closes the SKILL.md, apart from items b to d of step 3, and
// the consolidation mode lives in the kit file the steps' opening points at;
// blocks are read with the kit path written as `<kit>`.
const PROTECTED = {
  'consolidate-hotfixes intro': ['With `--consolidate-hotfixes`, read', 'instead of the steps below.'],
  'Critical Gate matching, overrides and verdict mapping': ['b. **Match each changed line', '| INFO | a note |'],
  'Critical Gate catalog': ['## Rules Catalog', 'treat it as an override.'],
  'verdict table': ['## Verdict table', 'outside this table changes it.'],
  'hotfix docs line': ['When `.vibeflow/hotfixes/` holds hotfix docs', 'no line.'],
  'consolidation mode': ['# Consolidation mode: `--consolidate-hotfixes`', 'Sections with nothing to list are omitted.'],
};
const SAME_IN_ALL = [
  'consolidate-hotfixes intro',
  'Critical Gate matching, overrides and verdict mapping',
  'Critical Gate catalog',
  'verdict table',
  'consolidation mode',
];
const protectedText = (edition) => kitless(auditAsRead(edition), edition);

// The block's text, or the reason the file has no single well-formed block.
function protectedBlock(raw, [start, end]) {
  const from = raw.indexOf(start);
  if (from === -1) return { problem: 'does not start' };
  if (raw.indexOf(start, from + 1) !== -1) return { problem: 'starts more than once' };
  const to = raw.indexOf(end, from);
  if (to === -1) return { problem: 'does not end' };
  return { text: raw.slice(from, to + end.length) };
}

// One line per edition whose block differs from the shared plugin's, naming
// the first offset where they part.
function parityGaps(texts) {
  const reference = texts.shared;
  const gaps = [];
  for (const [edition, text] of Object.entries(texts)) {
    if (edition === 'shared' || text === reference) continue;
    let at = 0;
    while (at < text.length && at < reference.length && text[at] === reference[at]) at += 1;
    gaps.push(`${edition} differs from shared at offset ${at}: ${JSON.stringify(text.slice(at, at + 40))}`);
  }
  return gaps;
}

test('protected blocks: the parity check catches a one-byte change in one edition', () => {
  const raw = protectedText('shared');
  for (const name of SAME_IN_ALL) {
    const { text } = protectedBlock(raw, PROTECTED[name]);
    assert.ok(text, `sample: shared block "${name}" found`);
    assert.deepEqual(parityGaps({ shared: text, cursor: text, copilot: text }), [], `sample: identical "${name}" passes`);
    const at = Math.floor(text.length / 2);
    const changed = text.slice(0, at) + (text[at] === 'x' ? 'y' : 'x') + text.slice(at + 1);
    const gaps = parityGaps({ shared: text, cursor: text, copilot: changed });
    assert.equal(gaps.length, 1, `sample: one changed byte in "${name}" is one gap`);
    assert.match(gaps[0], new RegExp(`^copilot differs from shared at offset ${at}:`), `sample: the gap names the edition and the byte`);
  }
  const [start, end] = PROTECTED['verdict table'];
  assert.equal(protectedBlock('no markers here', [start, end]).problem, 'does not start', 'sample: a missing block');
  assert.equal(protectedBlock(`${start} ${start} ${end}`, [start, end]).problem, 'starts more than once', 'sample: a doubled block');
  assert.equal(protectedBlock(`${start} and no end`, [start, end]).problem, 'does not end', 'sample: an unterminated block');
});

test('protected blocks: each one starts once and ends in every edition', () => {
  forEachEdition((content, edition) => {
    const raw = protectedText(edition);
    for (const [name, markers] of Object.entries(PROTECTED)) {
      const { problem } = protectedBlock(raw, markers);
      assert.equal(problem, undefined, `${edition}: block "${name}" ${problem}`);
    }
  });
});

test('protected blocks: the Critical Gate and --consolidate-hotfixes read byte for byte the same in the three editions', () => {
  for (const name of SAME_IN_ALL) {
    const texts = Object.fromEntries(Object.keys(EDITIONS).map((edition) => [edition, protectedBlock(protectedText(edition), PROTECTED[name]).text]));
    assert.deepEqual(parityGaps(texts), [], `block "${name}" drifted between editions`);
  }
});
