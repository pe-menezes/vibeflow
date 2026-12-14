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
  '- [<id>] <severity> · <cause> · confidence <high|medium|low> — <what> — evidence: <file:line or failing test> — probe: <path::case | report only>';
const COVERED_GAP =
  'a proof gap that the auditor\'s own probe already closes, with the probe entering the suite with its three pruning answers, is reported as `closed-by-probe` and does not hold the verdict by itself';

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

function forEachEdition(run) {
  for (const [edition, path] of Object.entries(EDITIONS)) {
    const raw = read(path);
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
    assert.match(content, INSTALL_HINT[edition], `${edition}: install hint for the host, with the minimum installer version on the file editions`);
    assert.match(content, /kit not installed[^.]*computes? the diff as (before|today)|computes? the diff as (before|today)[^.]*kit not installed/i,
      `${edition}: without the kit, the diff is computed as before`);
  });
});

test('--base names the base, and a standalone audit over committed work runs as before instead of failing', () => {
  forEachEdition((content, edition) => {
    assert.match(content, /`--base <ref>`/, `${edition}: --base flag`);
    assert.match(content, /`Review package: none \(no uncommitted or branch change; --base <ref> audits committed work\)`/,
      `${edition}: header value of the standalone audit over committed work`);
    assert.match(content, /already committed on the default branch[^.]*runs over the code as before/i,
      `${edition}: the standalone audit over committed work runs over the code`);
    assert.match(content, /Critical Gate section says (that )?no diff was scanned/i, `${edition}: the gate says no diff was scanned`);
    const rule = /- An empty package[\s\S]*?proven nothing\./.exec(content)?.[0] ?? '';
    for (const expected of [/a loop part/, /a given `--package`/, /a given `--base <ref>`/, /a re-audit of a fix/]) {
      assert.match(rule, expected, `${edition}: the empty-package rule names ${expected}`);
    }
    assert.match(content, /An amendment re-audit expects an empty package\. Follow Re-audit mode/,
      `${edition}: an empty package is expected for an amendment re-audit`);
  });
});

test('the package is built before the first write and the loop artifacts never count as a change', () => {
  forEachEdition((content, edition) => {
    assert.match(content, /before the report's first write/i, `${edition}: package before the first write`);
    assert.match(content, /`loop\/`, `briefings\/`, `progress\/`, `reviews\/`, `audits\/`/, `${edition}: the artifact folders`);
    assert.match(content, /never count as a change/i, `${edition}: artifacts never count as a change`);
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

// The step 1 sentence that says what of `.vibeflow/` the package reads, from
// the artifact folders to the case it sends a lone spec to.
const VIBEFLOW_RULE = /The script leaves the loop's own artifact folders[\s\S]*?committed-work case below\./;

test('nothing under .vibeflow/ counts as a change: the rest of it is context, and a change only there is an empty package', () => {
  const rules = {};
  forEachEdition((content, edition) => {
    const step1 = /1\. \*\*Review package\*\*[\s\S]*?2\. \*\*Spec\*\*/.exec(content)?.[0] ?? '';
    const rule = VIBEFLOW_RULE.exec(step1)?.[0] ?? '';
    assert.match(rule, /the rest of `\.vibeflow\/` \(specs, PRDs, the knowledge base\)[^.]*context when something changed outside it/,
      `${edition}: the rest of .vibeflow/ is context`);
    assert.match(rule, /A change only under `\.vibeflow\/` is an EMPTY PACKAGE/, `${edition}: .vibeflow/ alone is empty`);
    assert.match(rule, /work committed on the default branch plus a new spec left untracked takes the committed-work case below/,
      `${edition}: a lone spec over committed work takes the committed-work case`);
    assert.match(step1, /leaving the same artifact folders out and reading a change only under `\.vibeflow\/` as no change/,
      `${edition}: the diff computed without the kit follows the same rule`);
    rules[edition] = rule;
  });
  assert.deepEqual(parityGaps(rules), [], 'the .vibeflow/ rule reads the same in the three editions');
});

// The Claude Code plugin reaches the kit through `${CLAUDE_SKILL_DIR}`, which
// Claude Code substitutes from 2.1.69 on; the file editions use fixed paths.
test('the plugin edition reads an unsubstituted ${CLAUDE_SKILL_DIR} as the kit not installed, and any other exit 1 without the marker as an error', () => {
  const content = flat(read(EDITIONS.shared));
  const bullet = /- A command that still shows `\$\{CLAUDE_SKILL_DIR\}` literally[\s\S]*?stays an error\./.exec(content)?.[0] ?? '';
  // The two signs of the unsubstituted variable and what they mean, up to the
  // sentence on a missing kit: `node` says "Cannot find module" for both cases.
  const unsubstituted = /^[\s\S]*?the next case says\./.exec(bullet)?.[0] ?? '';
  assert.match(unsubstituted, /^- A command that still shows `\$\{CLAUDE_SKILL_DIR\}` literally, or a kit path that starts at `\/\.\.\/`, means the variable was not substituted/,
    'the literal variable and a path that starts at /../ are the two signs');
  assert.doesNotMatch(unsubstituted, /Cannot find module/, '"Cannot find module" alone is not a sign of the unsubstituted variable');
  assert.match(unsubstituted, /the kit counts as not installed, not as an error to fix/, 'kit not installed, not an error');
  assert.match(unsubstituted, /`Review package: none \(kit not installed\)` with the hint to update Claude Code to 2\.1\.69 or newer/,
    'the header value with the Claude Code hint');
  const missing = bullet.slice(unsubstituted.length);
  assert.match(missing, /With the path resolved, `node` answering "Cannot find module" for the kit's script means the kit folder is missing/,
    'Cannot find module with a resolved path is a missing kit');
  assert.match(missing, /`Review package: none \(kit not installed\)`, with the install hint above/, 'with the plugin install hint');
  assert.doesNotMatch(missing, /Claude Code/, 'and not the Claude Code hint');
  assert.match(bullet, /Any other exit 1 without the marker stays an error\.$/, 'every other exit 1 without the marker is still an error');
  const step1 = /1\. \*\*Review package\*\*[\s\S]*?2\. \*\*Spec\*\*/.exec(content)?.[0] ?? '';
  assert.ok(step1.includes(bullet), 'the bullet sits in step 1');
});

// The same plugin serves OpenCode, Codex and Hermes, which never substitute the
// variable and reach the kit relative to the skill's own folder: there the
// literal variable means "resolve the path and run again", not a missing kit.
test('in OpenCode, Codex and Hermes the unsubstituted variable means resolving the kit path from the skill folder and running again, not a missing kit', () => {
  const content = flat(read(EDITIONS.shared));
  const bullet = /- A command that still shows `\$\{CLAUDE_SKILL_DIR\}` literally[\s\S]*?stays an error\./.exec(content)?.[0] ?? '';
  const unsubstituted = /^[\s\S]*?the next case says\./.exec(bullet)?.[0] ?? '';
  const codex = unsubstituted.indexOf(
    'In OpenCode, Codex and Hermes the variable is never substituted: resolve the kit path relative to the directory of this SKILL.md and run the command again.');
  assert.ok(codex !== -1, 'OpenCode, Codex and Hermes resolve the path relative to this SKILL.md and run the command again');
  const notInstalled = unsubstituted.indexOf('the kit counts as not installed');
  assert.ok(notInstalled > codex, 'the OpenCode, Codex and Hermes rule comes before the kit is counted as not installed');
  assert.match(unsubstituted.slice(codex, notInstalled), /run the command again\. In Claude Code before 2\.1\.69, or a host that does not know the variable, $/,
    'only an old Claude Code or a host without the variable counts as the kit not installed');
  assert.match(content, /\(in OpenCode, Codex and Hermes, the same path relative to the directory of this SKILL\.md\)/, 'the kit paragraph names the same OpenCode, Codex and Hermes path');
});

// ------------------------------------------------- what the package left out

const GATE_READ = ['a. **Read the diff from the review package**', 'b. **Match each changed line'];

test('the Critical Gate reads with git every file the package left out, and the report says how many', () => {
  const steps = {};
  forEachEdition((content, edition, raw) => {
    const from = raw.indexOf(GATE_READ[0]);
    const to = raw.indexOf(GATE_READ[1], from);
    assert.ok(from !== -1 && to !== -1, `${edition}: step 4a`);
    steps[edition] = raw.slice(from, to);
    const step = flat(steps[edition]);
    assert.match(step, /a `TRUNCATED` or `WITHHELD` list at its top/, `${edition}: both lists the package writes at its top`);
    assert.match(step, /read each listed file with git before matching the catalog/, `${edition}: read before matching`);
    assert.match(step, /`git diff <base> -- <path>` \(`<base>` is the package's base\) for a tracked file/,`${edition}: a tracked file through git diff`);
    assert.match(step, /the file itself for an untracked one/, `${edition}: an untracked file read as it is`);
    assert.match(step, /`Left out of the package: <n> file\(s\), read with git`/, `${edition}: the report line`);
    assert.match(step, /`Left out of the package: none`/, `${edition}: the report line with nothing left out`);
    const template = fenceAfter(raw, '## Output format');
    const gate = /### Critical Gate\n([\s\S]*?)\n### Findings/.exec(template)?.[1] ?? '';
    assert.ok(gate.split('\n').some((line) => line.trim() === 'Left out of the package: <n> file(s), read with git | none'),
      `${edition}: the report template carries the line`);
  });
  assert.deepEqual(parityGaps(steps), [], 'step 4a reads the same in the three editions');
});

// A file under WITHHELD holds a line that looks like a secret, and the report
// lands in `.vibeflow/audits/`, which a project may commit: the line is cited
// by where it is and what matched, never by what it says.
const WITHHELD_CITE =
  'A line from a file listed under `WITHHELD` is cited, in the report and in its prompt pack, by its path, its line number and the rule it matched, never by its text: the report lives in `.vibeflow/audits/`, a folder the project may commit.';

test('a withheld line is cited by path, line and rule, never by its text, in step 4a and where findings are written', () => {
  forEachEdition((content, edition, raw) => {
    const from = raw.indexOf(GATE_READ[0]);
    const to = raw.indexOf(GATE_READ[1], from);
    assert.ok(flat(raw.slice(from, to)).includes(WITHHELD_CITE), `${edition}: step 4a says how to cite a withheld line`);
    const findings = /## Findings\n([\s\S]*?)\n## Output format/.exec(raw)?.[1] ?? '';
    assert.ok(findings, `${edition}: the findings section`);
    assert.ok(flat(findings).includes(WITHHELD_CITE), `${edition}: the findings rules say the same, word for word`);
    assert.equal(count(content, WITHHELD_CITE), 2, `${edition}: the sentence, word for word, in those two places only`);
  });
});

// The package also takes out of its header a commit subject or a path that
// looks like a secret, leaving a note in its place. An auditor who reads that
// commit with git sees the subject, so the report names the commit by its
// short hash and the path by the package section that carries the note.
const HEADER_CITE =
  'The same goes for what the package took out of its header: a commit it shows without a subject is cited by its short hash, never by its subject, and a path it took out is cited by the package section where the note in its place appears, never by its name.';

test('a commit shown without its subject is cited by its short hash, and a path taken out by the package section of its note, in step 4a and where findings are written', () => {
  forEachEdition((content, edition, raw) => {
    const from = raw.indexOf(GATE_READ[0]);
    const to = raw.indexOf(GATE_READ[1], from);
    const step = flat(raw.slice(from, to));
    const findings = flat(/## Findings\n([\s\S]*?)\n## Output format/.exec(raw)?.[1] ?? '');
    for (const [where, text] of [['step 4a', step], ['the findings rules', findings]]) {
      assert.match(text, /a commit it shows without a subject is cited by its short hash, never by its subject/, `${edition}: ${where} cites a commit by its short hash`);
      assert.match(text, /a path it took out is cited by the package section where the note in its place appears, never by its name/, `${edition}: ${where} cites a path by the section of its note`);
      assert.ok(text.includes(`${WITHHELD_CITE} ${HEADER_CITE}`), `${edition}: ${where} follows the withheld-line rule with the header rule, word for word`);
    }
    assert.equal(count(content, HEADER_CITE), 2, `${edition}: the sentence, word for word, in those two places only`);
  });
});

// A file whose path the package took out falls under both rules: the
// withheld-line rule cites a line by its path, the header rule never names
// that path. Its lines are cited by the section of the note and the line.
const PATHLESS_LINE_CITE =
  'A line of a file whose path the package took out is cited by the package section where the note on that path appears and by its line number, never by its path.';

test('a line of a file whose path the package took out is cited by the section of the note and its line number, never by its path', () => {
  forEachEdition((content, edition, raw) => {
    const from = raw.indexOf(GATE_READ[0]);
    const to = raw.indexOf(GATE_READ[1], from);
    const step = flat(raw.slice(from, to));
    const findings = flat(/## Findings\n([\s\S]*?)\n## Output format/.exec(raw)?.[1] ?? '');
    for (const [where, text] of [['step 4a', step], ['the findings rules', findings]]) {
      assert.ok(text.includes(`${HEADER_CITE} ${PATHLESS_LINE_CITE}`), `${edition}: ${where} follows the header rule with the rule for a line of such a file, word for word`);
    }
    assert.equal(count(content, PATHLESS_LINE_CITE), 2, `${edition}: the sentence, word for word, in those two places only`);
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
    assert.match(content, /`Independence: same session`[^.]*instead of refusing/i, `${edition}: same session is recorded, not refused`);
  });
});

// --------------------------------------------------------- findings, verdict

test('every finding uses the finding line, and the verdict maps severity and cause', () => {
  forEachEdition((content, edition) => {
    assert.equal(count(content, FINDING_LINE), 1, `${edition}: the finding line, word for word, once`);
    assert.match(content, /`defect` \(wrong behavior\)/, `${edition}: defect defined`);
    assert.match(content, /`risk-gap` \(code right, proof missing, in risk code\)/, `${edition}: risk-gap defined`);
    assert.match(content, /`low` \(anything else\)/, `${edition}: low defined`);
    for (const cause of ['spec', 'implementation', 'proof', 'fix']) {
      assert.match(content, new RegExp(`\`${cause}\` \\(`), `${edition}: cause ${cause} defined`);
    }
    assert.match(content, /open `defect` or `risk-gap` keeps the verdict below PASS/, `${edition}: open defect or risk-gap blocks PASS`);
    assert.match(content, /`low` finding goes to `### Follow-ups` and does not block/, `${edition}: low does not block`);
    assert.match(content, /`spec`-cause finding goes to the human or to a recorded spec amendment, never straight to a fix/,
      `${edition}: spec cause routed away from the fix`);
    assert.equal(count(content, COVERED_GAP), 1, `${edition}: the covered-gap rule, word for word, once`);
  });
});

// -------------------------------------------------------- proof proportional

test('proof scales with risk: scenarios, sabotage only in risk code, undone from a hashed copy', () => {
  forEachEdition((content, edition) => {
    assert.match(content, /read the code and test scenarios/i, `${edition}: reads code and tests scenarios`);
    assert.match(content, /each tested scenario becomes a probe case/i, `${edition}: scenario becomes a probe case`);
    assert.match(content, /`Risk code:`/, `${edition}: the spec's Risk code line`);
    assert.match(content, /money and totals, credentials and permissions, deleting or overwriting data, date and time boundaries/,
      `${edition}: the four risk categories`);
    assert.match(content, /no `Risk code:` line[^.]*four categories[^.]*say(ing)? so/i, `${edition}: inferred risk code is said`);
    assert.match(content, /`Risk code: none`[^.]*accepted but checked/i, `${edition}: Risk code: none is checked`);
    assert.match(content, /`spec`-cause finding for the missed risk code[^.]*sabotages? there anyway/i,
      `${edition}: missed risk code is a spec finding and still sabotaged`);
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
const SABOTAGE_STEP = /6\. \*\*Sabotage, only in risk code\*\*[\s\S]*?7\. \*\*Probes\*\*/;
const RETRY_RULE = /When a report that a dead\s+attempt left is already at that path[\s\S]*?\n\n/;

test('the sabotage copy lives in a temporary folder outside the project, is deleted once restored, and a retry without it restores from git by the same hash', () => {
  const steps = {};
  const retries = {};
  forEachEdition((content, edition, raw) => {
    const step6 = SABOTAGE_STEP.exec(content)?.[0] ?? '';
    assert.match(step6, /The copy goes to a temporary folder created for this audit outside the project \(`mktemp -d` on macOS and Linux, a new folder under the user's `TEMP` folder on Windows\), never to `\.vibeflow\/` or any other folder of the project, so no `git add` reaches it/,
      `${edition}: the copy goes to a temporary folder outside the project`);
    assert.match(step6, /once the restored file matches the hash, mark it restored and delete its copy; after the last restore, delete the temporary folder, and the report says both were deleted/i,
      `${edition}: the copy and its folder are deleted after the checked restore, and the report says so`);
    const retry = flat(RETRY_RULE.exec(raw)?.[0] ?? '');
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
    const intoProject = content.split(/(?<=\.)\s+/)
      .filter((sentence) => /\bcop(y|ies)\b/i.test(sentence) && /\.vibeflow\//.test(sentence))
      .filter((sentence) => !/never to `\.vibeflow\/` or any other folder of the project/.test(sentence));
    assert.deepEqual(intoProject, [], `${edition}: no sentence puts a sabotage copy under .vibeflow/`);
    const template = fenceAfter(raw, '## Output format');
    const sabotage = /### Sabotage\n([\s\S]*?)\n### Probes/.exec(template)?.[1] ?? '';
    assert.ok(sabotage.split('\n').some((line) => line.includes('copy: <temporary folder>/<copy>')),
      `${edition}: the template records the copy in the temporary folder`);
    assert.deepEqual(sabotage.split('\n').filter((line) => line.includes('— in progress —')),
      ['- <file:line> — in progress — <the wrong change> — copy: <temporary folder>/<copy> — sha256 <hash> (until restored)'],
      `${edition}: the template's in-progress line records the place and the wrong change before the copy and the hash`);
    assert.ok(!/\.vibeflow\//.test(sabotage), `${edition}: the template puts no copy under .vibeflow/`);
    steps[edition] = SABOTAGE_STEP.exec(raw)?.[0] ?? '';
    retries[edition] = RETRY_RULE.exec(raw)?.[0] ?? '';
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
    assert.match(content, /loop part \(briefing present\) runs both/i, `${edition}: a loop part runs both as written`);
    const step6 = /6\. \*\*Sabotage, only in risk code\*\*[\s\S]*?7\. \*\*Probes\*\*/.exec(content)?.[0] ?? '';
    assert.match(step6, /standalone audit without `--probes`[^.]*records? `Sabotage: skipped \(standalone audit; --probes runs it\)`[^.]*skips? the stage/i,
      `${edition}: without --probes, sabotage is skipped and recorded`);
    assert.match(step6, /With `--probes`, a standalone audit sabotages only files without uncommitted changes/,
      `${edition}: the uncommitted-files rule holds inside --probes`);
    const step7 = /7\. \*\*Probes\*\*[\s\S]*?8\. When/.exec(content)?.[0] ?? '';
    assert.match(step7, /standalone audit without `--probes` writes no probe file[^.]*lists? under `### Probes` the probe cases it would write, as code/i,
      `${edition}: without --probes, the probe cases are listed as code instead of written`);
    const template = fenceAfter(raw, '## Output format');
    const sabotage = /### Sabotage\n([\s\S]*?)\n### Probes/.exec(template)?.[1] ?? '';
    assert.ok(sabotage.split('\n').some((line) => line.includes('Sabotage: skipped (standalone audit; --probes runs it)')),
      `${edition}: the template carries the skipped line`);
    const probes = /### Probes\n([\s\S]*?)\n### Follow-ups/.exec(template)?.[1] ?? '';
    assert.match(probes, /would write \(standalone, no `--probes`\)/, `${edition}: the template carries the listed probe case`);
    const reaudit = /## Re-audit mode[\s\S]*?## Consolidation mode/.exec(content)?.[0] ?? '';
    assert.match(reaudit, /standalone re-audit follows the `--probes` rule/i, `${edition}: the re-audit follows the same rule`);
  });
});

// -------------------------------------------------------- probes and reaudit

test('behavior probes go to the suite with three answers, state probes stay in the report', () => {
  forEachEdition((content, edition) => {
    // The probe goes where the project's own tests go, found by its marker; no folder or suffix is fixed.
    assert.match(content, /in the folder where they live, with the file name its test runner picks up and the same test framework/,
      `${edition}: probe file placed and named as the project's tests`);
    assert.match(content, new RegExp(`comment on the file's first lines carries the marker \`${['vibeflow', 'probe:'].join('-')} <feature>-<part>\``),
      `${edition}: probe marker`);
    assert.doesNotMatch(content, /<test dir>\/audit\/|\.test\.<ext>/, `${edition}: no fixed probe folder or suffix`);
    assert.match(content, /pinned by content/i, `${edition}: probes pin by content`);
    assert.match(content, /the contract it protects, the plausible regression that breaks it and why the implementer's tests miss it/,
      `${edition}: the three pruning answers`);
    assert.match(content, /state probe[^.]*stays? in the report/i, `${edition}: state probes stay in the report`);
    assert.match(content, /diff against the base, today's version, a doc sentence, a line number, the real clock/,
      `${edition}: what a state probe pins`);
    assert.match(content, /check-probes\.mjs[^.]*before the final stage/i, `${edition}: check-probes before the final stage`);
    assert.match(content, /old audit probes[^.]*duplicate implementer tests or pin state[^.]*removal[^.]*reason/i,
      `${edition}: old probes listed for removal with the reason`);
  });
});

test('a probe of an open finding carries the expected-failure marker, and check-probes finds the probe file by its marker', () => {
  forEachEdition((content, edition) => {
    assert.match(content, /probe that reproduces an open finding carries the test framework's expected-failure marker naming the finding/i,
      `${edition}: expected-failure marker on a probe of an open finding`);
    // The clause gives the marker of more than one framework, labeled as an
    // example; which frameworks, and in what order, is the editions' to choose.
    // Two markers of one framework are one example, not two.
    const list = /expected-failure marker naming the finding \((?:for example|such as|e\.g\.) ([^()]*)\)/i.exec(content)?.[1];
    assert.ok(list, `${edition}: the marker per framework, given as examples`);
    const items = list.split(/,\s*(?:(?:and|or)\s+)?|\s+(?:and|or)\s+/).map((item) => item.trim()).filter(Boolean);
    const pairs = items.map((item) => /^`[^`]+` in (.+)$/.exec(item));
    assert.ok(pairs.every(Boolean), `${edition}: each example is a marker in its framework: ${list}`);
    const frameworks = new Set(pairs.map((pair) => pair[1].trim().toLowerCase()));
    assert.ok(frameworks.size >= 2, `${edition}: the examples name more than one framework: ${list}`);
    assert.match(content, /never turns the project's suite red/i, `${edition}: the audit never turns the suite red`);
    assert.match(content, /fix that closes the finding removes the marker/i, `${edition}: the fix removes the marker`);
    assert.match(content, /check-probes\.mjs <project root> --base <base>` before the final stage; it finds the probe file by its marker\./,
      `${edition}: check-probes without --dir, by the marker`);
    assert.doesNotMatch(content, /check-probes\.mjs[^`]*--dir/, `${edition}: no --dir in the check-probes call`);
    assert.match(content, /how many probe files it read/i, `${edition}: the report states how many probe files were read`);
  });
});

// The action a probe rule gives the auditor is binding: the clause that carries
// it holds no negation ("do not run it", "never quote") and no permission
// ("you may", "you can", "optionally"), which would let the action drop out
// while every word the cases below look for stays.
const NOT_BINDING = /\b(not|never|no|nor|don't|doesn't|may|might|can|could|optional|optionally|if (you|it) (like|likes|want|wants|wish|wishes|choose|chooses))\b/i;
// The action of a rule sentence: what follows its colon, cut into clauses.
const actionOf = (sentence) => sentence.slice(sentence.indexOf(':') + 1);
const actionClauses = (sentence) => actionOf(sentence).split(/,\s*(?:and\s+)?/).map((c) => c.trim());
// The whole action stays affirmative, not only the clauses the cases below pick:
// a negation or a withdrawal anywhere in it ("the finding no longer closes only
// when it passes", "rather than quote that failure", "unless it is slow") turns
// the rule around while the words the cases look for stay.
// Known limits of the B3a and B3b cases below (each sentence passes them; the
// part 5a probes in test/audit/ catch it by the clause count or the exact
// closing condition):
// - a verb that drops the quote: "and skip quoting that failure in the report."
// - a verb that leaves it out: "and omit that failure from the report."
// - a frequency word: "and rarely quote that failure in the report."
// - a second way out after a semicolon: "closes only when it passes; skipping it also closes it."
// More known limits of the same cases (each sentence passes checkSkipRun or checkReauditClose
// in the three editions; the line says whether a probe catches it):
// - a condition that narrows the run, with no word of the lists: "run it once without the marker
//   when time allows before you mark it", "run it without the marker if it is slow, and the
//   finding closes only when it passes." (nothing catches these by rule, not even the probes)
// - a condition that narrows the quote: "and quote that failure in the report if the reviewer
//   asks.", "and quote that failure in the report where possible." (nothing catches these by rule)
// - a second place for the quote: "and quote that failure in the report or in the chat."
//   (nothing catches this by rule)
// - a softening word: "and ideally quote that failure in the report." (the clause probe catches it)
// - another subject for the pass: "the finding closes only when the suite passes." (the closing
//   condition probe catches it)
// - every sentence above, and the four limits already written, also fail the generated case
//   below only because the action text it plants into is no longer there, which a rewording
//   that keeps the rule fails too ("run it once without its marker before you mark it", "the
//   finding closes only when the probe passes"): the generated case pins the literal action
// - the generated sentences use only the words of TURNS: the other words of NOT_BINDING (might,
//   could, nor) and of WITHDRAWN (instead of, neither, cannot, except, a word ending in n't)
//   have no generated case, so taking any of them out of its list leaves every test of the part
//   green
const WITHDRAWN = /\b(no longer|rather than|instead of|need not|needn't|neither|cannot|unless|except)\b|\w+n't\b/i;
const assertAffirmative = (sentence, edition) => {
  const action = actionOf(sentence);
  assert.doesNotMatch(action, NOT_BINDING, `${edition}: the action is turned down or left optional: ${action}`);
  assert.doesNotMatch(action, WITHDRAWN, `${edition}: the action is withdrawn: ${action}`);
};

// A probe under a skip marker never runs, so the suite would never show that it
// fails. Step 7 has the auditor run it once without the marker, before marking
// it, and carry that failure into the report.
function checkSkipRun(content, edition) {
  const step7 = /7\. \*\*Probes\*\*[\s\S]*?8\. When/.exec(content)?.[0] ?? '';
  const sentence = step7.split(/(?<=\.)\s+/).find((s) => /\bskip marker\b/i.test(s) && /\bwithout (the|its) marker\b/i.test(s));
  assert.ok(sentence, `${edition}: step 7 has no sentence that runs a probe under a skip marker without it`);
  assert.match(sentence, /\brun\b[^.]*\bwithout (the|its) marker\b/i, `${edition}: the probe runs without the marker`);
  assert.match(sentence, /\bbefore\b[^.]*\bmark/i, `${edition}: that run comes before the probe is marked`);
  assert.match(sentence, /\bfailure\b[^.]*\breport\b|\breport\b[^.]*\bfailure\b/i, `${edition}: the report quotes that failure`);
  const clauses = actionClauses(sentence);
  const run = clauses.find((c) => /\bwithout (the|its) marker\b/i.test(c));
  const quote = clauses.find((c) => /\bfailure\b/i.test(c) && /\breport\b/i.test(c));
  assert.ok(run && quote && run !== quote, `${edition}: the run and the quote are two clauses of the action: ${sentence}`);
  assert.match(run, /^run\b/i, `${edition}: the run is an instruction: ${run}`);
  assert.doesNotMatch(run, NOT_BINDING, `${edition}: the run is turned down or left optional: ${run}`);
  assert.doesNotMatch(quote, NOT_BINDING, `${edition}: the quote is turned down or left optional: ${quote}`);
  assertAffirmative(sentence, edition);
}
test('a probe under a skip marker runs once without it before it is marked, and the report quotes the failure', () => {
  forEachEdition(checkSkipRun);
});

// In the re-audit, a probe still under its marker does not show that its
// assertion holds without the marker: a skipped probe never runs, and an
// expected-failure probe reports through its marker. So the finding closes only
// when the probe passes without the marker.
function checkReauditClose(content, edition) {
  const reaudit = /## Re-audit mode[\s\S]*?## Consolidation mode/.exec(content)?.[0] ?? '';
  const sentence = reaudit.split(/(?<=\.)\s+/).find((s) => /\bmarker\b/i.test(s) && /\bproof\b/i.test(s));
  assert.ok(sentence, `${edition}: the re-audit says nothing of a probe still under its marker`);
  assert.match(sentence, /\bskip\b/i, `${edition}: the skip marker is named`);
  assert.match(sentence, /\bexpected-failure\b/i, `${edition}: the expected-failure marker is named`);
  assert.match(sentence, /\bno proof\b|\bnot (a )?proof\b|\bproves nothing\b/i, `${edition}: the marked probe is no proof`);
  assert.match(sentence, /\bwithout (the|its) marker\b/i, `${edition}: the probe runs without the marker`);
  assert.match(sentence, /\bcloses only (when|if)\b[^.]*\bpass/i, `${edition}: the finding closes only when the probe passes`);
  const clauses = actionClauses(sentence);
  const run = clauses.find((c) => /\bwithout (the|its) marker\b/i.test(c));
  assert.ok(run, `${edition}: the action runs the probe without the marker: ${sentence}`);
  assert.match(run, /^run\b/i, `${edition}: the run is an instruction: ${run}`);
  assert.doesNotMatch(run, NOT_BINDING, `${edition}: the run is turned down or left optional: ${run}`);
  // The closing condition is the pass alone: nothing a marked or skipped probe also does.
  const condition = /\bcloses only (?:when|if)\b([^.]*)/i.exec(sentence)[1];
  assert.doesNotMatch(condition, /\b(or|marker|marked|under|skip|skipped|todo|xfail|expected)\b/i,
    `${edition}: a marked or skipped run closes the finding: ${condition}`);
  assert.doesNotMatch(condition, NOT_BINDING, `${edition}: the closing condition is turned down: ${condition}`);
  // The negation can sit before the verb, out of the extracted condition.
  assertAffirmative(sentence, edition);
}
test('in the re-audit, a probe still under its marker is no proof that its finding closed', () => {
  forEachEdition(checkReauditClose);
});

// The two cases above, against sentences generated by form: each family of
// negation, withdrawal or permission, at each place of the action, in the three
// editions. Every generated sentence must fail the case it is planted for.
const TURNS = ['no longer', 'not', 'does not', 'never', 'need not', 'no', 'rather than', 'unless', 'optionally', 'may'];
const B3_ACTIONS = [
  { rule: 'B3a', check: checkSkipRun, text: 'run it once without the marker before you mark it, and quote that failure in the report.',
    places: {
      'before the verb': (turn) => `${turn} run it once without the marker before you mark it, and quote that failure in the report.`,
      'before the condition': (turn) => `run it once without the marker ${turn} before you mark it, and quote that failure in the report.`,
      'in the quote clause': (turn) => `run it once without the marker before you mark it, and ${turn} quote that failure in the report.`,
    } },
  { rule: 'B3b', check: checkReauditClose, text: 'run it without the marker, and the finding closes only when it passes.',
    places: {
      'before the run': (turn) => `${turn} run it without the marker, and the finding closes only when it passes.`,
      'before the verb': (turn) => `run it without the marker, and the finding ${turn} closes only when it passes.`,
      'before the condition': (turn) => `run it without the marker, and the finding closes only ${turn} when it passes.`,
    } },
];
const B3_CASES = B3_ACTIONS.flatMap(({ rule, check, text, places }) => Object.entries(places)
  .flatMap(([place, plant]) => TURNS.map((turn) => ({ rule, check, text, place, turn, planted: plant(turn) }))));

test('the B3a and B3b cases turn down every generated negation, withdrawal or permission, in the three editions', () => {
  assert.equal(B3_CASES.length, 60);
  const escaped = [];
  forEachEdition((content, edition) => {
    for (const { rule, check, text, place, turn, planted } of B3_CASES) {
      assert.equal(content.split(text).length - 1, 1, `${edition}: the ${rule} action is not in the edition once`);
      const mutated = content.replace(text, planted);
      try {
        check(mutated, edition);
        escaped.push(`${edition} ${rule} "${turn}" ${place}: ${planted}`);
      } catch (error) {
        if (!(error instanceof assert.AssertionError)) throw error;
      }
    }
  });
  assert.deepEqual(escaped, [], 'these generated sentences pass the case they are planted for');
});

test('the re-audit number comes from the briefing or previous reports, and new probes go to the audit\'s probe file', () => {
  forEachEdition((content, edition) => {
    const reaudit = /## Re-audit mode[\s\S]*?## Consolidation mode/.exec(content)?.[0] ?? '';
    assert.match(reaudit, /Use the briefing's round number for `<n>`\. For a standalone re-audit, use one more than the re-audit reports already there\./,
      `${edition}: where <n> comes from`);
    assert.match(reaudit, /appends? its new probes to the audit's probe file/i, `${edition}: new probes go to the audit's probe file`);
  });
});

test('audit --reaudit checks the fix diff or approved spec amendment and writes its own report', () => {
  forEachEdition((content, edition) => {
    const reaudit = /## Re-audit mode[\s\S]*?## Consolidation mode/.exec(content)?.[0] ?? '';
    assert.match(reaudit, /`--reaudit <round-commit>`/, `${edition}: --reaudit flag`);
    assert.match(reaudit, /review-package\.mjs <project root> <round-commit>/, `${edition}: the package starts at the round commit`);
    assert.match(reaudit, /For a fix, it reads only the fix diff/i, `${edition}: fix diff only`);
    assert.match(reaudit, /rewrite each previous probe that tests a requirement the approved amendment revoked before running the suite/i,
      `${edition}: revoked requirements are rewritten before tests run`);
    assert.match(reaudit, /Test the amended requirement with equal strength and cite its `Decision:` line in a comment above the test/,
      `${edition}: a rewrite keeps equal strength and cites the approval above the test`);
    assert.match(reaudit, /Remove any skip or expected-failure marker from the rewritten probe before running it\. Run probes for requirements the amendment retained with their original assertions\./,
      `${edition}: rewritten probes run without a marker and retained requirements keep their assertions`);
    assert.match(reaudit, /runs? the suite and the audit's probes\. A failing test is FAIL/i, `${edition}: suite and probes run with the usual failure rule`);
    assert.match(reaudit, /For a rewritten probe, the finding closes only when that probe passes\./,
      `${edition}: the rewritten probe must pass to close its finding`);
    assert.match(reaudit, /closes or keeps each open finding with its proof/i, `${edition}: each open finding judged with proof`);
    assert.match(reaudit, /new defects in the fix diff only/i, `${edition}: new defects only in the fix diff`);
    assert.match(reaudit, /full audit only when the fix left the findings' scope, saying why/i, `${edition}: full audit only out of scope`);
    assert.match(reaudit, /`<feature>-<part>-reaudit-<n>\.md`/, `${edition}: re-audit report path`);
    assert.match(reaudit, /amendment re-audit and gives each finding, its `Decision:` line and the spec hashes before and after the amendment/,
      `${edition}: the briefing identifies the finding, decision and both hashes`);
    assert.match(reaudit, /check that the amended spec settles it and that the existing code and tests meet the amended spec\. Cite its `Decision:` line with the evidence/,
      `${edition}: the amended spec and existing code and tests are checked independently`);
    assert.match(reaudit, /the same verdict rules/, `${edition}: the amendment re-audit issues a verdict as usual`);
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
  assert.match(flatRole, /write only the report and the probe file/i, 'role: writes only report and probes');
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

// The audit entry of CONTRACTS in test/distributions.test.mjs, copied here, so a
// rewrite that loses one fails here too.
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
const PROTECTED = {
  'consolidate-hotfixes intro': ['With `--consolidate-hotfixes` in the input', 'jump to Consolidation mode below.'],
  'Critical Gate catalog, overrides and verdict mapping': ['b. **Match each changed line', 'treat it as an override.'],
  'Critical Gate verdict rule': ['- Any unresolved CRITICAL or HIGH Critical Gate finding', 'written justification.'],
  'hotfix docs line': ['When `.vibeflow/hotfixes/` holds hotfix docs', 'no line.'],
  'consolidation mode': ['## Consolidation mode — `--consolidate-hotfixes`', 'Sections with nothing to list are omitted.'],
};
const SAME_IN_ALL = [
  'consolidate-hotfixes intro',
  'Critical Gate catalog, overrides and verdict mapping',
  'Critical Gate verdict rule',
  'consolidation mode',
];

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
  const raw = read(EDITIONS.shared);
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
  const [start, end] = PROTECTED['Critical Gate verdict rule'];
  assert.equal(protectedBlock('no markers here', [start, end]).problem, 'does not start', 'sample: a missing block');
  assert.equal(protectedBlock(`${start} ${start} ${end}`, [start, end]).problem, 'starts more than once', 'sample: a doubled block');
  assert.equal(protectedBlock(`${start} and no end`, [start, end]).problem, 'does not end', 'sample: an unterminated block');
});

test('protected blocks: each one starts once and ends in every edition', () => {
  forEachEdition((content, edition, raw) => {
    for (const [name, markers] of Object.entries(PROTECTED)) {
      const { problem } = protectedBlock(raw, markers);
      assert.equal(problem, undefined, `${edition}: block "${name}" ${problem}`);
    }
  });
});

test('protected blocks: the Critical Gate and --consolidate-hotfixes read byte for byte the same in the three editions', () => {
  for (const name of SAME_IN_ALL) {
    const texts = Object.fromEntries(Object.entries(EDITIONS).map(([edition, path]) => [edition, protectedBlock(read(path), PROTECTED[name]).text]));
    assert.deepEqual(parityGaps(texts), [], `block "${name}" drifted between editions`);
  }
});
